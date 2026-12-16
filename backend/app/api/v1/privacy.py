from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit_helper import record_audit_event
from app.core.security import AuthPrincipal, get_current_principal
from app.db.session import get_db
from app.engines.pipeline import resolve_scenario
from app.engines.privacy_engine import (
    build_privacy_overview,
    run_privacy_transformation,
    run_privacy_utility_sweep,
)

router = APIRouter(prefix="/privacy", tags=["Privacy & Data Protection"])


class PrivacyLabRequest(BaseModel):
    technique: Literal[
        "masking",
        "pseudonymization",
        "tokenization",
        "generalization",
        "k_anonymity",
        "differential_privacy",
    ] = "k_anonymity"
    dataset_size: int = Field(default=200, ge=50, le=500)
    seed: int = Field(default=42, ge=1, le=999999)
    generalization_level: int = Field(default=2, ge=1, le=3)
    k_value: int = Field(default=5, ge=2, le=25)
    epsilon: float = Field(default=1.0, ge=0.05, le=10.0)


class PrivacySweepRequest(BaseModel):
    dataset_size: int = Field(default=200, ge=50, le=500)
    seed: int = Field(default=42, ge=1, le=999999)


@router.get("/overview", summary="Synthetic PII inventory & privacy engineering posture")
def privacy_overview(
    scenario: str | None = Query(default=None, max_length=64),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Scenario not found.")
    return build_privacy_overview(db, sc)


@router.post("/lab/transform", summary="Execute interactive Data Privacy Lab transformation")
def privacy_lab_transform(
    payload: PrivacyLabRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    result = run_privacy_transformation(
        technique=payload.technique,
        dataset_size=payload.dataset_size,
        seed=payload.seed,
        generalization_level=payload.generalization_level,
        k_value=payload.k_value,
        epsilon=payload.epsilon,
    )
    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="privacy.experiment_executed",
        entity_type="privacy_lab",
        entity_id=payload.technique,
        summary=(
            f"Executed {payload.technique} experiment on N={payload.dataset_size} "
            f"synthetic records (utility {result['data_utility_pct']}%)"
        ),
        details={
            "technique": payload.technique,
            "dataset_size": payload.dataset_size,
            "seed": payload.seed,
            "k_value": payload.k_value if payload.technique == "k_anonymity" else None,
            "epsilon": payload.epsilon if payload.technique == "differential_privacy" else None,
            "data_utility_pct": result["data_utility_pct"],
            "processing_time_ms": result["processing_time_ms"],
        },
    )
    db.commit()
    return result


@router.post(
    "/lab/utility-sweep", summary="Run dynamic Privacy vs. Data Utility experimental sweep"
)
def privacy_utility_sweep(
    payload: PrivacySweepRequest,
    _principal: AuthPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    return run_privacy_utility_sweep(
        dataset_size=payload.dataset_size,
        seed=payload.seed,
    )
