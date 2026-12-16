from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit_helper import record_audit_event
from app.core.config import get_settings
from app.core.security import AuthPrincipal, get_current_principal
from app.db.models import (
    CloudResource,
    Finding,
    IAMIdentity,
    Policy,
    PolicyEvaluation,
    RemediationEvent,
    RiskModelConfig,
    Scenario,
)
from app.db.session import get_db
from app.engines.pipeline import (
    _policy_orm_to_def,
    _resource_orm_to_dict,
    ensure_scenario_seeded,
    resolve_scenario,
    risk_settings_from_orm,
)
from app.engines.policy_engine import evaluate_policy
from app.engines.risk_engine import aggregate_resource_risk, calculate_posture_score

router = APIRouter(prefix="/remediation", tags=["Remediation Centre"])

VALID_STATUSES = ("open", "under_review", "in_progress", "resolved", "accepted_risk")

FICTIONAL_OWNERS: list[str] = [
    "Maya Lin (Cloud Security)",
    "Devon Brooks (Platform SRE)",
    "Priya Nair (IAM Engineering)",
    "Lucas Tremblay (Data Governance)",
    "Hana Sato (Infrastructure Ops)",
    "Tariq Al-Mansoor (AppSec)",
]


class RemediationUpdateRequest(BaseModel):
    status: Literal["open", "under_review", "in_progress", "resolved", "accepted_risk"] | None = (
        None
    )
    assignee: str | None = Field(default=None, max_length=120)
    due_date: date | None = None
    notes: str | None = Field(default=None, max_length=2000)


class ApplyFixRequest(BaseModel):
    assignee: str | None = Field(default=None, max_length=120)
    note: str | None = Field(default=None, max_length=1000)


def _compute_scenario_posture(db: Session, scenario: Scenario) -> float:
    resources = list(
        db.scalars(select(CloudResource).where(CloudResource.scenario_id == scenario.id)).all()
    )
    risks = {r.resource_uid: r.risk_score for r in resources}
    crits = {r.resource_uid: r.business_criticality for r in resources}
    posture, _ = calculate_posture_score(risks, crits)
    return posture


