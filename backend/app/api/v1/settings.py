from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import AuthPrincipal, get_current_principal, require_role
from app.db.bootstrap import record_audit_event
from app.db.models import RiskModelConfig, Scenario
from app.db.session import get_db
from app.engines.pipeline import ensure_scenario_seeded, evaluate_and_score_scenario
from app.schemas.common import RiskModelConfigResponse, RiskModelConfigUpdate

router = APIRouter(prefix="/settings", tags=["Platform Settings"])


@router.get(
    "/risk-model",
    response_model=RiskModelConfigResponse,
    summary="Get active experimental risk model configuration",
)
def get_risk_model(
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> RiskModelConfig:
    config = db.scalar(select(RiskModelConfig).where(RiskModelConfig.is_active.is_(True)))
    if config is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active risk model configuration not found.",
        )
    return config


@router.put(
    "/risk-model",
    response_model=RiskModelConfigResponse,
    summary="Update experimental risk scoring weights & aggregation settings (Admin)",
)
def update_risk_model(
    payload: RiskModelConfigUpdate,
    request: Request,
    principal: AuthPrincipal = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> RiskModelConfig:
    config = db.scalar(select(RiskModelConfig).where(RiskModelConfig.is_active.is_(True)))
    if config is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active risk model configuration not found.",
        )

    config.w_severity = round(payload.w_severity, 4)
    config.w_criticality = round(payload.w_criticality, 4)
    config.w_sensitivity = round(payload.w_sensitivity, 4)
    config.w_exposure = round(payload.w_exposure, 4)
    config.w_control_gap = round(payload.w_control_gap, 4)
    config.missing_data_strategy = payload.missing_data_strategy
    config.aggregation_method = payload.aggregation_method
    config.residual_alpha = round(payload.residual_alpha, 4)
    config.updated_by = principal.username
    db.flush()

    active_scenario = db.scalar(select(Scenario).where(Scenario.is_active.is_(True)))
    if active_scenario is not None:
        ensure_scenario_seeded(db, active_scenario)
        evaluate_and_score_scenario(db, active_scenario)

    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="settings.risk_model_updated",
        entity_type="risk_model_config",
        entity_id=str(config.id),
        summary=(
            f"Updated risk model weights (missing={config.missing_data_strategy}, "
            f"aggregation={config.aggregation_method})."
        ),
        details=payload.model_dump(),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(config)
    return config
