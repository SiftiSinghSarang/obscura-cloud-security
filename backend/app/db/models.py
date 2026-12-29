from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(24), nullable=False, default="viewer")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Scenario(Base):
    __tablename__ = "scenarios"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    seed: Mapped[int] = mapped_column(Integer, nullable=False, default=42)
    target_resource_count: Mapped[int] = mapped_column(Integer, nullable=False, default=320)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_seeded: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    resources: Mapped[list[CloudResource]] = relationship(
        back_populates="scenario",
        cascade="all, delete-orphan",
    )


class CloudResource(Base):
    __tablename__ = "cloud_resources"
    __table_args__ = (
        UniqueConstraint("scenario_id", "resource_uid", name="uq_resource_scenario_uid"),
        Index("ix_resources_scenario_provider_env", "scenario_id", "provider", "environment"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"),
        nullable=False,
    )
    resource_uid: Mapped[str] = mapped_column(String(96), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    provider: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    resource_type: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    region: Mapped[str] = mapped_column(String(48), nullable=False)
    environment: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    owner: Mapped[str | None] = mapped_column(String(120), nullable=True)
    business_criticality: Mapped[str] = mapped_column(String(24), nullable=False)
    data_sensitivity: Mapped[str] = mapped_column(String(24), nullable=False)
    exposure_level: Mapped[str] = mapped_column(String(24), nullable=False)
    encryption_at_rest: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    encryption_in_transit: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    logging_enabled: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    backup_enabled: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    retention_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    data_classified: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    attributes_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    risk_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    scenario: Mapped[Scenario] = relationship(back_populates="resources")


class ResourceRelationship(Base):
    __tablename__ = "resource_relationships"
    __table_args__ = (
        Index("ix_relationships_scenario", "scenario_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"),
        nullable=False,
    )
    source_resource_id: Mapped[int] = mapped_column(
        ForeignKey("cloud_resources.id", ondelete="CASCADE"),
        nullable=False,
    )
    target_resource_id: Mapped[int] = mapped_column(
        ForeignKey("cloud_resources.id", ondelete="CASCADE"),
        nullable=False,
    )
    relationship_type: Mapped[str] = mapped_column(String(48), nullable=False)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)


class IAMIdentity(Base):
    __tablename__ = "iam_identities"
    __table_args__ = (
        UniqueConstraint("scenario_id", "identity_uid", name="uq_iam_scenario_uid"),
        Index("ix_iam_scenario_provider", "scenario_id", "provider"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"),
        nullable=False,
    )
    identity_uid: Mapped[str] = mapped_column(String(96), nullable=False)
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    identity_type: Mapped[str] = mapped_column(String(32), nullable=False)
    provider: Mapped[str] = mapped_column(String(16), nullable=False)
    environment: Mapped[str] = mapped_column(String(24), nullable=False)
    mfa_enabled: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="active")
    last_activity_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_access_review_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    permissions_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    unnecessary_permissions_json: Mapped[list[str]] = mapped_column(
        JSON,
        nullable=False,
        default=list,
    )
    roles_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    linked_resource_id: Mapped[int | None] = mapped_column(
        ForeignKey("cloud_resources.id", ondelete="SET NULL"),
        nullable=True,
    )


class Policy(Base):
    __tablename__ = "policies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    policy_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    applicability_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    expected_state_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    remediation_guidance: Mapped[str] = mapped_column(Text, nullable=False)
    effort_hours: Mapped[float] = mapped_column(Float, nullable=False, default=2.0)
    control_refs_json: Mapped[list[dict[str, str]]] = mapped_column(
        JSON,
        nullable=False,
        default=list,
    )
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    version: Mapped[str] = mapped_column(String(24), nullable=False, default="1.0.0")


class PolicyEvaluation(Base):
    __tablename__ = "policy_evaluations"
    __table_args__ = (
        UniqueConstraint(
            "scenario_id",
            "resource_id",
            "policy_id",
            name="uq_policy_eval_scenario_resource_policy",
        ),
        Index("ix_policy_eval_scenario_outcome", "scenario_id", "outcome"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"),
        nullable=False,
    )
    resource_id: Mapped[int] = mapped_column(
        ForeignKey("cloud_resources.id", ondelete="CASCADE"),
        nullable=False,
    )
    policy_id: Mapped[int] = mapped_column(
        ForeignKey("policies.id", ondelete="CASCADE"),
        nullable=False,
    )
    outcome: Mapped[str] = mapped_column(String(24), nullable=False)
    actual_state_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    evaluated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Finding(Base):
    __tablename__ = "findings"
    __table_args__ = (
        UniqueConstraint(
            "scenario_id",
            "resource_id",
            "policy_id",
            name="uq_finding_scenario_resource_policy",
        ),
        Index("ix_findings_scenario_status_severity", "scenario_id", "status", "severity"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"),
        nullable=False,
    )
    evaluation_id: Mapped[int] = mapped_column(
        ForeignKey("policy_evaluations.id", ondelete="CASCADE"),
        nullable=False,
    )
    resource_id: Mapped[int] = mapped_column(
        ForeignKey("cloud_resources.id", ondelete="CASCADE"),
        nullable=False,
    )
    policy_id: Mapped[int] = mapped_column(
        ForeignKey("policies.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="open")
    risk_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    risk_tier: Mapped[str] = mapped_column(String(16), nullable=False, default="low")
    factor_breakdown_json: Mapped[dict[str, Any]] = mapped_column(
        JSON,
        nullable=False,
        default=dict,
    )
    assignee: Mapped[str | None] = mapped_column(String(120), nullable=True)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    effort_hours: Mapped[float] = mapped_column(Float, nullable=False, default=2.0)
    detected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        onupdate=_utcnow,
    )


class RemediationEvent(Base):
    __tablename__ = "remediation_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    finding_id: Mapped[int] = mapped_column(
        ForeignKey("findings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    actor_username: Mapped[str] = mapped_column(String(64), nullable=False)
    action: Mapped[str] = mapped_column(String(48), nullable=False)
    previous_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    new_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    posture_delta: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class RiskModelConfig(Base):
    __tablename__ = "risk_model_configs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    w_severity: Mapped[float] = mapped_column(Float, nullable=False, default=0.30)
    w_criticality: Mapped[float] = mapped_column(Float, nullable=False, default=0.25)
    w_sensitivity: Mapped[float] = mapped_column(Float, nullable=False, default=0.20)
    w_exposure: Mapped[float] = mapped_column(Float, nullable=False, default=0.15)
    w_control_gap: Mapped[float] = mapped_column(Float, nullable=False, default=0.10)
    missing_data_strategy: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="conservative_midpoint",
    )
    aggregation_method: Mapped[str] = mapped_column(
        String(36),
        nullable=False,
        default="dominant_bounded_residual",
    )
    residual_alpha: Mapped[float] = mapped_column(Float, nullable=False, default=0.15)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    updated_by: Mapped[str] = mapped_column(String(64), nullable=False, default="system")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        onupdate=_utcnow,
    )


class SimulationScenario(Base):
    __tablename__ = "simulation_scenarios"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    slot: Mapped[str] = mapped_column(String(24), nullable=False, default="custom")
    controls_config_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    baseline_metrics_json: Mapped[dict[str, Any]] = mapped_column(
        JSON,
        nullable=False,
        default=dict,
    )
    simulated_metrics_json: Mapped[dict[str, Any]] = mapped_column(
        JSON,
        nullable=False,
        default=dict,
    )
    affected_resource_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    estimated_effort_hours: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    created_by: Mapped[str] = mapped_column(String(64), nullable=False, default="demo-viewer")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class PostureHistory(Base):
    __tablename__ = "posture_history"
    __table_args__ = (
        Index(
            "ix_posture_history_lookup",
            "scenario_id",
            "snapshot_date",
            "provider",
            "environment",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"),
        nullable=False,
    )
    snapshot_date: Mapped[date] = mapped_column(Date, nullable=False)
    provider: Mapped[str] = mapped_column(String(16), nullable=False, default="all")
    environment: Mapped[str] = mapped_column(String(24), nullable=False, default="all")
    posture_score: Mapped[float] = mapped_column(Float, nullable=False)
    overall_risk_score: Mapped[float] = mapped_column(Float, nullable=False)
    critical_findings: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    high_findings: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    medium_findings: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    low_findings: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    resolved_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    recurred_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    compliance_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    encryption_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    mfa_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    mttr_hours: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)


class PrivacyAsset(Base):
    __tablename__ = "privacy_assets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    resource_id: Mapped[int] = mapped_column(
        ForeignKey("cloud_resources.id", ondelete="CASCADE"),
        nullable=False,
    )
    data_category: Mapped[str] = mapped_column(String(64), nullable=False)
    pii_fields_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    synthetic_record_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    retention_policy_days: Mapped[int] = mapped_column(Integer, nullable=False, default=365)
    actual_retention_days: Mapped[int] = mapped_column(Integer, nullable=False, default=365)
    minimization_compliant: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    masking_applied: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    pseudonymized: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    pia_status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")


class ComplianceControl(Base):
    __tablename__ = "compliance_controls"
    __table_args__ = (
        UniqueConstraint("framework", "concept_ref", name="uq_compliance_framework_concept"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    framework: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    concept_ref: Mapped[str] = mapped_column(String(64), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    source_url: Mapped[str] = mapped_column(String(300), nullable=False)
    mapped_policy_codes_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)


class ExperimentRun(Base):
    __tablename__ = "experiment_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    seed_start: Mapped[int] = mapped_column(Integer, nullable=False, default=1000)
    num_seeds: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    dataset_sizes_json: Mapped[list[int]] = mapped_column(JSON, nullable=False, default=list)
    budgets_json: Mapped[list[float]] = mapped_column(JSON, nullable=False, default=list)
    weights_json: Mapped[dict[str, float]] = mapped_column(JSON, nullable=False, default=dict)
    aggregation_method: Mapped[str] = mapped_column(
        String(36),
        nullable=False,
        default="dominant_bounded_residual",
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="completed")
    summary_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    trials: Mapped[list[ExperimentTrial]] = relationship(
        back_populates="run",
        cascade="all, delete-orphan",
    )


class ExperimentTrial(Base):
    __tablename__ = "experiment_trials"
    __table_args__ = (
        Index("ix_experiment_trials_run_strategy", "run_id", "strategy"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[int] = mapped_column(
        ForeignKey("experiment_runs.id", ondelete="CASCADE"),
        nullable=False,
    )
    seed: Mapped[int] = mapped_column(Integer, nullable=False)
    dataset_size: Mapped[int] = mapped_column(Integer, nullable=False)
    budget_hours: Mapped[float] = mapped_column(Float, nullable=False)
    strategy: Mapped[str] = mapped_column(String(32), nullable=False)
    total_risk_reduction: Mapped[float] = mapped_column(Float, nullable=False)
    critical_resources_improved: Mapped[int] = mapped_column(Integer, nullable=False)
    pii_exposure_reduced: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    graph_centrality_risk_reduced: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    policy_coverage_delta: Mapped[float] = mapped_column(Float, nullable=False)
    effort_spent: Mapped[float] = mapped_column(Float, nullable=False)
    remaining_high_risk: Mapped[int] = mapped_column(Integer, nullable=False)
    runtime_ms: Mapped[float] = mapped_column(Float, nullable=False)

    run: Mapped[ExperimentRun] = relationship(back_populates="trials")


class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_logs_created_event", "created_at", "event_type"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_username: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    actor_role: Mapped[str] = mapped_column(String(24), nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column(String(48), nullable=False)
    entity_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    summary: Mapped[str] = mapped_column(String(255), nullable=False)
    details_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


# ==============================================================================
# OBSCURA v2.0 — Cloud Resilience & Disaster Recovery (Phase 1 Additive Models)
# ==============================================================================


class ResourceResilienceProfile(Base):
    """Per-resource utilization, lifecycle, cost, HA, and SPOF telemetry."""

    __tablename__ = "resource_resilience_profiles"
    __table_args__ = (
        UniqueConstraint("scenario_id", "resource_id", name="uq_res_profile_scenario_resource"),
        Index("ix_res_profile_scenario_dept", "scenario_id", "department"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"),
        nullable=False,
    )
    resource_id: Mapped[int] = mapped_column(
        ForeignKey("cloud_resources.id", ondelete="CASCADE"),
        nullable=False,
    )
    lifecycle_state: Mapped[str] = mapped_column(String(24), nullable=False, default="active")
    provisioning_status: Mapped[str] = mapped_column(String(24), nullable=False, default="healthy")
    department: Mapped[str] = mapped_column(String(64), nullable=False, default="Platform")
    tier_size: Mapped[str] = mapped_column(String(24), nullable=False, default="medium")
    cpu_utilization_pct: Mapped[float] = mapped_column(Float, nullable=False, default=45.0)
    memory_utilization_pct: Mapped[float] = mapped_column(Float, nullable=False, default=52.0)
    storage_utilization_pct: Mapped[float] = mapped_column(Float, nullable=False, default=58.0)
    network_utilization_pct: Mapped[float] = mapped_column(Float, nullable=False, default=32.0)
    allocated_capacity_units: Mapped[float] = mapped_column(Float, nullable=False, default=100.0)
    consumed_capacity_units: Mapped[float] = mapped_column(Float, nullable=False, default=52.0)
    storage_capacity_gb: Mapped[float] = mapped_column(Float, nullable=False, default=500.0)
    storage_used_gb: Mapped[float] = mapped_column(Float, nullable=False, default=260.0)
    is_underutilized: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    monthly_cost_usd: Mapped[float] = mapped_column(Float, nullable=False, default=180.0)
    availability_model: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="single_instance",
    )
    primary_zone: Mapped[str] = mapped_column(String(48), nullable=False, default="zone-a")
    secondary_zone: Mapped[str | None] = mapped_column(String(48), nullable=True)
    replica_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    load_balanced: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    multi_zone: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    multi_region: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    measured_availability_pct: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=99.9,
    )
    is_single_point_of_failure: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )
    spof_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    backup_location: Mapped[str | None] = mapped_column(String(80), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class BackupJob(Base):
    """Synthetic backup record supporting chain dependencies, 3-2-1, immutability, and testing."""

    __tablename__ = "backup_jobs"
    __table_args__ = (
        UniqueConstraint("scenario_id", "backup_uid", name="uq_backup_scenario_uid"),
        Index("ix_backup_jobs_scenario_resource", "scenario_id", "resource_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"),
        nullable=False,
    )
    resource_id: Mapped[int] = mapped_column(
        ForeignKey("cloud_resources.id", ondelete="CASCADE"),
        nullable=False,
    )
    backup_uid: Mapped[str] = mapped_column(String(64), nullable=False)
    backup_type: Mapped[str] = mapped_column(String(24), nullable=False, default="full")
    chain_root_uid: Mapped[str | None] = mapped_column(String(64), nullable=True)
    parent_backup_uid: Mapped[str | None] = mapped_column(String(64), nullable=True)
    frequency: Mapped[str] = mapped_column(String(24), nullable=False, default="daily")
    last_backup_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    next_scheduled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    size_gb: Mapped[float] = mapped_column(Float, nullable=False, default=120.0)
    storage_location: Mapped[str] = mapped_column(String(80), nullable=False)
    storage_media_type: Mapped[str] = mapped_column(
        String(36),
        nullable=False,
        default="object_storage",
    )
    is_offsite: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    copy_count: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    retention_days: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    encrypted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    immutable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    job_status: Mapped[str] = mapped_column(String(24), nullable=False, default="succeeded")
    integrity_status: Mapped[str] = mapped_column(String(24), nullable=False, default="verified")
    restoration_test_status: Mapped[str] = mapped_column(
        String(24),
        nullable=False,
        default="not_tested",
    )
    last_restoration_test_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    estimated_restore_minutes: Mapped[float] = mapped_column(Float, nullable=False, default=45.0)
    rpo_gap_minutes: Mapped[float] = mapped_column(Float, nullable=False, default=60.0)


class BusinessService(Base):
    """Fictional business service recovery plan with RTO, RPO, MTTR, MTBF, and MTPD."""

    __tablename__ = "business_services"
    __table_args__ = (
        UniqueConstraint("scenario_id", "service_uid", name="uq_service_scenario_uid"),
        Index("ix_business_services_scenario", "scenario_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"),
        nullable=False,
    )
    service_uid: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    department: Mapped[str] = mapped_column(String(64), nullable=False)
    business_criticality: Mapped[str] = mapped_column(String(24), nullable=False)
    recovery_priority: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    target_rto_minutes: Mapped[float] = mapped_column(Float, nullable=False)
    target_rpo_minutes: Mapped[float] = mapped_column(Float, nullable=False)
    mtpd_minutes: Mapped[float] = mapped_column(Float, nullable=False)
    simulated_recovery_minutes: Mapped[float | None] = mapped_column(Float, nullable=True)
    simulated_data_loss_minutes: Mapped[float | None] = mapped_column(Float, nullable=True)
    mttr_minutes: Mapped[float] = mapped_column(Float, nullable=False, default=45.0)
    mtbf_hours: Mapped[float] = mapped_column(Float, nullable=False, default=720.0)
    latest_recoverable_backup_uid: Mapped[str | None] = mapped_column(String(64), nullable=True)
    linked_resource_uids_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    dependency_service_uids_json: Mapped[list[str]] = mapped_column(
        JSON,
        nullable=False,
        default=list,
    )
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class ResilienceOutageEvent(Base):
    """Deterministic synthetic 90-day outage & availability timeline record."""

    __tablename__ = "resilience_outage_events"
    __table_args__ = (
        UniqueConstraint("scenario_id", "event_uid", name="uq_outage_scenario_uid"),
        Index("ix_outage_events_scenario_date", "scenario_id", "occurred_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"),
        nullable=False,
    )
    event_uid: Mapped[str] = mapped_column(String(64), nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    provider: Mapped[str] = mapped_column(String(16), nullable=False)
    region: Mapped[str] = mapped_column(String(48), nullable=False)
    service_name: Mapped[str] = mapped_column(String(120), nullable=False)
    cause_category: Mapped[str] = mapped_column(String(48), nullable=False)
    duration_minutes: Mapped[float] = mapped_column(Float, nullable=False)
    recovered_via_failover: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    availability_impact_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.01)
    summary: Mapped[str] = mapped_column(String(255), nullable=False)


class ResilienceModelConfig(Base):
    """Configurable 6-factor experimental resilience readiness weights."""

    __tablename__ = "resilience_model_configs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(
        String(96),
        unique=True,
        nullable=False,
        default="OBSCURA Experimental Resilience Model",
    )
    w_backup_coverage: Mapped[float] = mapped_column(Float, nullable=False, default=0.20)
    w_rto_compliance: Mapped[float] = mapped_column(Float, nullable=False, default=0.20)
    w_rpo_compliance: Mapped[float] = mapped_column(Float, nullable=False, default=0.20)
    w_redundancy: Mapped[float] = mapped_column(Float, nullable=False, default=0.15)
    w_restoration_testing: Mapped[float] = mapped_column(Float, nullable=False, default=0.15)
    w_dependency_resilience: Mapped[float] = mapped_column(Float, nullable=False, default=0.10)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    updated_by: Mapped[str] = mapped_column(String(64), nullable=False, default="system")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