def _apply_policy_fix_to_resource(
    db: Session,
    resource: CloudResource,
    policy: Policy,
) -> str:
    """
    Mutate ONLY the isolated synthetic demo resource so it satisfies the target policy's
    expected_state_json, returning a human-readable summary of the configuration change.
    """
    expected = policy.expected_state_json
    attr = str(expected.get("attribute", ""))
    op = str(expected.get("operator", "equals"))
    val = expected.get("value")

    attrs = dict(resource.attributes_json or {})

    if attr == "encryption_at_rest":
        resource.encryption_at_rest = True
        change = "Enabled AES-256 KMS encryption at rest"
    elif attr == "encryption_in_transit":
        resource.encryption_in_transit = True
        change = "Enforced TLS 1.2+ encryption in transit"
    elif attr == "backup_enabled":
        resource.backup_enabled = True
        change = "Enabled automated daily snapshots"
    elif attr == "logging_enabled":
        resource.logging_enabled = True
        change = "Enabled centralized security audit logging"
    elif attr == "data_classified":
        resource.data_classified = True
        change = "Applied mandatory data sensitivity classification label"
    elif attr == "owner":
        resource.owner = "platform-security@obscura.sim"
        change = "Assigned accountable technical owner (platform-security@obscura.sim)"
    elif attr == "exposure_level":
        resource.exposure_level = "private"
        change = "Restricted resource network exposure to private subnet"
    elif attr == "data_sensitivity":
        resource.data_sensitivity = "internal"
        change = (
            "Purged restricted synthetic data from non-production environment "
            "(reclassified internal)"
        )
    elif attr == "retention_days":
        target = int(val) if isinstance(val, int | float) else 90
        if op == "gte":
            resource.retention_days = max(target, 90)
            change = f"Increased retention policy to {resource.retention_days} days"
        else:
            resource.retention_days = min(target, 365)
            change = f"Bounded retention lifecycle policy to {resource.retention_days} days"
    elif attr.startswith("attributes."):
        subkey = attr.split(".", 1)[1]
        if op == "equals":
            attrs[subkey] = val
            change = f"Updated simulated attribute {subkey} = {val}"
        elif op == "lte":
            target_num = int(val) if isinstance(val, int | float) else 30
            attrs[subkey] = max(1, target_num // 2)
            change = f"Brought {subkey} within policy bound ({attrs[subkey]} <= {target_num})"
        elif op == "gte":
            target_num = int(val) if isinstance(val, int | float) else 90
            attrs[subkey] = target_num
            change = f"Updated {subkey} to satisfy minimum ({target_num})"
        elif op == "not_empty":
            attrs[subkey] = "CC-SEC-01"
            change = f"Populated governance metadata field {subkey}"
        else:
            attrs[subkey] = val
            change = f"Remediated attribute {subkey}"

        resource.attributes_json = attrs

        # Keep linked synthetic IAMIdentity synchronized when IAM attributes are remediated
        linked_id = db.scalar(
            select(IAMIdentity).where(IAMIdentity.linked_resource_id == resource.id)
        )
        if linked_id is not None:
            if subkey == "mfa_enabled" and val is True:
                linked_id.mfa_enabled = True
            elif subkey == "access_review_days_ago":
                linked_id.last_access_review_at = datetime.now(UTC)
            elif subkey == "excessive_permissions" and val is False:
                linked_id.unnecessary_permissions_json = []
            elif subkey == "inactive_days":
                linked_id.status = "inactive"
    else:
        change = f"Applied defensive remediation for {policy.policy_code}"

    return change


def _recalculate_resource_risk(
    db: Session,
    scenario: Scenario,
    resource: CloudResource,
) -> None:
    config_orm = db.scalar(select(RiskModelConfig).where(RiskModelConfig.is_active.is_(True)))
    risk_cfg = risk_settings_from_orm(config_orm)
    open_scores = [
        f.risk_score
        for f in db.scalars(
            select(Finding).where(
                Finding.scenario_id == scenario.id,
                Finding.resource_id == resource.id,
            )
        ).all()
        if f.status not in {"resolved", "accepted_risk"}
    ]
    resource.risk_score = aggregate_resource_risk(
        open_scores,
        method=risk_cfg.aggregation_method,
        alpha=risk_cfg.residual_alpha,
    )


@router.get("/board", summary="Remediation Centre Kanban board & table data")
def remediation_board(
    scenario: str | None = Query(default=None, max_length=64),
    status: str | None = Query(default=None, max_length=24),
    severity: str | None = Query(default=None, max_length=16),
    provider: str | None = Query(default=None, max_length=16),
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=120, ge=10, le=300),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Scenario not found.")

    stmt = (
        select(Finding, CloudResource, Policy)
        .join(CloudResource, Finding.resource_id == CloudResource.id)
        .join(Policy, Finding.policy_id == Policy.id)
        .where(Finding.scenario_id == sc.id)
        .order_by(Finding.risk_score.desc(), Finding.id.asc())
    )
    rows = db.execute(stmt).all()

    status_counts = {s: 0 for s in VALID_STATUSES}
    for f, _, _ in rows:
        if f.status in status_counts:
            status_counts[f.status] += 1

    filtered: list[dict[str, Any]] = []
    needle = q.strip().lower() if q else ""
    for f, res, pol in rows:
        if status and status != "all" and f.status != status:
            continue
        if severity and severity != "all" and f.severity != severity:
            continue
        if provider and provider != "all" and res.provider != provider:
            continue
        if needle and not (
            needle in f.title.lower()
            or needle in res.resource_uid.lower()
            or needle in res.name.lower()
            or needle in pol.policy_code.lower()
            or (f.assignee and needle in f.assignee.lower())
        ):
            continue
        filtered.append(
            {
                "id": f.id,
                "finding_uid": f"FND-{f.id:05d}",
                "title": f.title,
                "category": f.category,
                "severity": f.severity,
                "status": f.status,
                "risk_score": round(f.risk_score, 1),
                "risk_tier": f.risk_tier,
                "effort_hours": f.effort_hours,
                "assignee": f.assignee,
                "due_date": f.due_date.isoformat() if f.due_date else None,
                "notes": f.notes,
                "detected_at": f.detected_at.isoformat(),
                "resolved_at": f.resolved_at.isoformat() if f.resolved_at else None,
                "policy_code": pol.policy_code,
                "remediation_guidance": pol.remediation_guidance,
                "resource_uid": res.resource_uid,
                "resource_name": res.name,
                "provider": res.provider,
                "environment": res.environment,
            }
        )

    limited = filtered[:limit]
    columns = {s: [item for item in limited if item["status"] == s] for s in VALID_STATUSES}
    posture_score = _compute_scenario_posture(db, sc)

    return {
        "scenario_slug": sc.slug,
        "scenario_name": sc.name,
        "posture_score": posture_score,
        "total_matching": len(filtered),
        "status_counts": status_counts,
        "fictional_owners": FICTIONAL_OWNERS,
        "columns": columns,
        "items": limited,
    }


@router.get("/findings/{finding_id}/history", summary="Detailed remediation history for a finding")
def finding_remediation_history(
    finding_id: int,
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    row = db.execute(
        select(Finding, CloudResource, Policy, PolicyEvaluation)
        .join(CloudResource, Finding.resource_id == CloudResource.id)
        .join(Policy, Finding.policy_id == Policy.id)
        .join(PolicyEvaluation, Finding.evaluation_id == PolicyEvaluation.id)
        .where(Finding.id == finding_id)
    ).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Finding not found.")

    f, res, pol, ev = row
    events = list(
        db.scalars(
            select(RemediationEvent)
            .where(RemediationEvent.finding_id == f.id)
            .order_by(RemediationEvent.created_at.desc(), RemediationEvent.id.desc())
        ).all()
    )
    return {
        "finding_id": f.id,
        "finding_uid": f"FND-{f.id:05d}",
        "title": f.title,
        "status": f.status,
        "severity": f.severity,
        "risk_score": round(f.risk_score, 1),
        "assignee": f.assignee,
        "due_date": f.due_date.isoformat() if f.due_date else None,
        "notes": f.notes,
        "policy_code": pol.policy_code,
        "remediation_guidance": pol.remediation_guidance,
        "expected_state": pol.expected_state_json,
        "actual_state": ev.actual_state_json,
        "evaluation_outcome": ev.outcome,
        "resource_uid": res.resource_uid,
        "resource_name": res.name,
        "provider": res.provider,
        "environment": res.environment,
        "events": [
            {
                "id": e.id,
                "actor_username": e.actor_username,
                "action": e.action,
                "previous_status": e.previous_status,
                "new_status": e.new_status,
                "note": e.note,
                "posture_delta": e.posture_delta,
                "created_at": e.created_at.isoformat(),
            }
            for e in events
        ],
    }


@router.patch("/findings/{finding_id}", summary="Update remediation workflow metadata or status")
def update_remediation_finding(
    finding_id: int,
    payload: RemediationUpdateRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    row = db.execute(
        select(Finding, CloudResource, Policy, Scenario)
        .join(CloudResource, Finding.resource_id == CloudResource.id)
        .join(Policy, Finding.policy_id == Policy.id)
        .join(Scenario, Finding.scenario_id == Scenario.id)
        .where(Finding.id == finding_id)
    ).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Finding not found.")

    f, res, pol, sc = row
    prev_status = f.status

    # Enforce mandatory policy re-evaluation before marking a finding as resolved
    if payload.status == "resolved" and f.status != "resolved":
        live_eval = evaluate_policy(_resource_orm_to_dict(res), _policy_orm_to_def(pol))
        if live_eval.outcome != "pass":
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Cannot mark FND-{f.id:05d} as resolved: policy {pol.policy_code} "
                    f"still evaluates to '{live_eval.outcome}' on {res.resource_uid}. "
                    "Use 'Apply Fix & Re-Evaluate Policy' to remediate the simulated resource "
                    "first."
                ),
            )

    posture_before = _compute_scenario_posture(db, sc)
    changes: list[str] = []

    if payload.status is not None and payload.status != f.status:
        f.status = payload.status
        if payload.status == "resolved":
            f.resolved_at = datetime.now(UTC)
        else:
            f.resolved_at = None
        changes.append(f"status {prev_status} -> {payload.status}")

    if payload.assignee is not None:
        f.assignee = payload.assignee.strip() or None
        changes.append(f"assignee={f.assignee or 'unassigned'}")

    if payload.due_date is not None:
        f.due_date = payload.due_date
        changes.append(f"due_date={payload.due_date.isoformat()}")

    if payload.notes is not None:
        f.notes = payload.notes.strip()
        changes.append("updated notes")

    _recalculate_resource_risk(db, sc, res)
    db.flush()
    posture_after = _compute_scenario_posture(db, sc)
    delta = round(posture_after - posture_before, 2)

    if get_settings().public_demo_mode:
        resp = {
            "finding_id": f.id,
            "finding_uid": f"FND-{f.id:05d}",
            "status": f.status,
            "assignee": f.assignee,
            "due_date": f.due_date.isoformat() if f.due_date else None,
            "notes": f.notes,
            "posture_before": posture_before,
            "posture_after": posture_after,
            "posture_delta": delta,
            "simulated_only": True,
        }
        db.rollback()
        return resp

    db.add(
        RemediationEvent(
            finding_id=f.id,
            actor_username=principal.username,
            action="workflow_updated",
            previous_status=prev_status,
            new_status=f.status,
            note=payload.notes or (", ".join(changes) if changes else "Metadata updated"),
            posture_delta=delta,
        )
    )
    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="remediation.updated",
        entity_type="finding",
        entity_id=f"FND-{f.id:05d}",
        summary=f"Updated remediation FND-{f.id:05d} ({', '.join(changes) or 'metadata'})",
        details={
            "finding_id": f.id,
            "resource_uid": res.resource_uid,
            "policy_code": pol.policy_code,
            "previous_status": prev_status,
            "new_status": f.status,
            "posture_delta": delta,
        },
    )
    db.commit()

    return {
        "finding_id": f.id,
        "finding_uid": f"FND-{f.id:05d}",
        "status": f.status,
        "assignee": f.assignee,
        "due_date": f.due_date.isoformat() if f.due_date else None,
        "notes": f.notes,
        "posture_before": posture_before,
        "posture_after": posture_after,
        "posture_delta": delta,
    }


