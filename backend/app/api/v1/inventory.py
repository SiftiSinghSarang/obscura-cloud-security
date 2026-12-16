from __future__ import annotations

import csv
import io
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.csv_safety import sanitize_csv_row
from app.core.security import AuthPrincipal, get_current_principal
from app.db.models import (
    CloudResource,
    Finding,
    Policy,
    PolicyEvaluation,
    RiskModelConfig,
)
from app.db.session import get_db
from app.engines.pipeline import resolve_scenario
from app.engines.risk_engine import classify_risk_tier

router = APIRouter(prefix="/inventory", tags=["Cloud Inventory"])


class InventorySummary(BaseModel):
    total_matching: int
    critical_risk_count: int
    high_risk_count: int
    unencrypted_count: int
    unassigned_owner_count: int


class InventoryResourceItem(BaseModel):
    id: int
    resource_uid: str
    name: str
    provider: str
    resource_type: str
    region: str
    environment: str
    owner: str | None
    business_criticality: str
    data_sensitivity: str
    exposure_level: str
    encryption_at_rest: bool | None
    encryption_in_transit: bool | None
    logging_enabled: bool | None
    backup_enabled: bool | None
    retention_days: int | None
    data_classified: bool | None
    risk_score: float
    risk_tier: str
    posture_score: float
    open_findings_count: int
    passing_policies_count: int
    failing_policies_count: int
    unknown_policies_count: int
    created_at: datetime


class InventoryListResponse(BaseModel):
    scenario_slug: str
    scenario_name: str
    items: list[InventoryResourceItem]
    total: int
    page: int
    page_size: int
    total_pages: int
    summary: InventorySummary


class ResourcePolicyEvaluationItem(BaseModel):
    policy_code: str
    title: str
    category: str
    severity: str
    outcome: str
    expected_state: dict[str, Any]
    actual_state: dict[str, Any]
    reason: str
    remediation_guidance: str
    control_refs: list[dict[str, str]]


class ResourceFindingItem(BaseModel):
    id: int
    finding_uid: str
    policy_code: str
    title: str
    category: str
    severity: str
    status: str
    risk_score: float
    risk_tier: str
    effort_hours: float
    detected_at: datetime
    remediation_guidance: str
    factor_breakdown: dict[str, Any]
    why_this_score: str


class ResourceDetailResponse(BaseModel):
    scenario_slug: str
    resource: InventoryResourceItem
    attributes: dict[str, Any]
    aggregation_method: str
    residual_alpha: float
    missing_data_strategy: str
    applicable_policies: list[ResourcePolicyEvaluationItem]
    findings: list[ResourceFindingItem]


def build_why_this_score(
    *,
    title: str,
    severity: str,
    risk_score: float,
    risk_tier: str,
    business_criticality: str,
    data_sensitivity: str,
    exposure_level: str,
    factor_breakdown: dict[str, Any],
) -> str:
    """Produce a plain-English explanation of the weighted risk score calculation."""
    factors = [
        ("severity", "finding severity"),
        ("business_criticality", "business criticality"),
        ("data_sensitivity", "data sensitivity"),
        ("exposure", "network exposure"),
        ("control_gap", "overall control coverage gap"),
    ]
    contribs: list[tuple[str, float]] = []
    for key, label in factors:
        entry = factor_breakdown.get(key)
        if isinstance(entry, dict) and entry.get("weighted") is not None:
            contribs.append((label, float(entry["weighted"])))
    contribs.sort(key=lambda item: item[1], reverse=True)
    top_drivers = " and ".join(
        f"{label} (+{val:.1f} pts)" for label, val in contribs[:2]
    )

    base = (
        f"'{title}' received a {risk_tier.upper()} risk score of {risk_score:.1f}/100. "
        f"The primary score drivers are {top_drivers}, reflecting a {severity}-severity issue "
        f"on a {business_criticality}-criticality resource with {data_sensitivity} data "
        f"and {exposure_level} exposure."
    )
    if factor_breakdown.get("missing_data_applied"):
        strategy = str(factor_breakdown.get("missing_data_strategy", "conservative_midpoint"))
        base += (
            f" Because simulated telemetry was missing for a required attribute, "
            f"OBSCURA applied the '{strategy.replace('_', ' ')}' policy rather than "
            f"assuming full compliance or total compromise."
        )
    return base


