from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import AuthPrincipal, get_current_principal, require_role
from app.db.bootstrap import record_audit_event
from app.db.models import Scenario
from app.db.session import get_db
from app.engines.pipeline import ensure_scenario_seeded
from app.schemas.common import ScenarioResponse

router = APIRouter(prefix="/scenarios", tags=["Synthetic Scenarios"])


@router.get(
    "",
    response_model=list[ScenarioResponse],
    summary="List selectable synthetic scenarios",
)
def list_scenarios(
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> list[Scenario]:
    return list(db.scalars(select(Scenario).order_by(Scenario.id.asc())).all())


@router.get("/active", response_model=ScenarioResponse, summary="Get active synthetic scenario")
def get_active_scenario(
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> Scenario:
    scenario = db.scalar(select(Scenario).where(Scenario.is_active.is_(True)))
    if scenario is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active synthetic scenario configured.",
        )
    return scenario


@router.post(
    "/{slug}/activate",
    response_model=ScenarioResponse,
    summary="Activate a synthetic organization scenario (Analyst/Admin)",
)
def activate_scenario(
    slug: str,
    request: Request,
    principal: AuthPrincipal = Depends(require_role("analyst")),
    db: Session = Depends(get_db),
) -> Scenario:
    target = db.scalar(select(Scenario).where(Scenario.slug == slug))
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Synthetic scenario '{slug}' not found.",
        )

    for scenario in db.scalars(select(Scenario)).all():
        scenario.is_active = scenario.id == target.id

    ensure_scenario_seeded(db, target)

    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="scenario.activated",
        entity_type="scenario",
        entity_id=target.slug,
        summary=(
            f"Activated synthetic scenario '{target.name}' "
            f"(seed={target.seed}, resources={target.target_resource_count})."
        ),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(target)
    return target


@router.post(
    "/{slug}/reseed",
    response_model=ScenarioResponse,
    summary="Deterministically regenerate synthetic dataset for a scenario (Analyst/Admin)",
)
def reseed_scenario(
    slug: str,
    request: Request,
    principal: AuthPrincipal = Depends(require_role("analyst")),
    db: Session = Depends(get_db),
) -> Scenario:
    target = db.scalar(select(Scenario).where(Scenario.slug == slug))
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Synthetic scenario '{slug}' not found.",
        )

    ensure_scenario_seeded(db, target, force_reseed=True)
    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="scenario.reseeded",
        entity_type="scenario",
        entity_id=target.slug,
        summary=(
            f"Deterministically regenerated synthetic scenario '{target.name}' "
            f"from seed {target.seed}."
        ),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(target)
    return target
