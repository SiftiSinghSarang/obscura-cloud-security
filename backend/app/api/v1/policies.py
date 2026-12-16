from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import AuthPrincipal, get_current_principal, require_role
from app.db.bootstrap import record_audit_event
from app.db.models import Policy, PolicyEvaluation, Scenario
from app.db.session import get_db
from app.engines.pipeline import (
    ensure_scenario_seeded,
    evaluate_and_score_scenario,
    resolve_scenario,
)

router = APIRouter(prefix="/policies", tags=["Security Policy Engine"])


class PolicySummaryItem(BaseModel):
    id: int
    policy_code: str
    title: str
    description: str
    category: str
    severity: str
    applicability: dict
    expected_state: dict
    remediation_guidance: str
    effort_hours: float
    control_refs: list[dict[str, str]]
    enabled: bool
    version: str
    pass_count: int
    fail_count: int
    unknown_count: int
    not_applicable_count: int


class PolicyToggleRequest(BaseModel):
    enabled: bool


@router.get(
    "",
    response_model=list[PolicySummaryItem],
    summary="List all YAML defensive policies with live evaluation counts",
)
def list_policies(
    scenario_slug: str | None = Query(default=None, alias="scenario"),
    category: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> list[PolicySummaryItem]:
    scenario = resolve_scenario(db, scenario_slug)

    stmt = select(Policy).order_by(Policy.policy_code.asc())
    if category:
        stmt = stmt.where(Policy.category == category)
    if severity:
        stmt = stmt.where(Policy.severity == severity)
    policies = list(db.scalars(stmt).all())

    counts_map: dict[tuple[int, str], int] = {}
    if scenario is not None:
        rows = db.execute(
            select(
                PolicyEvaluation.policy_id,
                PolicyEvaluation.outcome,
                func.count(PolicyEvaluation.id),
            )
            .where(PolicyEvaluation.scenario_id == scenario.id)
            .group_by(PolicyEvaluation.policy_id, PolicyEvaluation.outcome)
        ).all()
        for pol_id, outcome, cnt in rows:
            counts_map[(int(pol_id), str(outcome))] = int(cnt)

    return [
        PolicySummaryItem(
            id=p.id,
            policy_code=p.policy_code,
            title=p.title,
            description=p.description,
            category=p.category,
            severity=p.severity,
            applicability=p.applicability_json,
            expected_state=p.expected_state_json,
            remediation_guidance=p.remediation_guidance,
            effort_hours=p.effort_hours,
            control_refs=p.control_refs_json,
            enabled=p.enabled,
            version=p.version,
            pass_count=counts_map.get((p.id, "pass"), 0),
            fail_count=counts_map.get((p.id, "fail"), 0),
            unknown_count=counts_map.get((p.id, "unknown"), 0),
            not_applicable_count=counts_map.get((p.id, "not_applicable"), 0),
        )
        for p in policies
    ]


@router.patch(
    "/{policy_code}",
    response_model=PolicySummaryItem,
    summary="Enable or disable a defensive policy and re-evaluate active scenario (Analyst/Admin)",
)
def toggle_policy(
    policy_code: str,
    payload: PolicyToggleRequest,
    request: Request,
    principal: AuthPrincipal = Depends(require_role("analyst")),
    db: Session = Depends(get_db),
) -> PolicySummaryItem:
    policy = db.scalar(select(Policy).where(Policy.policy_code == policy_code.upper()))
    if policy is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Policy '{policy_code}' not found.",
        )

    policy.enabled = payload.enabled
    db.flush()

    scenario = db.scalar(select(Scenario).where(Scenario.is_active.is_(True)))
    if scenario is not None:
        ensure_scenario_seeded(db, scenario)
        evaluate_and_score_scenario(db, scenario)

    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="policy.toggled",
        entity_type="policy",
        entity_id=policy.policy_code,
        summary=(
            f"{'Enabled' if payload.enabled else 'Disabled'} policy "
            f"'{policy.policy_code}' ({policy.title}) and recalculated risk."
        ),
        details={"enabled": payload.enabled},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()

    # Return refreshed counts for this policy
    counts: dict[str, int] = {"pass": 0, "fail": 0, "unknown": 0, "not_applicable": 0}
    if scenario is not None:
        rows = db.execute(
            select(PolicyEvaluation.outcome, func.count(PolicyEvaluation.id))
            .where(
                PolicyEvaluation.scenario_id == scenario.id,
                PolicyEvaluation.policy_id == policy.id,
            )
            .group_by(PolicyEvaluation.outcome)
        ).all()
        for outcome, cnt in rows:
            counts[str(outcome)] = int(cnt)

    return PolicySummaryItem(
        id=policy.id,
        policy_code=policy.policy_code,
        title=policy.title,
        description=policy.description,
        category=policy.category,
        severity=policy.severity,
        applicability=policy.applicability_json,
        expected_state=policy.expected_state_json,
        remediation_guidance=policy.remediation_guidance,
        effort_hours=policy.effort_hours,
        control_refs=policy.control_refs_json,
        enabled=policy.enabled,
        version=policy.version,
        pass_count=counts["pass"],
        fail_count=counts["fail"],
        unknown_count=counts["unknown"],
        not_applicable_count=counts["not_applicable"],
    )
