from __future__ import annotations

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.inventory import build_why_this_score
from app.core.security import AuthPrincipal, get_current_principal
from app.db.models import CloudResource, Finding, Policy, PolicyEvaluation
from app.db.session import get_db
from app.engines.pipeline import resolve_scenario

router = APIRouter(prefix="/findings", tags=["Security Findings"])

SEVERITY_ORDER = {"critical": 4, "high": 3, "medium": 2, "low": 1}


class FindingManagementItem(BaseModel):
    id: int
    finding_uid: str
    policy_code: str
    title: str
    category: str
    severity: str
    status: str
    outcome: str
    risk_score: float
    risk_tier: str
    effort_hours: float
    detected_at: datetime
    resource_uid: str
    resource_name: str
    resource_type: str
    provider: str
    region: str
    environment: str
    owner: str | None
    business_criticality: str
    data_sensitivity: str
    exposure_level: str
    remediation_guidance: str
    expected_state: dict[str, Any]
    actual_state: dict[str, Any]
    evaluation_reason: str
    control_refs: list[dict[str, str]]
    factor_breakdown: dict[str, Any]
    why_this_score: str


class SeverityDistribution(BaseModel):
    critical: int
    high: int
    medium: int
    low: int
    total: int


class CategoryCount(BaseModel):
    category: str
    count: int


class FindingsListResponse(BaseModel):
    scenario_slug: str
    scenario_name: str
    items: list[FindingManagementItem]
    total: int
    page: int
    page_size: int
    total_pages: int
    severity_counts: SeverityDistribution
    category_counts: list[CategoryCount]


@router.get("", response_model=FindingsListResponse, summary="Search, filter, and inspect findings")
def list_findings(
    scenario: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    provider: str = Query(default="all", pattern="^(all|aws|azure|gcp)$"),
    environment: str = Query(default="all", pattern="^(all|prod|test|dev)$"),
    severity: str = Query(default="all", pattern="^(all|critical|high|medium|low)$"),
    finding_status: str = Query(
        default="open",
        alias="status",
        pattern="^(all|open|under_review|in_progress|resolved|accepted_risk)$",
    ),
    category: str = Query(default="all"),
    resource_uid: str | None = Query(default=None),
    policy_code: str | None = Query(default=None),
    sort_by: str = Query(
        default="risk_score",
        pattern="^(risk_score|severity|detected_at|status|policy_code)$",
    ),
    sort_dir: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=5, le=100),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> FindingsListResponse:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    resources = {
        r.id: r
        for r in db.scalars(select(CloudResource).where(CloudResource.scenario_id == sc.id)).all()
    }
    policies = {p.id: p for p in db.scalars(select(Policy)).all()}
    evals = {
        e.id: e
        for e in db.scalars(
            select(PolicyEvaluation).where(PolicyEvaluation.scenario_id == sc.id)
        ).all()
    }

    raw_findings = list(
        db.scalars(select(Finding).where(Finding.scenario_id == sc.id)).all()
    )

    needle = search.strip().lower() if search and search.strip() else None

    # Base-filtered set (excludes severity filter so severity cards reflect active scope accurately)
    scoped: list[tuple[Finding, CloudResource, Policy | None, PolicyEvaluation | None]] = []
    for f in raw_findings:
        res = resources.get(f.resource_id)
        if res is None:
            continue
        pol = policies.get(f.policy_id)
        ev = evals.get(f.evaluation_id)

        if provider != "all" and res.provider != provider:
            continue
        if environment != "all" and res.environment != environment:
            continue
        if finding_status != "all" and f.status != finding_status:
            continue
        if category != "all" and f.category != category:
            continue
        if resource_uid and res.resource_uid != resource_uid:
            continue
        if policy_code and (pol is None or pol.policy_code.upper() != policy_code.upper()):
            continue

        if needle:
            f_uid = f"fnd-{f.id:05d}"
            p_code = pol.policy_code.lower() if pol else ""
            haystack = " ".join(
                [
                    f_uid,
                    f.title.lower(),
                    f.category.lower(),
                    p_code,
                    res.name.lower(),
                    res.resource_uid.lower(),
                    (res.owner or "").lower(),
                ]
            )
            if needle not in haystack:
                continue

        scoped.append((f, res, pol, ev))

    sev_dist = SeverityDistribution(
        critical=sum(1 for f, *_ in scoped if f.severity == "critical"),
        high=sum(1 for f, *_ in scoped if f.severity == "high"),
        medium=sum(1 for f, *_ in scoped if f.severity == "medium"),
        low=sum(1 for f, *_ in scoped if f.severity == "low"),
        total=len(scoped),
    )

    cat_totals: dict[str, int] = {}
    for f, *_ in scoped:
        cat_totals[f.category] = cat_totals.get(f.category, 0) + 1
    category_counts = [
        CategoryCount(category=cat, count=cnt)
        for cat, cnt in sorted(cat_totals.items(), key=lambda kv: (-kv[1], kv[0]))
    ]

    filtered = [
        row for row in scoped if severity == "all" or row[0].severity == severity
    ]

    reverse = sort_dir == "desc"
    sort_keys = {
        "risk_score": lambda row: (row[0].risk_score, row[0].id),
        "severity": lambda row: (SEVERITY_ORDER.get(row[0].severity, 0), row[0].risk_score),
        "detected_at": lambda row: (row[0].detected_at, row[0].id),
        "status": lambda row: (row[0].status, row[0].risk_score),
        "policy_code": lambda row: (row[2].policy_code if row[2] else "", row[0].id),
    }
    filtered.sort(key=sort_keys[sort_by], reverse=reverse)

    total = len(filtered)
    total_pages = max(1, (total + page_size - 1) // page_size)
    safe_page = min(page, total_pages)
    start = (safe_page - 1) * page_size
    page_rows = filtered[start : start + page_size]

    items: list[FindingManagementItem] = []
    for f, res, pol, ev in page_rows:
        p_code = pol.policy_code if pol else "OBS-POL"
        items.append(
            FindingManagementItem(
                id=f.id,
                finding_uid=f"FND-{f.id:05d}",
                policy_code=p_code,
                title=f.title,
                category=f.category,
                severity=f.severity,
                status=f.status,
                outcome=ev.outcome if ev else "fail",
                risk_score=round(f.risk_score, 1),
                risk_tier=f.risk_tier,
                effort_hours=f.effort_hours,
                detected_at=f.detected_at,
                resource_uid=res.resource_uid,
                resource_name=res.name,
                resource_type=res.resource_type,
                provider=res.provider,
                region=res.region,
                environment=res.environment,
                owner=res.owner,
                business_criticality=res.business_criticality,
                data_sensitivity=res.data_sensitivity,
                exposure_level=res.exposure_level,
                remediation_guidance=pol.remediation_guidance if pol else "Review control state.",
                expected_state=pol.expected_state_json if pol else {},
                actual_state=ev.actual_state_json if ev else {},
                evaluation_reason=ev.reason if ev else (f.notes or ""),
                control_refs=pol.control_refs_json if pol else [],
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

    return FindingsListResponse(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        items=items,
        total=total,
        page=safe_page,
        page_size=page_size,
        total_pages=total_pages,
        severity_counts=sev_dist,
        category_counts=category_counts,
    )