def _filter_inventory_resources(
    db: Session,
    *,
    scenario_id: int,
    search: str | None,
    provider: str,
    environment: str,
    resource_type: str,
    risk_tier: str,
    data_sensitivity: str,
    encryption_status: str,
    owner_status: str,
) -> list[CloudResource]:
    stmt = select(CloudResource).where(CloudResource.scenario_id == scenario_id)

    if provider != "all":
        stmt = stmt.where(CloudResource.provider == provider)
    if environment != "all":
        stmt = stmt.where(CloudResource.environment == environment)
    if resource_type != "all":
        stmt = stmt.where(CloudResource.resource_type == resource_type)
    if data_sensitivity != "all":
        stmt = stmt.where(CloudResource.data_sensitivity == data_sensitivity)

    if encryption_status == "enabled":
        stmt = stmt.where(CloudResource.encryption_at_rest.is_(True))
    elif encryption_status == "disabled":
        stmt = stmt.where(CloudResource.encryption_at_rest.is_(False))
    elif encryption_status == "unknown":
        stmt = stmt.where(CloudResource.encryption_at_rest.is_(None))

    if owner_status == "assigned":
        stmt = stmt.where(CloudResource.owner.is_not(None), CloudResource.owner != "")
    elif owner_status == "unassigned":
        stmt = stmt.where((CloudResource.owner.is_(None)) | (CloudResource.owner == ""))

    if risk_tier == "critical":
        stmt = stmt.where(CloudResource.risk_score >= 75.0)
    elif risk_tier == "high":
        stmt = stmt.where(CloudResource.risk_score >= 50.0, CloudResource.risk_score < 75.0)
    elif risk_tier == "medium":
        stmt = stmt.where(CloudResource.risk_score >= 25.0, CloudResource.risk_score < 50.0)
    elif risk_tier == "low":
        stmt = stmt.where(CloudResource.risk_score < 25.0)

    if search and search.strip():
        needle = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            func.lower(CloudResource.name).like(needle)
            | func.lower(CloudResource.resource_uid).like(needle)
            | func.lower(CloudResource.region).like(needle)
            | func.lower(func.coalesce(CloudResource.owner, "")).like(needle)
            | func.lower(CloudResource.resource_type).like(needle)
        )

    return list(db.scalars(stmt).all())


def _counts_for_resources(
    db: Session,
    scenario_id: int,
    resource_ids: list[int],
) -> tuple[dict[int, int], dict[tuple[int, str], int]]:
    if not resource_ids:
        return {}, {}

    open_rows = db.execute(
        select(Finding.resource_id, func.count(Finding.id))
        .where(
            Finding.scenario_id == scenario_id,
            Finding.resource_id.in_(resource_ids),
            Finding.status.notin_(["resolved", "accepted_risk"]),
        )
        .group_by(Finding.resource_id)
    ).all()
    open_map = {int(rid): int(cnt) for rid, cnt in open_rows}

    eval_rows = db.execute(
        select(
            PolicyEvaluation.resource_id,
            PolicyEvaluation.outcome,
            func.count(PolicyEvaluation.id),
        )
        .where(
            PolicyEvaluation.scenario_id == scenario_id,
            PolicyEvaluation.resource_id.in_(resource_ids),
        )
        .group_by(PolicyEvaluation.resource_id, PolicyEvaluation.outcome)
    ).all()
    eval_map = {(int(rid), str(outcome)): int(cnt) for rid, outcome, cnt in eval_rows}
    return open_map, eval_map


def _to_inventory_item(
    res: CloudResource,
    open_map: dict[int, int],
    eval_map: dict[tuple[int, str], int],
) -> InventoryResourceItem:
    return InventoryResourceItem(
        id=res.id,
        resource_uid=res.resource_uid,
        name=res.name,
        provider=res.provider,
        resource_type=res.resource_type,
        region=res.region,
        environment=res.environment,
        owner=res.owner,
        business_criticality=res.business_criticality,
        data_sensitivity=res.data_sensitivity,
        exposure_level=res.exposure_level,
        encryption_at_rest=res.encryption_at_rest,
        encryption_in_transit=res.encryption_in_transit,
        logging_enabled=res.logging_enabled,
        backup_enabled=res.backup_enabled,
        retention_days=res.retention_days,
        data_classified=res.data_classified,
        risk_score=round(res.risk_score, 1),
        risk_tier=classify_risk_tier(res.risk_score),
        posture_score=round(max(0.0, 100.0 - res.risk_score), 1),
        open_findings_count=open_map.get(res.id, 0),
        passing_policies_count=eval_map.get((res.id, "pass"), 0),
        failing_policies_count=eval_map.get((res.id, "fail"), 0),
        unknown_policies_count=eval_map.get((res.id, "unknown"), 0),
        created_at=res.created_at,
    )


