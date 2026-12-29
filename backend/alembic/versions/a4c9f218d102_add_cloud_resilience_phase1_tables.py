"""add_cloud_resilience_phase1_tables

Revision ID: a4c9f218d102
Revises: efbc975f2e56
Create Date: 2026-12-28 23:59:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a4c9f218d102"
down_revision: str | Sequence[str] | None = "efbc975f2e56"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add additive Cloud Resilience & Disaster Recovery Phase 1 tables."""
    op.create_table(
        "resource_resilience_profiles",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("scenario_id", sa.Integer(), nullable=False),
        sa.Column("resource_id", sa.Integer(), nullable=False),
        sa.Column("lifecycle_state", sa.String(length=24), nullable=False),
        sa.Column("provisioning_status", sa.String(length=24), nullable=False),
        sa.Column("department", sa.String(length=64), nullable=False),
        sa.Column("tier_size", sa.String(length=24), nullable=False),
        sa.Column("cpu_utilization_pct", sa.Float(), nullable=False),
        sa.Column("memory_utilization_pct", sa.Float(), nullable=False),
        sa.Column("storage_utilization_pct", sa.Float(), nullable=False),
        sa.Column("network_utilization_pct", sa.Float(), nullable=False),
        sa.Column("allocated_capacity_units", sa.Float(), nullable=False),
        sa.Column("consumed_capacity_units", sa.Float(), nullable=False),
        sa.Column("storage_capacity_gb", sa.Float(), nullable=False),
        sa.Column("storage_used_gb", sa.Float(), nullable=False),
        sa.Column("is_underutilized", sa.Boolean(), nullable=False),
        sa.Column("monthly_cost_usd", sa.Float(), nullable=False),
        sa.Column("availability_model", sa.String(length=32), nullable=False),
        sa.Column("primary_zone", sa.String(length=48), nullable=False),
        sa.Column("secondary_zone", sa.String(length=48), nullable=True),
        sa.Column("replica_count", sa.Integer(), nullable=False),
        sa.Column("load_balanced", sa.Boolean(), nullable=False),
        sa.Column("multi_zone", sa.Boolean(), nullable=False),
        sa.Column("multi_region", sa.Boolean(), nullable=False),
        sa.Column("measured_availability_pct", sa.Float(), nullable=False),
        sa.Column("is_single_point_of_failure", sa.Boolean(), nullable=False),
        sa.Column("spof_reason", sa.String(length=255), nullable=True),
        sa.Column("backup_location", sa.String(length=80), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["resource_id"], ["cloud_resources.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scenario_id"], ["scenarios.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "scenario_id",
            "resource_id",
            name="uq_res_profile_scenario_resource",
        ),
    )
    op.create_index(
        "ix_res_profile_scenario_dept",
        "resource_resilience_profiles",
        ["scenario_id", "department"],
        unique=False,
    )

    op.create_table(
        "backup_jobs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("scenario_id", sa.Integer(), nullable=False),
        sa.Column("resource_id", sa.Integer(), nullable=False),
        sa.Column("backup_uid", sa.String(length=64), nullable=False),
        sa.Column("backup_type", sa.String(length=24), nullable=False),
        sa.Column("chain_root_uid", sa.String(length=64), nullable=True),
        sa.Column("parent_backup_uid", sa.String(length=64), nullable=True),
        sa.Column("frequency", sa.String(length=24), nullable=False),
        sa.Column("last_backup_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("next_scheduled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("size_gb", sa.Float(), nullable=False),
        sa.Column("storage_location", sa.String(length=80), nullable=False),
        sa.Column("storage_media_type", sa.String(length=36), nullable=False),
        sa.Column("is_offsite", sa.Boolean(), nullable=False),
        sa.Column("copy_count", sa.Integer(), nullable=False),
        sa.Column("retention_days", sa.Integer(), nullable=False),
        sa.Column("encrypted", sa.Boolean(), nullable=False),
        sa.Column("immutable", sa.Boolean(), nullable=False),
        sa.Column("job_status", sa.String(length=24), nullable=False),
        sa.Column("integrity_status", sa.String(length=24), nullable=False),
        sa.Column("restoration_test_status", sa.String(length=24), nullable=False),
        sa.Column("last_restoration_test_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("estimated_restore_minutes", sa.Float(), nullable=False),
        sa.Column("rpo_gap_minutes", sa.Float(), nullable=False),
        sa.ForeignKeyConstraint(["resource_id"], ["cloud_resources.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scenario_id"], ["scenarios.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("scenario_id", "backup_uid", name="uq_backup_scenario_uid"),
    )
    op.create_index(
        "ix_backup_jobs_scenario_resource",
        "backup_jobs",
        ["scenario_id", "resource_id"],
        unique=False,
    )

    op.create_table(
        "business_services",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("scenario_id", sa.Integer(), nullable=False),
        sa.Column("service_uid", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("department", sa.String(length=64), nullable=False),
        sa.Column("business_criticality", sa.String(length=24), nullable=False),
        sa.Column("recovery_priority", sa.Integer(), nullable=False),
        sa.Column("target_rto_minutes", sa.Float(), nullable=False),
        sa.Column("target_rpo_minutes", sa.Float(), nullable=False),
        sa.Column("mtpd_minutes", sa.Float(), nullable=False),
        sa.Column("simulated_recovery_minutes", sa.Float(), nullable=True),
        sa.Column("simulated_data_loss_minutes", sa.Float(), nullable=True),
        sa.Column("mttr_minutes", sa.Float(), nullable=False),
        sa.Column("mtbf_hours", sa.Float(), nullable=False),
        sa.Column("latest_recoverable_backup_uid", sa.String(length=64), nullable=True),
        sa.Column("linked_resource_uids_json", sa.JSON(), nullable=False),
        sa.Column("dependency_service_uids_json", sa.JSON(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["scenario_id"], ["scenarios.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("scenario_id", "service_uid", name="uq_service_scenario_uid"),
    )
    op.create_index(
        "ix_business_services_scenario",
        "business_services",
        ["scenario_id"],
        unique=False,
    )

    op.create_table(
        "resilience_outage_events",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("scenario_id", sa.Integer(), nullable=False),
        sa.Column("event_uid", sa.String(length=64), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("provider", sa.String(length=16), nullable=False),
        sa.Column("region", sa.String(length=48), nullable=False),
        sa.Column("service_name", sa.String(length=120), nullable=False),
        sa.Column("cause_category", sa.String(length=48), nullable=False),
        sa.Column("duration_minutes", sa.Float(), nullable=False),
        sa.Column("recovered_via_failover", sa.Boolean(), nullable=False),
        sa.Column("availability_impact_pct", sa.Float(), nullable=False),
        sa.Column("summary", sa.String(length=255), nullable=False),
        sa.ForeignKeyConstraint(["scenario_id"], ["scenarios.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("scenario_id", "event_uid", name="uq_outage_scenario_uid"),
    )
    op.create_index(
        "ix_outage_events_scenario_date",
        "resilience_outage_events",
        ["scenario_id", "occurred_at"],
        unique=False,
    )

    op.create_table(
        "resilience_model_configs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=96), nullable=False),
        sa.Column("w_backup_coverage", sa.Float(), nullable=False),
        sa.Column("w_rto_compliance", sa.Float(), nullable=False),
        sa.Column("w_rpo_compliance", sa.Float(), nullable=False),
        sa.Column("w_redundancy", sa.Float(), nullable=False),
        sa.Column("w_restoration_testing", sa.Float(), nullable=False),
        sa.Column("w_dependency_resilience", sa.Float(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("updated_by", sa.String(length=64), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )


def downgrade() -> None:
    """Drop Cloud Resilience & Disaster Recovery Phase 1 tables."""
    op.drop_table("resilience_model_configs")
    op.drop_index("ix_outage_events_scenario_date", table_name="resilience_outage_events")
    op.drop_table("resilience_outage_events")
    op.drop_index("ix_business_services_scenario", table_name="business_services")
    op.drop_table("business_services")
    op.drop_index("ix_backup_jobs_scenario_resource", table_name="backup_jobs")
    op.drop_table("backup_jobs")
    op.drop_index("ix_res_profile_scenario_dept", table_name="resource_resilience_profiles")
    op.drop_table("resource_resilience_profiles")
