from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import AuthPrincipal, get_current_principal
from app.db.models import CloudResource, Finding, Policy
from app.db.session import get_db
from app.engines.pipeline import resolve_scenario

router = APIRouter(prefix="/search", tags=["Global Search"])


class SearchResourceHit(BaseModel):
    resource_uid: str
    name: str
    provider: str
    resource_type: str
    environment: str
    risk_score: float


class SearchFindingHit(BaseModel):
    id: int
    finding_uid: str
    title: str
    policy_code: str
    severity: str
    risk_score: float
    resource_uid: str


class SearchPolicyHit(BaseModel):
    policy_code: str
    title: str
    category: str
    severity: str


class GlobalSearchResponse(BaseModel):
    query: str
    scenario_slug: str
    resources: list[SearchResourceHit]
    findings: list[SearchFindingHit]
    policies: list[SearchPolicyHit]


@router.get(
    "",
    response_model=GlobalSearchResponse,
    summary="Global search across resources, findings, and policies",
)
def global_search(
    q: str = Query(..., min_length=1, max_length=100),
    scenario: str | None = Query(default=None),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> GlobalSearchResponse:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Synthetic scenario not found.")

    needle = f"%{q.strip().lower()}%"

    res_rows = list(
        db.scalars(
            select(CloudResource)
            .where(
                CloudResource.scenario_id == sc.id,
                func.lower(CloudResource.name).like(needle)
                | func.lower(CloudResource.resource_uid).like(needle)
                | func.lower(CloudResource.resource_type).like(needle)
                | func.lower(func.coalesce(CloudResource.owner, "")).like(needle),
            )
            .order_by(CloudResource.risk_score.desc())
            .limit(6)
        ).all()
    )

    pol_rows = list(
        db.scalars(
            select(Policy)
            .where(
                func.lower(Policy.policy_code).like(needle)
                | func.lower(Policy.title).like(needle)
                | func.lower(Policy.category).like(needle)
            )
            .order_by(Policy.policy_code.asc())
            .limit(5)
        ).all()
    )

    policies_by_id = {p.id: p for p in db.scalars(select(Policy)).all()}
    res_uid_by_id = {
        r.id: r.resource_uid
        for r in db.scalars(select(CloudResource).where(CloudResource.scenario_id == sc.id)).all()
    }
    finding_rows = list(
        db.scalars(
            select(Finding)
            .where(
                Finding.scenario_id == sc.id,
                Finding.status != "resolved",
                func.lower(Finding.title).like(needle)
                | func.lower(Finding.category).like(needle),
            )
            .order_by(Finding.risk_score.desc())
            .limit(6)
        ).all()
    )

    return GlobalSearchResponse(
        query=q.strip(),
        scenario_slug=sc.slug,
        resources=[
            SearchResourceHit(
                resource_uid=r.resource_uid,
                name=r.name,
                provider=r.provider,
                resource_type=r.resource_type,
                environment=r.environment,
                risk_score=round(r.risk_score, 1),
            )
            for r in res_rows
        ],
        findings=[
            SearchFindingHit(
                id=f.id,
                finding_uid=f"FND-{f.id:05d}",
                title=f.title,
                policy_code=policies_by_id[f.policy_id].policy_code
                if f.policy_id in policies_by_id
                else "OBS-POL",
                severity=f.severity,
                risk_score=round(f.risk_score, 1),
                resource_uid=res_uid_by_id.get(f.resource_id, ""),
            )
            for f in finding_rows
        ],
        policies=[
            SearchPolicyHit(
                policy_code=p.policy_code,
                title=p.title,
                category=p.category,
                severity=p.severity,
            )
            for p in pol_rows
        ],
    )
