from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    application: str
    tagline: str
    version: str
    environment: str
    public_demo_mode: bool = False
    database_dialect: str
    database_connected: bool
    simulated_environment_notice: str
    timestamp: datetime


class PrincipalResponse(BaseModel):
    username: str
    email: str
    full_name: str
    role: Literal["viewer", "analyst", "admin"]
    is_demo_readonly: bool


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=64)
    password: str = Field(..., min_length=8, max_length=128)


class LoginResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    principal: PrincipalResponse


class ScenarioResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    name: str
    description: str
    seed: int
    target_resource_count: int
    is_active: bool
    is_seeded: bool
    created_at: datetime


class RiskModelConfigResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    w_severity: float
    w_criticality: float
    w_sensitivity: float
    w_exposure: float
    w_control_gap: float
    missing_data_strategy: Literal[
        "conservative_midpoint",
        "penalize_unknown",
        "exclude_and_flag",
    ]
    aggregation_method: Literal[
        "dominant_bounded_residual",
        "probabilistic_union",
    ]
    residual_alpha: float
    is_active: bool
    updated_by: str
    updated_at: datetime
    methodology_disclaimer: str = (
        "Experimental weighted scoring model for analytical and educational use; "
        "not an industry-certified risk formula."
    )


class RiskModelConfigUpdate(BaseModel):
    w_severity: float = Field(..., ge=0.0, le=1.0)
    w_criticality: float = Field(..., ge=0.0, le=1.0)
    w_sensitivity: float = Field(..., ge=0.0, le=1.0)
    w_exposure: float = Field(..., ge=0.0, le=1.0)
    w_control_gap: float = Field(..., ge=0.0, le=1.0)
    missing_data_strategy: Literal[
        "conservative_midpoint",
        "penalize_unknown",
        "exclude_and_flag",
    ] = "conservative_midpoint"
    aggregation_method: Literal[
        "dominant_bounded_residual",
        "probabilistic_union",
    ] = "dominant_bounded_residual"
    residual_alpha: float = Field(default=0.15, ge=0.05, le=0.50)

    @model_validator(mode="after")
    def check_weights_sum_to_one(self) -> RiskModelConfigUpdate:
        total = (
            self.w_severity
            + self.w_criticality
            + self.w_sensitivity
            + self.w_exposure
            + self.w_control_gap
        )
        if abs(total - 1.0) > 1e-4:
            raise ValueError(
                f"Risk factor weights must sum to 1.00 (received {total:.4f})."
            )
        return self


class AuditLogItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_username: str
    actor_role: str
    event_type: str
    entity_type: str
    entity_id: str | None
    summary: str
    details_json: dict[str, Any]
    created_at: datetime


class AuditLogListResponse(BaseModel):
    items: list[AuditLogItem]
    total: int
    limit: int
    offset: int