@router.post(
    "/findings/{finding_id}/apply-fix",
    summary="Apply defensive fix in isolated demo environment & verify policy re-evaluation",
)
def apply_remediation_fix(
    finding_id: int,
    payload: ApplyFixRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    row = db.execute(
        select(Finding, CloudResource, Policy, PolicyEvaluation, Scenario)
        .join(CloudResource, Finding.resource_id == CloudResource.id)
        .join(Policy, Finding.policy_id == Policy.id)
        .join(PolicyEvaluation, Finding.evaluation_id == PolicyEvaluation.id)
        .join(Scenario, Finding.scenario_id == Scenario.id)
        .where(Finding.id == finding_id)
    ).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Finding not found.")

    f, res, pol, ev, sc = row
    prev_status = f.status
    posture_before = _compute_scenario_posture(db, sc)

    # 1. Apply the defensive configuration change to the isolated synthetic resource
    change_summary = _apply_policy_fix_to_resource(db, res, pol)

    # 2. Mandatory live policy re-evaluation
    re_eval = evaluate_policy(_resource_orm_to_dict(res), _policy_orm_to_def(pol))
    ev.outcome = re_eval.outcome
    ev.actual_state_json = re_eval.actual_state
    ev.reason = re_eval.reason

    if re_eval.outcome != "pass":
        db.rollback()
        raise HTTPException(
            status_code=422,
            detail=(
                f"Policy re-evaluation did not pass ({re_eval.outcome}: {re_eval.reason}). "
                "Finding remains open."
            ),
        )

    # 3. Transition finding to resolved and recalculate resource + scenario posture
    f.status = "resolved"
    f.resolved_at = datetime.now(UTC)
    if payload.assignee:
        f.assignee = payload.assignee.strip()
    note_text = payload.note.strip() if payload.note else change_summary
    f.notes = f"{change_summary}. Verified PASS via {pol.policy_code}."

    _recalculate_resource_risk(db, sc, res)
    db.flush()
    posture_after = _compute_scenario_posture(db, sc)
    delta = round(posture_after - posture_before, 2)

    if get_settings().public_demo_mode:
        resp = {
            "finding_id": f.id,
            "finding_uid": f"FND-{f.id:05d}",
            "resource_uid": res.resource_uid,
            "policy_code": pol.policy_code,
            "change_applied": (
                f"{change_summary} (Public Demo Mode: verified in memory; "
                "shared database preserved)"
            ),
            "re_evaluation_outcome": re_eval.outcome,
            "re_evaluation_reason": re_eval.reason,
            "status": f.status,
            "posture_before": posture_before,
            "posture_after": posture_after,
            "posture_delta": delta,
            "simulated_only": True,
        }
        db.rollback()
        return resp

    db.add(
        RemediationEvent(
            finding_id=f.id,
            actor_username=principal.username,
            action="fix_applied_and_verified",
            previous_status=prev_status,
            new_status="resolved",
            note=f"{note_text} — Policy {pol.policy_code} re-evaluated: PASS",
            posture_delta=delta,
        )
    )
    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="remediation.fix_applied",
        entity_type="finding",
        entity_id=f"FND-{f.id:05d}",
        summary=(
            f"Applied fix on {res.resource_uid} & verified {pol.policy_code} "
            f"PASS (+{delta} posture)"
        ),
        details={
            "finding_id": f.id,
            "resource_uid": res.resource_uid,
            "policy_code": pol.policy_code,
            "change": change_summary,
            "re_evaluation_outcome": re_eval.outcome,
            "posture_delta": delta,
        },
    )
    db.commit()

    return {
        "finding_id": f.id,
        "finding_uid": f"FND-{f.id:05d}",
        "resource_uid": res.resource_uid,
        "policy_code": pol.policy_code,
        "change_applied": change_summary,
        "re_evaluation_outcome": re_eval.outcome,
        "re_evaluation_reason": re_eval.reason,
        "status": f.status,
        "posture_before": posture_before,
        "posture_after": posture_after,
        "posture_delta": delta,
    }