@router.get("", response_model=InventoryListResponse, summary="Search and paginate cloud inventory")
def list_inventory(
    scenario: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    provider: str = Query(default="all", pattern="^(all|aws|azure|gcp)$"),
    environment: str = Query(default="all", pattern="^(all|prod|test|dev)$"),
    resource_type: str = Query(default="all"),
    risk_tier: str = Query(default="all", pattern="^(all|critical|high|medium|low)$"),
    data_sensitivity: str = Query(
        default="all",
        pattern="^(all|public|internal|confidential|restricted)$",
    ),
    encryption_status: str = Query(default="all", pattern="^(all|enabled|disabled|unknown)$"),
    owner_status: str = Query(default="all", pattern="^(all|assigned|unassigned)$"),
    sort_by: str = Query(
        default="risk_score",
        pattern="^(risk_score|name|provider|environment|resource_type|created_at)$",
    ),
    sort_dir: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=5, le=100),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> InventoryListResponse:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    matched = _filter_inventory_resources(
        db,
        scenario_id=sc.id,
        search=search,
        provider=provider,
        environment=environment,
        resource_type=resource_type,
        risk_tier=risk_tier,
        data_sensitivity=data_sensitivity,
        encryption_status=encryption_status,
        owner_status=owner_status,
    )

    summary = InventorySummary(
        total_matching=len(matched),
        critical_risk_count=sum(1 for r in matched if r.risk_score >= 75.0),
        high_risk_count=sum(1 for r in matched if 50.0 <= r.risk_score < 75.0),
        unencrypted_count=sum(1 for r in matched if r.encryption_at_rest is False),
        unassigned_owner_count=sum(1 for r in matched if not r.owner),
    )

    reverse = sort_dir == "desc"
    sort_key_map = {
        "risk_score": lambda r: (r.risk_score, r.resource_uid),
        "name": lambda r: (r.name.lower(), r.resource_uid),
        "provider": lambda r: (r.provider, r.resource_uid),
        "environment": lambda r: (r.environment, r.resource_uid),
        "resource_type": lambda r: (r.resource_type, r.resource_uid),
        "created_at": lambda r: (r.created_at, r.resource_uid),
    }
    matched.sort(key=sort_key_map[sort_by], reverse=reverse)

    total = len(matched)
    total_pages = max(1, (total + page_size - 1) // page_size)
    safe_page = min(page, total_pages)
    start = (safe_page - 1) * page_size
    page_slice = matched[start : start + page_size]

    open_map, eval_map = _counts_for_resources(db, sc.id, [r.id for r in page_slice])
    items = [_to_inventory_item(r, open_map, eval_map) for r in page_slice]

    return InventoryListResponse(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        items=items,
        total=total,
        page=safe_page,
        page_size=page_size,
        total_pages=total_pages,
        summary=summary,
    )


@router.get("/export.csv", summary="Export filtered synthetic cloud inventory as CSV")
def export_inventory_csv(
    scenario: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    provider: str = Query(default="all", pattern="^(all|aws|azure|gcp)$"),
    environment: str = Query(default="all", pattern="^(all|prod|test|dev)$"),
    resource_type: str = Query(default="all"),
    risk_tier: str = Query(default="all", pattern="^(all|critical|high|medium|low)$"),
    data_sensitivity: str = Query(
        default="all",
        pattern="^(all|public|internal|confidential|restricted)$",
    ),
    encryption_status: str = Query(default="all", pattern="^(all|enabled|disabled|unknown)$"),
    owner_status: str = Query(default="all", pattern="^(all|assigned|unassigned)$"),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Synthetic scenario not found.")

    matched = _filter_inventory_resources(
        db,
        scenario_id=sc.id,
        search=search,
        provider=provider,
        environment=environment,
        resource_type=resource_type,
        risk_tier=risk_tier,
        data_sensitivity=data_sensitivity,
        encryption_status=encryption_status,
        owner_status=owner_status,
    )
    matched.sort(key=lambda r: (-r.risk_score, r.resource_uid))
    open_map, _ = _counts_for_resources(db, sc.id, [r.id for r in matched])

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "resource_uid",
            "name",
            "provider",
            "resource_type",
            "region",
            "environment",
            "owner",
            "business_criticality",
            "data_sensitivity",
            "exposure_level",
            "encryption_at_rest",
            "encryption_in_transit",
            "logging_enabled",
            "backup_enabled",
            "risk_score",
            "risk_tier",
            "open_findings",
            "synthetic_dataset",
        ]
    )
    for r in matched:
        writer.writerow(
            sanitize_csv_row(
                [
                    r.resource_uid,
                    r.name,
                    r.provider,
                    r.resource_type,
                    r.region,
                    r.environment,
                    r.owner or "unassigned",
                    r.business_criticality,
                    r.data_sensitivity,
                    r.exposure_level,
                    "unknown"
                    if r.encryption_at_rest is None
                    else str(r.encryption_at_rest).lower(),
                    "unknown"
                    if r.encryption_in_transit is None
                    else str(r.encryption_in_transit).lower(),
                    "unknown" if r.logging_enabled is None else str(r.logging_enabled).lower(),
                    "unknown" if r.backup_enabled is None else str(r.backup_enabled).lower(),
                    round(r.risk_score, 1),
                    classify_risk_tier(r.risk_score),
                    open_map.get(r.id, 0),
                    f"{sc.slug}-seed-{sc.seed}",
                ]
            )
        )

    buf.seek(0)
    filename = f"obscura-inventory-{sc.slug}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get(
    "/{resource_uid}",
    response_model=ResourceDetailResponse,
    summary="Inspect synthetic resource configuration, policies, risk factors, and findings",
)
def get_resource_detail(
    resource_uid: str,
    scenario: str | None = Query(default=None),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> ResourceDetailResponse:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Synthetic scenario not found.")

    res = db.scalar(
        select(CloudResource).where(
            CloudResource.scenario_id == sc.id,
            CloudResource.resource_uid == resource_uid,
        )
    )
    if res is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Synthetic resource '{resource_uid}' not found in scenario '{sc.slug}'.",
        )

    open_map, eval_map = _counts_for_resources(db, sc.id, [res.id])
    item = _to_inventory_item(res, open_map, eval_map)

    config = db.scalar(select(RiskModelConfig).where(RiskModelConfig.is_active.is_(True)))
    policies_by_id = {p.id: p for p in db.scalars(select(Policy)).all()}

    eval_rows = list(
        db.scalars(
            select(PolicyEvaluation).where(
                PolicyEvaluation.scenario_id == sc.id,
                PolicyEvaluation.resource_id == res.id,
                PolicyEvaluation.outcome != "not_applicable",
            )
        ).all()
    )
    applicable_policies: list[ResourcePolicyEvaluationItem] = []
    for ev in eval_rows:
        pol = policies_by_id.get(ev.policy_id)
        if pol is None:
            continue
        applicable_policies.append(
            ResourcePolicyEvaluationItem(
                policy_code=pol.policy_code,
                title=pol.title,
                category=pol.category,
                severity=pol.severity,
                outcome=ev.outcome,
                expected_state=pol.expected_state_json,
                actual_state=ev.actual_state_json,
                reason=ev.reason,
                remediation_guidance=pol.remediation_guidance,
                control_refs=pol.control_refs_json,
            )
        )
    outcome_rank = {"fail": 0, "unknown": 1, "pass": 2}
    applicable_policies.sort(key=lambda p: (outcome_rank.get(p.outcome, 3), p.policy_code))

    finding_rows = list(
        db.scalars(
            select(Finding)
            .where(Finding.scenario_id == sc.id, Finding.resource_id == res.id)
            .order_by(Finding.risk_score.desc(), Finding.id.asc())
        ).all()
    )
    findings: list[ResourceFindingItem] = []
    for f in finding_rows:
        pol = policies_by_id.get(f.policy_id)
        findings.append(
            ResourceFindingItem(
                id=f.id,
                finding_uid=f"FND-{f.id:05d}",
                policy_code=pol.policy_code if pol else "OBS-POL",
                title=f.title,
                category=f.category,
                severity=f.severity,
                status=f.status,
                risk_score=round(f.risk_score, 1),
                risk_tier=f.risk_tier,
                effort_hours=f.effort_hours,
                detected_at=f.detected_at,
                remediation_guidance=pol.remediation_guidance if pol else "Review control.",
                factor_breakdown=f.factor_breakdown_json,
                why_this_score=build_why_this_score(
                    title=f.title,
                    severity=f.severity,
                    risk_score=f.risk_score,
                    risk_tier=f.risk_tier,
                    business_criticality=res.business_criticality,
                    data_sensitivity=res.data_sensitivity,
                    exposure_level=res.exposure_level,
                    factor_breakdown=f.factor_breakdown_json,
                ),
            )
        )

    return ResourceDetailResponse(
        scenario_slug=sc.slug,
        resource=item,
        attributes=res.attributes_json,
        aggregation_method=config.aggregation_method if config else "dominant_bounded_residual",
        residual_alpha=config.residual_alpha if config else 0.15,
        missing_data_strategy=config.missing_data_strategy if config else "conservative_midpoint",
        applicable_policies=applicable_policies,
        findings=findings,
    )
