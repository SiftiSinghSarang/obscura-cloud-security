from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import AuthPrincipal, get_current_principal
from app.db.bootstrap import record_audit_event
from app.db.models import (
    BackupJob,
    BusinessService,
    CloudResource,
    ResilienceModelConfig,
    ResilienceOutageEvent,
    ResourceRelationship,
    ResourceResilienceProfile,
    Scenario,
)
from app.db.session import get_db
from app.engines.bia_continuity_engine import (
    build_business_continuity_plan,
    build_business_impact_analysis,
    build_executive_resilience_dashboard,
    calculate_financial_downtime_loss,
    calculate_quantitative_risk,
    optimize_dr_strategy,
)
from app.engines.dr_simulator_engine import (
    compare_recovery_strategies,
    get_dr_catalog,
    run_virtual_dr_exercise,
    simulate_disaster_recovery,
)
from app.engines.pipeline import resolve_scenario
from app.engines.resilience_engine import (
    REDUNDANT_MODELS,
    STATEFUL_BACKUP_TYPES,
    ResilienceWeights,
    calculate_composite_availability,
    calculate_resilience_readiness_score,
    calculate_standard_sla_table,
    evaluate_321_and_backup_controls,
    evaluate_backup_chains,
    evaluate_business_services_recovery,
    simulate_backup_action,
    simulate_resource_action,
)
from app.engines.risk_engine import calculate_posture_score

router = APIRouter(prefix="/resilience", tags=["Cloud Resilience & Recovery"])

PROVIDER_LABELS = {
    "aws": "Amazon Web Services",
    "azure": "Microsoft Azure",
    "gcp": "Google Cloud Platform",
}


class ResilienceWeightsRequest(BaseModel):
    w_backup_coverage: float = Field(ge=0.0, le=1.0)
    w_rto_compliance: float = Field(ge=0.0, le=1.0)
    w_rpo_compliance: float = Field(ge=0.0, le=1.0)
    w_redundancy: float = Field(ge=0.0, le=1.0)
    w_restoration_testing: float = Field(ge=0.0, le=1.0)
    w_dependency_resilience: float = Field(ge=0.0, le=1.0)
    scenario: str | None = None


class AvailabilityCalculatorRequest(BaseModel):
    component_availabilities_pct: list[float] = Field(min_length=1, max_length=12)
    topology: str = Field(default="parallel", pattern="^(series|parallel)$")
    shared_failure_beta: float = Field(default=0.05, ge=0.0, le=0.5)


class ResourceSimulationRequest(BaseModel):
    scenario: str | None = None
    action: str = Field(
        pattern="^(scale_up|scale_down|add_redundancy|reallocate_capacity|archive_unused|increase_storage)$"
    )
    target_resource_uid: str | None = Field(default=None, max_length=64)
    scale_factor: float = Field(default=1.25, ge=1.05, le=3.0)


class BackupSimulationRequest(BaseModel):
    scenario: str | None = None
    action: str = Field(
        pattern="^(create_backup|schedule_backup|change_retention|test_integrity|restore_resource|recover_failed_backup)$"
    )
    backup_uid: str | None = Field(default=None, max_length=64)
    resource_uid: str | None = Field(default=None, max_length=64)
    backup_type: str = Field(
        default="immutable",
        pattern="^(full|incremental|differential|snapshot|immutable)$",
    )
    retention_days: int = Field(default=90, ge=7, le=3650)
    frequency: str = Field(default="hourly", pattern="^(hourly|every_6h|daily|weekly)$")


class RecoveryPlanUpdateRequest(BaseModel):
    scenario: str | None = None
    target_rto_minutes: float = Field(gt=0.0, le=43200.0)
    target_rpo_minutes: float = Field(ge=0.0, le=43200.0)
    mtpd_minutes: float = Field(gt=0.0, le=43200.0)


class DrSimulationRequest(BaseModel):
    scenario: str | None = None
    disaster_type: str = Field(
        default="cloud_region_outage",
        pattern=(
            "^(primary_server_failure|cloud_region_outage|availability_zone_failure|"
            "database_corruption|storage_failure|network_connectivity_failure|"
            "power_outage|backup_restoration_failure|ransomware_disruption)$"
        ),
    )
    recovery_strategy: str = Field(
        default="warm_standby",
        pattern=(
            "^(backup_and_restore|pilot_light|warm_standby|hot_standby|"
            "active_passive|active_active)$"
        ),
    )
    failover_mode: str = Field(default="automatic", pattern="^(automatic|manual)$")


class DrCompareRequest(BaseModel):
    scenario: str | None = None
    disaster_type: str = Field(
        default="cloud_region_outage",
        pattern=(
            "^(primary_server_failure|cloud_region_outage|availability_zone_failure|"
            "database_corruption|storage_failure|network_connectivity_failure|"
            "power_outage|backup_restoration_failure|ransomware_disruption)$"
        ),
    )
    failover_mode: str = Field(default="automatic", pattern="^(automatic|manual)$")


class DrExerciseRequest(BaseModel):
    scenario: str | None = None
    exercise_type: str = Field(
        default="tabletop",
        pattern="^(tabletop|walkthrough|parallel|full_interruption)$",
    )
    disaster_type: str = Field(
        default="ransomware_disruption",
        pattern=(
            "^(primary_server_failure|cloud_region_outage|availability_zone_failure|"
            "database_corruption|storage_failure|network_connectivity_failure|"
            "power_outage|backup_restoration_failure|ransomware_disruption)$"
        ),
    )
    recovery_strategy: str = Field(
        default="warm_standby",
        pattern=(
            "^(backup_and_restore|pilot_light|warm_standby|hot_standby|"
            "active_passive|active_active)$"
        ),
    )