@router.post("/reset", summary="Restore scenario to its original deterministic synthetic baseline")
def reset_demo_environment(
    scenario: str | None = Query(default=None, max_length=64),
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Scenario not found.")

    if get_settings().public_demo_mode:
        posture_current = _compute_scenario_posture(db, sc)
        return {
            "scenario_slug": sc.slug,
            "scenario_name": sc.name,
            "seed": sc.seed,
            "posture_score": posture_current,
            "message": (
                f"Public Demo Mode keeps '{sc.name}' (seed-{sc.seed}) at its clean "
                "immutable baseline automatically."
            ),
        }

    ensure_scenario_seeded(db, sc, force_reseed=True)
    posture_restored = _compute_scenario_posture(db, sc)
    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="remediation.environment_reset",
        entity_type="scenario",
        entity_id=sc.slug,
        summary=f"Restored '{sc.name}' (seed {sc.seed}) to original synthetic baseline",
        details={"scenario_slug": sc.slug, "seed": sc.seed, "posture_score": posture_restored},
    )
    db.commit()
    return {
        "scenario_slug": sc.slug,
        "scenario_name": sc.name,
        "seed": sc.seed,
        "posture_score": posture_restored,
        "message": (
            f"Scenario '{sc.name}' restored cleanly to its deterministic "
            f"seed-{sc.seed} baseline."
        ),
    }