class FinancialLossRequest(BaseModel):
    scenario: str | None = None
    avg_hourly_revenue_cad: float = Field(default=48000.0, ge=0.0, le=50_000_000.0)
    revenue_affected_pct: float = Field(default=75.0, ge=0.0, le=100.0)
    affected_employees: int = Field(default=120, ge=0, le=500_000)
    avg_hourly_employee_cost_cad: float = Field(default=68.0, ge=0.0, le=2000.0)
    productivity_loss_pct: float = Field(default=60.0, ge=0.0, le=100.0)
    downtime_hours: float = Field(default=4.0, gt=0.0, le=720.0)
    recovery_expenses_cad: float = Field(default=18500.0, ge=0.0, le=50_000_000.0)
    contractual_penalties_cad: float = Field(default=12000.0, ge=0.0, le=50_000_000.0)
    lost_data_recovery_cad: float = Field(default=9500.0, ge=0.0, le=50_000_000.0)
    revenue_staff_overlap_pct: float = Field(default=25.0, ge=0.0, le=100.0)
    disaster_type: str = Field(
        default="cloud_region_outage",
        pattern=(
            "^(primary_server_failure|cloud_region_outage|availability_zone_failure|"
            "database_corruption|storage_failure|network_connectivity_failure|"
            "power_outage|backup_restoration_failure|ransomware_disruption)$"
        ),
    )


class QuantitativeRiskRequest(BaseModel):
    asset_value_cad: float = Field(default=1_250_000.0, ge=0.0, le=1_000_000_000.0)
    exposure_factor: float = Field(default=0.35, ge=0.0, le=1.0)
    aro_before: float = Field(default=0.45, ge=0.0, le=100.0)
    exposure_factor_after: float | None = Field(default=0.18, ge=0.0, le=1.0)
    aro_after: float | None = Field(default=0.20, ge=0.0, le=100.0)
    annual_control_cost_cad: float = Field(default=65000.0, ge=0.0, le=100_000_000.0)


class DrOptimizerRequest(BaseModel):
    scenario: str | None = None
    monthly_budget_cad: float = Field(default=110000.0, ge=0.0, le=50_000_000.0)
    max_downtime_minutes: float = Field(default=60.0, gt=0.0, le=43200.0)
    max_data_loss_minutes: float = Field(default=20.0, ge=0.0, le=43200.0)
    business_criticality: str = Field(
        default="critical",
        pattern="^(critical|high|medium|low)$",
    )
    min_availability_pct: float = Field(default=99.9, ge=95.0, le=99.999)
    disaster_type: str = Field(
        default="cloud_region_outage",
        pattern=(
            "^(primary_server_failure|cloud_region_outage|availability_zone_failure|"
            "database_corruption|storage_failure|network_connectivity_failure|"
            "power_outage|backup_restoration_failure|ransomware_disruption)$"
        ),
    )


def _load_resilience_weights(db: Session) -> ResilienceWeights:
    cfg = db.scalar(select(ResilienceModelConfig).where(ResilienceModelConfig.is_active.is_(True)))
    if cfg is None:
        return ResilienceWeights()
    return ResilienceWeights(
        w_backup_coverage=cfg.w_backup_coverage,
        w_rto_compliance=cfg.w_rto_compliance,
        w_rpo_compliance=cfg.w_rpo_compliance,
        w_redundancy=cfg.w_redundancy,
        w_restoration_testing=cfg.w_restoration_testing,
        w_dependency_resilience=cfg.w_dependency_resilience,
    )


def _load_scenario_resilience_bundle(
    db: Session,
    scenario: Scenario,
) -> dict[str, Any]:
    resources = list(
        db.scalars(
            select(CloudResource)
            .where(CloudResource.scenario_id == scenario.id)
            .order_by(CloudResource.resource_uid.asc())
        ).all()
    )
    res_by_id = {r.id: r for r in resources}
    res_by_uid = {r.resource_uid: r for r in resources}

    profiles_orm = list(
        db.scalars(
            select(ResourceResilienceProfile).where(
                ResourceResilienceProfile.scenario_id == scenario.id
            )
        ).all()
    )
    profiles: list[dict[str, Any]] = []
    for p in profiles_orm:
        res = res_by_id.get(p.resource_id)
        if res is None:
            continue
        profiles.append(
            {
                "id": p.id,
                "resource_id": res.id,
                "resource_uid": res.resource_uid,
                "name": res.name,
                "provider": res.provider,
                "resource_type": res.resource_type,
                "region": res.region,
                "environment": res.environment,
                "owner": res.owner or "Unassigned",
                "business_criticality": res.business_criticality,
                "data_sensitivity": res.data_sensitivity,
                "backup_enabled": res.backup_enabled,
                "lifecycle_state": p.lifecycle_state,
                "provisioning_status": p.provisioning_status,
                "department": p.department,
                "tier_size": p.tier_size,
                "cpu_utilization_pct": p.cpu_utilization_pct,
                "memory_utilization_pct": p.memory_utilization_pct,
                "storage_utilization_pct": p.storage_utilization_pct,
                "network_utilization_pct": p.network_utilization_pct,
                "allocated_capacity_units": p.allocated_capacity_units,
                "consumed_capacity_units": p.consumed_capacity_units,
                "storage_capacity_gb": p.storage_capacity_gb,
                "storage_used_gb": p.storage_used_gb,
                "is_underutilized": p.is_underutilized,
                "monthly_cost_usd": p.monthly_cost_usd,
                "availability_model": p.availability_model,
                "primary_zone": p.primary_zone,
                "secondary_zone": p.secondary_zone,
                "replica_count": p.replica_count,
                "load_balanced": p.load_balanced,
                "multi_zone": p.multi_zone,
                "multi_region": p.multi_region,
                "measured_availability_pct": p.measured_availability_pct,
                "is_single_point_of_failure": p.is_single_point_of_failure,
                "spof_reason": p.spof_reason,
                "backup_location": p.backup_location,
            }
        )

    backups_orm = list(
        db.scalars(
            select(BackupJob)
            .where(BackupJob.scenario_id == scenario.id)
            .order_by(BackupJob.backup_uid.asc())
        ).all()
    )
    backups_raw: list[dict[str, Any]] = []
    for b in backups_orm:
        res = res_by_id.get(b.resource_id)
        if res is None:
            continue
        backups_raw.append(
            {
                "id": b.id,
                "resource_id": res.id,
                "resource_uid": res.resource_uid,
                "resource_name": res.name,
                "provider": res.provider,
                "environment": res.environment,
                "business_criticality": res.business_criticality,
                "backup_uid": b.backup_uid,
                "backup_type": b.backup_type,
                "chain_root_uid": b.chain_root_uid,
                "parent_backup_uid": b.parent_backup_uid,
                "frequency": b.frequency,
                "last_backup_at": b.last_backup_at,
                "next_scheduled_at": b.next_scheduled_at,
                "size_gb": b.size_gb,
                "storage_location": b.storage_location,
                "storage_media_type": b.storage_media_type,
                "is_offsite": b.is_offsite,
                "copy_count": b.copy_count,
                "retention_days": b.retention_days,
                "encrypted": b.encrypted,
                "immutable": b.immutable,
                "job_status": b.job_status,
                "integrity_status": b.integrity_status,
                "restoration_test_status": b.restoration_test_status,
                "last_restoration_test_at": b.last_restoration_test_at,
                "estimated_restore_minutes": b.estimated_restore_minutes,
                "rpo_gap_minutes": b.rpo_gap_minutes,
            }
        )

    evaluated_backups = evaluate_backup_chains(backups_raw)
    eligible_uids = {r.resource_uid for r in resources if r.resource_type in STATEFUL_BACKUP_TYPES}
    backup_summary = evaluate_321_and_backup_controls(
        evaluated_backups,
        eligible_resource_uids=eligible_uids,
    )

    services_orm = list(
        db.scalars(
            select(BusinessService)
            .where(BusinessService.scenario_id == scenario.id)
            .order_by(BusinessService.recovery_priority.asc(), BusinessService.service_uid.asc())
        ).all()
    )
    services_raw = [
        {
            "id": s.id,
            "service_uid": s.service_uid,
            "name": s.name,
            "description": s.description,
            "department": s.department,
            "business_criticality": s.business_criticality,
            "recovery_priority": s.recovery_priority,
            "target_rto_minutes": s.target_rto_minutes,
            "target_rpo_minutes": s.target_rpo_minutes,
            "mtpd_minutes": s.mtpd_minutes,
            "simulated_recovery_minutes": s.simulated_recovery_minutes,
            "simulated_data_loss_minutes": s.simulated_data_loss_minutes,
            "mttr_minutes": s.mttr_minutes,
            "mtbf_hours": s.mtbf_hours,
            "latest_recoverable_backup_uid": s.latest_recoverable_backup_uid,
            "linked_resource_uids_json": list(s.linked_resource_uids_json or []),
            "dependency_service_uids_json": list(s.dependency_service_uids_json or []),
        }
        for s in services_orm
    ]
    recovery_eval = evaluate_business_services_recovery(services_raw)

    outages_orm = list(
        db.scalars(
            select(ResilienceOutageEvent)
            .where(ResilienceOutageEvent.scenario_id == scenario.id)
            .order_by(ResilienceOutageEvent.occurred_at.asc())
        ).all()
    )

    weights = _load_resilience_weights(db)
    readiness = calculate_resilience_readiness_score(
        backup_summary=backup_summary,
        recovery_summary=recovery_eval["summary"],
        profiles=profiles,
        weights=weights,
    )

    return {
        "resources": resources,
        "res_by_id": res_by_id,
        "res_by_uid": res_by_uid,
        "profiles": profiles,
        "backups_raw": backups_raw,
        "evaluated_backups": evaluated_backups,
        "eligible_uids": eligible_uids,
        "backup_summary": backup_summary,
        "recovery_eval": recovery_eval,
        "outages": outages_orm,
        "weights": weights,
        "readiness": readiness,
    }


@router.get(
    "/overview", summary="Cloud Resilience Overview dashboard telemetry and readiness score"
)
def get_resilience_overview(
    scenario: str | None = Query(default=None),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    bundle = _load_scenario_resilience_bundle(db, sc)
    profiles = bundle["profiles"]
    backup_summary = bundle["backup_summary"]
    recovery_eval = bundle["recovery_eval"]
    recovery_summary = recovery_eval["summary"]
    readiness = bundle["readiness"]
    outages = bundle["outages"]

    total_profiles = max(1, len(profiles))
    measured_availability_pct = round(
        sum(float(p["measured_availability_pct"]) for p in profiles) / total_profiles,
        3,
    )
    redundant_count = sum(
        1
        for p in profiles
        if p["availability_model"] in REDUNDANT_MODELS or int(p["replica_count"]) >= 2
    )
    redundancy_coverage_pct = round((redundant_count / total_profiles) * 100.0, 1)
    spof_count = sum(1 for p in profiles if p["is_single_point_of_failure"])

    # Critical resources covered by a service recovery plan
    covered_by_plan: set[str] = set()
    for svc in recovery_eval["services"]:
        for uid in svc["linked_resource_uids_json"]:
            covered_by_plan.add(uid)
    critical_without_plan = sum(
        1
        for p in profiles
        if p["business_criticality"] == "critical" and p["resource_uid"] not in covered_by_plan
    )

    recovery_readiness_pct = round(
        (
            float(recovery_summary["rto_compliance_pct"])
            + float(recovery_summary["rpo_compliance_pct"])
            + float(backup_summary["separate_controls"]["restoration_testing_coverage_pct"])
        )
        / 3.0,
        1,
    )

    # 90-day synthetic availability trend (weekly buckets from availability + outages)
    anchor = datetime(2026, 12, 28, 12, 0, 0, tzinfo=UTC)
    availability_trend: list[dict[str, Any]] = []
    for week_idx in range(12, -1, -1):
        bucket_end = anchor - timedelta(days=week_idx * 7)
        bucket_start = bucket_end - timedelta(days=7)
        bucket_outages = [
            o
            for o in outages
            if bucket_start
            <= (
                o.occurred_at.replace(tzinfo=UTC) if o.occurred_at.tzinfo is None else o.occurred_at
            )
            <= bucket_end
        ]
        downtime_mins = sum(float(o.duration_minutes) for o in bucket_outages)
        week_avail = round(
            max(
                97.5,
                min(99.999, measured_availability_pct - (downtime_mins / 10080.0) * 100.0 * 0.35),
            ),
            3,
        )
        availability_trend.append(
            {
                "date": bucket_end.strftime("%b %d"),
                "availability_pct": week_avail,
                "outage_count": len(bucket_outages),
                "downtime_minutes": round(downtime_mins, 1),
            }
        )

    # Redundancy distribution
    model_counts: dict[str, int] = {}
    for p in profiles:
        m = str(p["availability_model"])
        model_counts[m] = model_counts.get(m, 0) + 1
    redundancy_distribution = [
        {"model": k, "label": k.replace("_", " ").title(), "count": v}
        for k, v in sorted(model_counts.items(), key=lambda kv: -kv[1])
    ]

    # Cloud provider resilience comparison
    provider_comparison: list[dict[str, Any]] = []
    for prov in ("aws", "azure", "gcp"):
        p_profiles = [p for p in profiles if p["provider"] == prov]
        if not p_profiles:
            continue
        p_backups = [b for b in bundle["evaluated_backups"] if b["provider"] == prov]
        p_avail = round(
            sum(float(p["measured_availability_pct"]) for p in p_profiles) / len(p_profiles),
            3,
        )
        p_red = round(
            (
                sum(
                    1
                    for p in p_profiles
                    if p["availability_model"] in REDUNDANT_MODELS or int(p["replica_count"]) >= 2
                )
                / len(p_profiles)
            )
            * 100.0,
            1,
        )
        p_bkp_ok = round(
            (sum(1 for b in p_backups if b["job_status"] == "succeeded") / max(1, len(p_backups)))
            * 100.0,
            1,
        )
        p_spofs = sum(1 for p in p_profiles if p["is_single_point_of_failure"])
        provider_comparison.append(
            {
                "provider": prov,
                "label": PROVIDER_LABELS[prov],
                "resource_count": len(p_profiles),
                "availability_pct": p_avail,
                "redundancy_pct": p_red,
                "backup_success_pct": p_bkp_ok,
                "spof_count": p_spofs,
            }
        )

    # Recovery readiness heatmap (provider x criticality -> readiness %)
    heatmap: list[dict[str, Any]] = []
    for prov in ("aws", "azure", "gcp"):
        for crit in ("critical", "high", "medium", "low"):
            cell_profiles = [
                p for p in profiles if p["provider"] == prov and p["business_criticality"] == crit
            ]
            if not cell_profiles:
                continue
            red_ratio = sum(
                1 for p in cell_profiles if p["availability_model"] in REDUNDANT_MODELS
            ) / len(cell_profiles)
            bkp_ratio = sum(1 for p in cell_profiles if p["backup_enabled"] is True) / len(
                cell_profiles
            )
            spof_free_ratio = sum(
                1 for p in cell_profiles if not p["is_single_point_of_failure"]
            ) / len(cell_profiles)
            cell_score = round(
                (red_ratio * 0.4 + bkp_ratio * 0.35 + spof_free_ratio * 0.25) * 100.0, 1
            )
            heatmap.append(
                {
                    "provider": prov.upper(),
                    "criticality": crit,
                    "resource_count": len(cell_profiles),
                    "readiness_pct": cell_score,
                    "spof_count": sum(1 for p in cell_profiles if p["is_single_point_of_failure"]),
                }
            )

    outage_timeline = [
        {
            "event_uid": o.event_uid,
            "occurred_at": o.occurred_at.isoformat(),
            "provider": o.provider,
            "region": o.region,
            "service_name": o.service_name,
            "cause_category": o.cause_category,
            "duration_minutes": o.duration_minutes,
            "recovered_via_failover": o.recovered_via_failover,
            "availability_impact_pct": o.availability_impact_pct,
            "summary": o.summary,
        }
        for o in outages
    ]

    return {
        "scenario_slug": sc.slug,
        "scenario_name": sc.name,
        "scenario_seed": sc.seed,
        "readiness": readiness,
        "kpis": {
            "resilience_score": readiness["score"],
            "measured_availability_pct": measured_availability_pct,
            "backup_coverage_pct": backup_summary["backup_coverage_pct"],
            "recovery_readiness_pct": recovery_readiness_pct,
            "redundancy_coverage_pct": redundancy_coverage_pct,
            "single_points_of_failure": spof_count,
            "rto_compliance_pct": recovery_summary["rto_compliance_pct"],
            "rpo_compliance_pct": recovery_summary["rpo_compliance_pct"],
            "failed_backup_jobs": backup_summary["failed_jobs"],
            "critical_resources_without_recovery_plan": critical_without_plan,
            "backup_success_rate_pct": backup_summary["backup_success_rate_pct"],
            "verified_restorable_jobs": backup_summary["verified_restorable_jobs"],
        },
        "availability_trend": availability_trend,
        "backup_health": {
            "succeeded": backup_summary["succeeded_jobs"],
            "failed": backup_summary["failed_jobs"],
            "broken_chains": backup_summary["broken_chains"],
            "verified_restorable": backup_summary["verified_restorable_jobs"],
            "untested_succeeded": backup_summary["untested_succeeded_jobs"],
            "success_rate_pct": backup_summary["backup_success_rate_pct"],
        },
        "redundancy_distribution": redundancy_distribution,
        "recovery_readiness_heatmap": heatmap,
        "provider_comparison": provider_comparison,
        "outage_timeline": outage_timeline,
        "sla_reference_table": calculate_standard_sla_table(),
        "simulated_disclaimer": (
            "All cloud resilience, backup, availability, and outage figures are deterministically "
            "synthesized by OBSCURA and do not reflect live cloud accounts."
        ),
    }


@router.put(
    "/score-weights", summary="Update configurable 6-factor experimental resilience weights"
)
def update_resilience_weights(
    payload: ResilienceWeightsRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    weights = ResilienceWeights(
        w_backup_coverage=payload.w_backup_coverage,
        w_rto_compliance=payload.w_rto_compliance,
        w_rpo_compliance=payload.w_rpo_compliance,
        w_redundancy=payload.w_redundancy,
        w_restoration_testing=payload.w_restoration_testing,
        w_dependency_resilience=payload.w_dependency_resilience,
    )
    try:
        weights.validate()
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc

    sc = resolve_scenario(db, payload.scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    settings = get_settings()
    simulated_only = bool(settings.public_demo_mode or principal.is_demo_readonly)
    if not simulated_only:
        cfg = db.scalar(
            select(ResilienceModelConfig).where(ResilienceModelConfig.is_active.is_(True))
        )
        if cfg is None:
            cfg = ResilienceModelConfig(
                name="OBSCURA Experimental Resilience Model", is_active=True
            )
            db.add(cfg)
        cfg.w_backup_coverage = weights.w_backup_coverage
        cfg.w_rto_compliance = weights.w_rto_compliance
        cfg.w_rpo_compliance = weights.w_rpo_compliance
        cfg.w_redundancy = weights.w_redundancy
        cfg.w_restoration_testing = weights.w_restoration_testing
        cfg.w_dependency_resilience = weights.w_dependency_resilience
        cfg.updated_by = principal.username
        record_audit_event(
            db,
            actor_username=principal.username,
            actor_role=principal.role,
            event_type="resilience.weights_updated",
            entity_type="resilience_model_config",
            summary="Updated experimental 6-factor Resilience Readiness Score weights.",
            details={
                "backup": weights.w_backup_coverage,
                "rto": weights.w_rto_compliance,
                "rpo": weights.w_rpo_compliance,
                "redundancy": weights.w_redundancy,
                "restoration_testing": weights.w_restoration_testing,
                "dependency_resilience": weights.w_dependency_resilience,
            },
        )
        db.commit()

    bundle = _load_scenario_resilience_bundle(db, sc)
    recomputed = calculate_resilience_readiness_score(
        backup_summary=bundle["backup_summary"],
        recovery_summary=bundle["recovery_eval"]["summary"],
        profiles=bundle["profiles"],
        weights=weights,
    )
    return {
        "simulated_only": simulated_only,
        "readiness": recomputed,
    }


@router.post(
    "/availability-calculator",
    summary="Calculate series/parallel availability and shared failure-domain downtime",
)
def run_availability_calculator(
    payload: AvailabilityCalculatorRequest,
    _principal: AuthPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    try:
        result = calculate_composite_availability(
            payload.component_availabilities_pct,
            topology=payload.topology,
            shared_failure_beta=payload.shared_failure_beta,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    result["standard_sla_table"] = calculate_standard_sla_table()
    return result


@router.get("/resources", summary="Advanced Cloud Resource Management metrics, charts, and catalog")
def get_resilience_resources(
    scenario: str | None = Query(default=None),
    provider: str = Query(default="all", pattern="^(all|aws|azure|gcp)$"),
    environment: str = Query(default="all", pattern="^(all|prod|test|dev)$"),
    department: str = Query(default="all"),
    lifecycle: str = Query(default="all"),
    underutilized_only: bool = Query(default=False),
    spof_only: bool = Query(default=False),
    search: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=60, ge=10, le=200),
    offset: int = Query(default=0, ge=0),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    bundle = _load_scenario_resilience_bundle(db, sc)
    profiles = bundle["profiles"]

    # Load dependency counts from existing ResourceRelationship table
    rels = list(
        db.scalars(
            select(ResourceRelationship).where(ResourceRelationship.scenario_id == sc.id)
        ).all()
    )
    dep_counts: dict[int, int] = {}
    for r in rels:
        dep_counts[r.source_resource_id] = dep_counts.get(r.source_resource_id, 0) + 1
        dep_counts[r.target_resource_id] = dep_counts.get(r.target_resource_id, 0) + 1

    needle = search.strip().lower() if search and search.strip() else None
    filtered: list[dict[str, Any]] = []
    for p in profiles:
        if provider != "all" and p["provider"] != provider:
            continue
        if environment != "all" and p["environment"] != environment:
            continue
        if department != "all" and p["department"] != department:
            continue
        if lifecycle != "all" and p["lifecycle_state"] != lifecycle:
            continue
        if underutilized_only and not p["is_underutilized"]:
            continue
        if spof_only and not p["is_single_point_of_failure"]:
            continue
        if needle:
            hay = (
                f"{p['name']} {p['resource_uid']} {p['department']} "
                f"{p['owner']} {p['region']} {p['availability_model']}"
            )
            if needle not in hay.lower():
                continue
        item = dict(p)
        item["dependency_count"] = dep_counts.get(int(p["resource_id"]), 0)
        filtered.append(item)

    n_all = max(1, len(profiles))
    total_monthly_cost = round(sum(float(p["monthly_cost_usd"]) for p in profiles), 2)
    idle_cost = round(
        sum(float(p["monthly_cost_usd"]) for p in profiles if p["is_underutilized"]),
        2,
    )
    avg_cpu = round(sum(float(p["cpu_utilization_pct"]) for p in profiles) / n_all, 1)
    avg_mem = round(sum(float(p["memory_utilization_pct"]) for p in profiles) / n_all, 1)
    avg_storage = round(sum(float(p["storage_utilization_pct"]) for p in profiles) / n_all, 1)
    avg_net = round(sum(float(p["network_utilization_pct"]) for p in profiles) / n_all, 1)
    total_alloc = round(sum(float(p["allocated_capacity_units"]) for p in profiles), 1)
    total_consumed = round(sum(float(p["consumed_capacity_units"]) for p in profiles), 1)
    avg_avail = round(sum(float(p["measured_availability_pct"]) for p in profiles) / n_all, 3)

    # 1. Utilization trends (12-point deterministic curve anchored to live means)
    utilization_trends = []
    for i in range(12):
        wave = ((i * 7 + sc.seed) % 9 - 4) * 1.15
        utilization_trends.append(
            {
                "period": f"W-{12 - i}",
                "cpu_pct": round(max(8.0, min(95.0, avg_cpu + wave)), 1),
                "memory_pct": round(max(12.0, min(96.0, avg_mem + wave * 0.85)), 1),
                "storage_pct": round(max(15.0, min(97.0, avg_storage - (11 - i) * 0.45)), 1),
                "network_pct": round(max(5.0, min(90.0, avg_net + wave * 0.7)), 1),
            }
        )

    # 2. Provider distribution & expenditure
    by_provider: list[dict[str, Any]] = []
    for prov in ("aws", "azure", "gcp"):
        plist = [p for p in profiles if p["provider"] == prov]
        if not plist:
            continue
        by_provider.append(
            {
                "provider": prov.upper(),
                "label": PROVIDER_LABELS[prov],
                "count": len(plist),
                "monthly_cost_usd": round(sum(float(p["monthly_cost_usd"]) for p in plist), 2),
                "allocated_units": round(
                    sum(float(p["allocated_capacity_units"]) for p in plist), 1
                ),
                "consumed_units": round(sum(float(p["consumed_capacity_units"]) for p in plist), 1),
                "underutilized_count": sum(1 for p in plist if p["is_underutilized"]),
            }
        )

    # 3. Allocation by business criticality
    by_criticality: list[dict[str, Any]] = []
    for crit in ("critical", "high", "medium", "low"):
        clist = [p for p in profiles if p["business_criticality"] == crit]
        if not clist:
            continue
        by_criticality.append(
            {
                "criticality": crit.title(),
                "count": len(clist),
                "monthly_cost_usd": round(sum(float(p["monthly_cost_usd"]) for p in clist), 2),
                "allocated_units": round(
                    sum(float(p["allocated_capacity_units"]) for p in clist), 1
                ),
                "consumed_units": round(sum(float(p["consumed_capacity_units"]) for p in clist), 1),
            }
        )

    # 4. Allocation & expenditure by department
    dept_map: dict[str, list[dict[str, Any]]] = {}
    for p in profiles:
        dept_map.setdefault(str(p["department"]), []).append(p)
    by_department = [
        {
            "department": dept,
            "count": len(dlist),
            "monthly_cost_usd": round(sum(float(p["monthly_cost_usd"]) for p in dlist), 2),
            "underutilized_count": sum(1 for p in dlist if p["is_underutilized"]),
            "avg_cpu_pct": round(
                sum(float(p["cpu_utilization_pct"]) for p in dlist) / len(dlist), 1
            ),
        }
        for dept, dlist in sorted(
            dept_map.items(), key=lambda kv: -sum(float(x["monthly_cost_usd"]) for x in kv[1])
        )
    ]

    # Sort filtered resources: SPOFs and highest cost first
    filtered.sort(
        key=lambda x: (
            0 if x["is_single_point_of_failure"] else 1,
            -float(x["monthly_cost_usd"]),
            str(x["resource_uid"]),
        )
    )

    return {
        "scenario_slug": sc.slug,
        "scenario_name": sc.name,
        "summary": {
            "total_resources": len(profiles),
            "active_resources": sum(1 for p in profiles if p["lifecycle_state"] == "active"),
            "idle_or_underutilized": sum(1 for p in profiles if p["is_underutilized"]),
            "single_points_of_failure": sum(1 for p in profiles if p["is_single_point_of_failure"]),
            "avg_cpu_pct": avg_cpu,
            "avg_memory_pct": avg_mem,
            "avg_storage_pct": avg_storage,
            "avg_network_pct": avg_net,
            "total_allocated_units": total_alloc,
            "total_consumed_units": total_consumed,
            "capacity_utilization_pct": round((total_consumed / max(1.0, total_alloc)) * 100.0, 1),
            "avg_availability_pct": avg_avail,
            "total_monthly_cost_usd": total_monthly_cost,
            "potential_idle_savings_usd": round(idle_cost * 0.65, 2),
            "resilience_score": bundle["readiness"]["score"],
        },
        "charts": {
            "utilization_trends": utilization_trends,
            "by_provider": by_provider,
            "by_criticality": by_criticality,
            "by_department": by_department,
        },
        "departments": sorted(dept_map.keys()),
        "total_filtered": len(filtered),
        "items": filtered[offset : offset + limit],
    }


@router.post(
    "/resources/simulate",
    summary="Run isolated reversible Cloud Resource Management simulation",
)
def simulate_resilience_resource_action(
    payload: ResourceSimulationRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, payload.scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    bundle = _load_scenario_resilience_bundle(db, sc)
    if payload.target_resource_uid and payload.target_resource_uid not in bundle["res_by_uid"]:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Synthetic resource '{payload.target_resource_uid}' not found in scenario.",
        )

    result = simulate_resource_action(
        profiles=bundle["profiles"],
        backup_summary=bundle["backup_summary"],
        recovery_summary=bundle["recovery_eval"]["summary"],
        weights=bundle["weights"],
        action=payload.action,
        target_resource_uid=payload.target_resource_uid,
        scale_factor=payload.scale_factor,
    )
    if not get_settings().public_demo_mode:
        record_audit_event(
            db,
            actor_username=principal.username,
            actor_role=principal.role,
            event_type="resilience.resource_simulation",
            entity_type="cloud_resource",
            entity_id=payload.target_resource_uid or sc.slug,
            summary=(
                f"Simulated resource action '{payload.action}' on "
                f"{result['affected_resources_count']} synthetic asset(s)."
            ),
            details={"scenario": sc.slug, "action": payload.action, "deltas": result["deltas"]},
        )
        db.commit()
    return result


@router.get(
    "/backups",
    summary="Backup Management catalog, 3-2-1 strategy, chain dependencies, and controls",
)
def get_resilience_backups(
    scenario: str | None = Query(default=None),
    provider: str = Query(default="all", pattern="^(all|aws|azure|gcp)$"),
    backup_type: str = Query(default="all"),
    job_status: str = Query(default="all"),
    broken_only: bool = Query(default=False),
    search: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=80, ge=10, le=250),
    offset: int = Query(default=0, ge=0),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    bundle = _load_scenario_resilience_bundle(db, sc)
    evaluated = bundle["evaluated_backups"]

    needle = search.strip().lower() if search and search.strip() else None
    filtered: list[dict[str, Any]] = []
    for b in evaluated:
        if provider != "all" and b["provider"] != provider:
            continue
        if backup_type != "all" and b["backup_type"] != backup_type:
            continue
        if job_status != "all" and b["job_status"] != job_status:
            continue
        if broken_only and b["chain_valid"]:
            continue
        if needle:
            hay = (
                f"{b['backup_uid']} {b['resource_uid']} {b['resource_name']} "
                f"{b['storage_location']} {b['backup_type']}"
            )
            if needle not in hay.lower():
                continue
        item = dict(b)
        for dt_key in ("last_backup_at", "next_scheduled_at", "last_restoration_test_at"):
            val = item.get(dt_key)
            if isinstance(val, datetime):
                item[dt_key] = val.isoformat()
        filtered.append(item)

    # Backup type distribution
    type_counts: dict[str, int] = {}
    for b in evaluated:
        t = str(b["backup_type"])
        type_counts[t] = type_counts.get(t, 0) + 1
    type_distribution = [
        {"backup_type": k, "label": k.replace("_", " ").title(), "count": v}
        for k, v in sorted(type_counts.items(), key=lambda kv: -kv[1])
    ]

    # Sort broken chains & failed jobs first for visibility
    filtered.sort(
        key=lambda x: (
            0 if not x["chain_valid"] else 1,
            0 if x["job_status"] == "failed" else 1,
            str(x["backup_uid"]),
        )
    )

    return {
        "scenario_slug": sc.slug,
        "scenario_name": sc.name,
        "summary": bundle["backup_summary"],
        "type_distribution": type_distribution,
        "total_filtered": len(filtered),
        "items": filtered[offset : offset + limit],
    }


@router.post(
    "/backups/simulate",
    summary="Run isolated reversible Backup Governance simulation",
)
def simulate_resilience_backup_action(
    payload: BackupSimulationRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, payload.scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    bundle = _load_scenario_resilience_bundle(db, sc)
    result = simulate_backup_action(
        backups=bundle["backups_raw"],
        eligible_resource_uids=bundle["eligible_uids"],
        profiles=bundle["profiles"],
        recovery_summary=bundle["recovery_eval"]["summary"],
        weights=bundle["weights"],
        action=payload.action,
        backup_uid=payload.backup_uid,
        resource_uid=payload.resource_uid,
        backup_type=payload.backup_type,
        retention_days=payload.retention_days,
        frequency=payload.frequency,
    )
    if not get_settings().public_demo_mode:
        record_audit_event(
            db,
            actor_username=principal.username,
            actor_role=principal.role,
            event_type="resilience.backup_simulation",
            entity_type="backup_job",
            entity_id=payload.backup_uid or payload.resource_uid or sc.slug,
            summary=f"Executed isolated backup simulation '{payload.action}'.",
            details={"scenario": sc.slug, "action": payload.action, "deltas": result["deltas"]},
        )
        db.commit()
    return result


@router.get(
    "/recovery-plans",
    summary="Business service RTO, RPO, MTTR, MTBF, MTPD recovery planning & HA models",
)
def get_recovery_plans(
    scenario: str | None = Query(default=None),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    bundle = _load_scenario_resilience_bundle(db, sc)
    profiles = bundle["profiles"]

    ha_models_summary: dict[str, dict[str, Any]] = {}
    for p in profiles:
        m = str(p["availability_model"])
        entry = ha_models_summary.setdefault(
            m,
            {
                "model": m,
                "label": m.replace("_", " ").title(),
                "count": 0,
                "avg_availability_pct": 0.0,
                "spof_count": 0,
                "is_redundant": m in REDUNDANT_MODELS,
            },
        )
        entry["count"] += 1
        entry["avg_availability_pct"] += float(p["measured_availability_pct"])
        if p["is_single_point_of_failure"]:
            entry["spof_count"] += 1

    ha_models = []
    for entry in ha_models_summary.values():
        entry["avg_availability_pct"] = round(
            entry["avg_availability_pct"] / max(1, entry["count"]),
            3,
        )
        ha_models.append(entry)
    ha_models.sort(key=lambda x: -x["avg_availability_pct"])

    return {
        "scenario_slug": sc.slug,
        "scenario_name": sc.name,
        "summary": bundle["recovery_eval"]["summary"],
        "services": bundle["recovery_eval"]["services"],
        "ha_models": ha_models,
        "sla_reference_table": calculate_standard_sla_table(),
        "resilience_score": bundle["readiness"]["score"],
    }


@router.patch(
    "/recovery-plans/{service_uid}",
    summary="Configure target RTO, RPO, and MTPD for a fictional business service",
)
def update_recovery_plan(
    service_uid: str,
    payload: RecoveryPlanUpdateRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if payload.target_rto_minutes > payload.mtpd_minutes:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Target RTO ({payload.target_rto_minutes:g} min) cannot exceed Maximum Tolerable "
                f"Period of Disruption / MTPD ({payload.mtpd_minutes:g} min)."
            ),
        )

    sc = resolve_scenario(db, payload.scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    svc = db.scalar(
        select(BusinessService).where(
            BusinessService.scenario_id == sc.id,
            BusinessService.service_uid == service_uid,
        )
    )
    if svc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Fictional business service '{service_uid}' not found.",
        )

    settings = get_settings()
    simulated_only = bool(settings.public_demo_mode or principal.is_demo_readonly)

    # Apply temporarily for recomputation; rollback in public/readonly demo mode
    svc.target_rto_minutes = payload.target_rto_minutes
    svc.target_rpo_minutes = payload.target_rpo_minutes
    svc.mtpd_minutes = payload.mtpd_minutes
    db.flush()

    bundle = _load_scenario_resilience_bundle(db, sc)
    updated_service = next(
        (s for s in bundle["recovery_eval"]["services"] if s["service_uid"] == service_uid),
        None,
    )

    if simulated_only:
        db.rollback()
    else:
        record_audit_event(
            db,
            actor_username=principal.username,
            actor_role=principal.role,
            event_type="resilience.recovery_plan_updated",
            entity_type="business_service",
            entity_id=service_uid,
            summary=(
                f"Updated recovery targets for {svc.name}: RTO={payload.target_rto_minutes:g}m, "
                f"RPO={payload.target_rpo_minutes:g}m, MTPD={payload.mtpd_minutes:g}m."
            ),
            details={"scenario": sc.slug},
        )
        db.commit()

    return {
        "simulated_only": simulated_only,
        "service": updated_service,
        "summary": bundle["recovery_eval"]["summary"],
        "resilience_score": bundle["readiness"]["score"],
    }


@router.get(
    "/dr/catalog",
    summary="List predefined fictional disaster scenarios, strategies, and exercises",
)
def get_disaster_recovery_catalog(
    scenario: str | None = Query(default=None),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )
    bundle = _load_scenario_resilience_bundle(db, sc)
    return get_dr_catalog(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        profiles=bundle["profiles"],
        backup_summary=bundle["backup_summary"],
        recovery_eval=bundle["recovery_eval"],
    )


@router.post(
    "/dr/simulate",
    summary="Execute an isolated interactive Disaster Recovery & Failover simulation",
)
def run_disaster_recovery_simulation(
    payload: DrSimulationRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, payload.scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )
    bundle = _load_scenario_resilience_bundle(db, sc)
    result = simulate_disaster_recovery(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        profiles=bundle["profiles"],
        backup_summary=bundle["backup_summary"],
        recovery_eval=bundle["recovery_eval"],
        disaster_type=payload.disaster_type,
        recovery_strategy=payload.recovery_strategy,
        failover_mode=payload.failover_mode,
    )
    if not get_settings().public_demo_mode:
        record_audit_event(
            db,
            actor_username=principal.username,
            actor_role=principal.role,
            event_type="resilience.dr_simulation",
            entity_type="disaster_recovery",
            entity_id=payload.disaster_type,
            summary=(
                f"Simulated DR event '{payload.disaster_type}' using "
                f"'{payload.recovery_strategy}' ({payload.failover_mode} failover)."
            ),
            details={
                "scenario": sc.slug,
                "rto_min": result["metrics"]["simulated_recovery_minutes"],
                "rpo_min": result["metrics"]["estimated_data_loss_minutes"],
            },
        )
        db.commit()
    return result


@router.post(
    "/dr/compare",
    summary="Compare all 6 DR recovery strategies under identical synthetic starting conditions",
)
def compare_disaster_recovery_strategies(
    payload: DrCompareRequest,
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, payload.scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )
    bundle = _load_scenario_resilience_bundle(db, sc)
    return compare_recovery_strategies(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        profiles=bundle["profiles"],
        backup_summary=bundle["backup_summary"],
        recovery_eval=bundle["recovery_eval"],
        disaster_type=payload.disaster_type,
        failover_mode=payload.failover_mode,
    )


@router.post(
    "/dr/exercise",
    summary="Run an educational virtual DR exercise (tabletop, walkthrough, parallel, full)",
)
def execute_virtual_dr_exercise(
    payload: DrExerciseRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, payload.scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )
    bundle = _load_scenario_resilience_bundle(db, sc)
    result = run_virtual_dr_exercise(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        profiles=bundle["profiles"],
        backup_summary=bundle["backup_summary"],
        recovery_eval=bundle["recovery_eval"],
        exercise_type=payload.exercise_type,
        disaster_type=payload.disaster_type,
        recovery_strategy=payload.recovery_strategy,
    )
    if not get_settings().public_demo_mode:
        record_audit_event(
            db,
            actor_username=principal.username,
            actor_role=principal.role,
            event_type="resilience.dr_exercise",
            entity_type="dr_exercise",
            entity_id=payload.exercise_type,
            summary=(
                f"Completed virtual DR {payload.exercise_type} exercise for "
                f"'{payload.disaster_type}' (score {result['readiness_score']}/100)."
            ),
            details={"scenario": sc.slug, "strategy": payload.recovery_strategy},
        )
        db.commit()
    return result


@router.get("/bia", summary="Business Impact Analysis, 4-tier classification, and blast radius")
def get_business_impact_analysis(
    scenario: str | None = Query(default=None),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )
    bundle = _load_scenario_resilience_bundle(db, sc)
    return build_business_impact_analysis(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        recovery_eval=bundle["recovery_eval"],
        profiles=bundle["profiles"],
    )


@router.post(
    "/bia/financial-loss",
    summary="Calculate hypothetical CAD downtime financial impact with double-counting guard",
)
def run_financial_loss_calculator(
    payload: FinancialLossRequest,
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, payload.scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )
    bundle = _load_scenario_resilience_bundle(db, sc)
    comp = compare_recovery_strategies(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        profiles=bundle["profiles"],
        backup_summary=bundle["backup_summary"],
        recovery_eval=bundle["recovery_eval"],
        disaster_type=payload.disaster_type,
        failover_mode="automatic",
    )
    return calculate_financial_downtime_loss(
        avg_hourly_revenue_cad=payload.avg_hourly_revenue_cad,
        revenue_affected_pct=payload.revenue_affected_pct,
        affected_employees=payload.affected_employees,
        avg_hourly_employee_cost_cad=payload.avg_hourly_employee_cost_cad,
        productivity_loss_pct=payload.productivity_loss_pct,
        downtime_hours=payload.downtime_hours,
        recovery_expenses_cad=payload.recovery_expenses_cad,
        contractual_penalties_cad=payload.contractual_penalties_cad,
        lost_data_recovery_cad=payload.lost_data_recovery_cad,
        revenue_staff_overlap_pct=payload.revenue_staff_overlap_pct,
        strategy_comparison=comp["comparisons"],
    )


@router.post(
    "/bia/quantitative-risk",
    summary="Calculate educational SLE, ALE, Net Annual Benefit, and ROSI in CAD",
)
def run_quantitative_risk_calculator(
    payload: QuantitativeRiskRequest,
    _principal: AuthPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    return calculate_quantitative_risk(
        asset_value_cad=payload.asset_value_cad,
        exposure_factor=payload.exposure_factor,
        aro_before=payload.aro_before,
        exposure_factor_after=payload.exposure_factor_after,
        aro_after=payload.aro_after,
        annual_control_cost_cad=payload.annual_control_cost_cad,
    )


@router.get("/bcp", summary="Interactive Business Continuity Plan builder data for scenario")
def get_business_continuity_plan(
    scenario: str | None = Query(default=None),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )
    bundle = _load_scenario_resilience_bundle(db, sc)
    bia = build_business_impact_analysis(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        recovery_eval=bundle["recovery_eval"],
        profiles=bundle["profiles"],
    )
    return build_business_continuity_plan(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        bia_data=bia,
        backup_summary=bundle["backup_summary"],
        recovery_eval=bundle["recovery_eval"],
    )


@router.post(
    "/optimizer",
    summary="Optimize DR strategy against CAD budget, RTO, RPO, and availability constraints",
)
def run_dr_strategy_optimizer(
    payload: DrOptimizerRequest,
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, payload.scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )
    bundle = _load_scenario_resilience_bundle(db, sc)
    return optimize_dr_strategy(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        profiles=bundle["profiles"],
        backup_summary=bundle["backup_summary"],
        recovery_eval=bundle["recovery_eval"],
        monthly_budget_cad=payload.monthly_budget_cad,
        max_downtime_minutes=payload.max_downtime_minutes,
        max_data_loss_minutes=payload.max_data_loss_minutes,
        business_criticality=payload.business_criticality,
        min_availability_pct=payload.min_availability_pct,
        disaster_type=payload.disaster_type,
    )


@router.get("/executive", summary="Consolidated Executive Cloud Resilience Dashboard")
def get_executive_resilience_dashboard(
    scenario: str | None = Query(default=None),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )
    bundle = _load_scenario_resilience_bundle(db, sc)
    resources = bundle["resources"]
    posture_score, overall_risk = calculate_posture_score(
        {r.resource_uid: float(r.risk_score) for r in resources},
        {r.resource_uid: str(r.business_criticality) for r in resources},
    )
    bia = build_business_impact_analysis(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        recovery_eval=bundle["recovery_eval"],
        profiles=bundle["profiles"],
    )
    return build_executive_resilience_dashboard(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        security_posture_score=posture_score,
        overall_security_risk=overall_risk,
        profiles=bundle["profiles"],
        backup_summary=bundle["backup_summary"],
        recovery_eval=bundle["recovery_eval"],
        readiness=bundle["readiness"],
        bia_data=bia,
    )
