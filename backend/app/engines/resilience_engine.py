from __future__ import annotations

import copy
import math
import random
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

# Minutes in an average Gregorian year (365.25 days)
MINUTES_PER_YEAR = 365.25 * 24.0 * 60.0  # 525,960.0 minutes

DEPARTMENTS: tuple[str, ...] = (
    "Payments",
    "Platform Engineering",
    "Customer Experience",
    "Data Analytics",
    "Corporate IT",
    "Security & Identity",
)

AVAILABILITY_MODELS: tuple[str, ...] = (
    "active_active",
    "active_passive",
    "hot_standby",
    "warm_standby",
    "cold_standby",
    "multi_zone",
    "multi_region",
    "load_balanced",
    "single_instance",
)

REDUNDANT_MODELS: frozenset[str] = frozenset(
    {
        "active_active",
        "active_passive",
        "hot_standby",
        "multi_zone",
        "multi_region",
        "load_balanced",
    }
)

STATEFUL_BACKUP_TYPES: frozenset[str] = frozenset(
    {
        "managed_database",
        "storage_bucket",
        "virtual_machine",
        "backup_resource",
        "application",
    }
)

TIER_MONTHLY_BASE_COST: dict[str, float] = {
    "small": 85.0,
    "medium": 210.0,
    "large": 480.0,
    "xlarge": 960.0,
}

RESOURCE_COST_MULTIPLIER: dict[str, float] = {
    "managed_database": 1.65,
    "virtual_machine": 1.15,
    "storage_bucket": 0.75,
    "application": 1.05,
    "virtual_network": 0.65,
    "backup_resource": 0.85,
    "logging_service": 0.70,
    "encryption_key": 0.25,
    "identity_account": 0.15,
    "service_identity": 0.18,
}

MODEL_AVAILABILITY_BASE: dict[str, float] = {
    "active_active": 99.995,
    "multi_region": 99.992,
    "hot_standby": 99.98,
    "multi_zone": 99.96,
    "active_passive": 99.94,
    "load_balanced": 99.93,
    "warm_standby": 99.85,
    "cold_standby": 99.65,
    "single_instance": 99.25,
}

OFFSITE_BACKUP_VAULTS: dict[str, str] = {
    "aws": "aws-offsite-ca-west-1-vault",
    "azure": "azure-grs-canadaeast-vault",
    "gcp": "gcp-dualregion-na-ne2-vault",
}

LOCAL_BACKUP_VAULTS: dict[str, str] = {
    "aws": "aws-local-s3-backup-bucket",
    "azure": "azure-lrs-recovery-vault",
    "gcp": "gcp-regional-backup-pool",
}

FICTIONAL_SERVICES: list[dict[str, Any]] = [
    {
        "service_uid": "SVC-PAY-001",
        "name": "Payment Processing",
        "description": (
            "Real-time card authorization, settlement ledger, and fraud webhook pipeline."
        ),
        "department": "Payments",
        "business_criticality": "critical",
        "recovery_priority": 1,
        "target_rto_minutes": 15.0,
        "target_rpo_minutes": 5.0,
        "mtpd_minutes": 60.0,
        "preferred_types": ("managed_database", "application", "encryption_key"),
        "dependencies": ["SVC-IDM-004", "SVC-CDB-002"],
    },
    {
        "service_uid": "SVC-CDB-002",
        "name": "Customer Database",
        "description": "Primary relational customer account store and encrypted PII vault.",
        "department": "Data Analytics",
        "business_criticality": "critical",
        "recovery_priority": 2,
        "target_rto_minutes": 30.0,
        "target_rpo_minutes": 15.0,
        "mtpd_minutes": 120.0,
        "preferred_types": ("managed_database", "backup_resource", "encryption_key"),
        "dependencies": ["SVC-IDM-004"],
    },
    {
        "service_uid": "SVC-ECM-003",
        "name": "E-commerce Application",
        "description": "Public storefront API, catalog search, and checkout orchestration tier.",
        "department": "Customer Experience",
        "business_criticality": "critical",
        "recovery_priority": 3,
        "target_rto_minutes": 30.0,
        "target_rpo_minutes": 15.0,
        "mtpd_minutes": 180.0,
        "preferred_types": ("application", "virtual_machine", "virtual_network"),
        "dependencies": ["SVC-PAY-001", "SVC-CDB-002", "SVC-IDM-004"],
    },
    {
        "service_uid": "SVC-IDM-004",
        "name": "Identity Management",
        "description": "Federated SSO, MFA token verification, and workload IAM control plane.",
        "department": "Security & Identity",
        "business_criticality": "critical",
        "recovery_priority": 1,
        "target_rto_minutes": 15.0,
        "target_rpo_minutes": 5.0,
        "mtpd_minutes": 60.0,
        "preferred_types": ("identity_account", "service_identity", "logging_service"),
        "dependencies": [],
    },
    {
        "service_uid": "SVC-FST-005",
        "name": "File Storage",
        "description": "Enterprise document repositories, invoice archives, and media buckets.",
        "department": "Platform Engineering",
        "business_criticality": "high",
        "recovery_priority": 5,
        "target_rto_minutes": 120.0,
        "target_rpo_minutes": 60.0,
        "mtpd_minutes": 480.0,
        "preferred_types": ("storage_bucket", "backup_resource"),
        "dependencies": ["SVC-IDM-004"],
    },
    {
        "service_uid": "SVC-SUP-006",
        "name": "Customer Support Platform",
        "description": "Omnichannel ticketing portal, SLA routing, and incident knowledge base.",
        "department": "Customer Experience",
        "business_criticality": "high",
        "recovery_priority": 6,
        "target_rto_minutes": 180.0,
        "target_rpo_minutes": 60.0,
        "mtpd_minutes": 720.0,
        "preferred_types": ("application", "virtual_machine", "storage_bucket"),
        "dependencies": ["SVC-CDB-002", "SVC-IDM-004"],
    },
    {
        "service_uid": "SVC-COM-007",
        "name": "Internal Communication",
        "description": "Corporate chat, incident war-room paging, and internal announcement relay.",
        "department": "Corporate IT",
        "business_criticality": "medium",
        "recovery_priority": 7,
        "target_rto_minutes": 240.0,
        "target_rpo_minutes": 120.0,
        "mtpd_minutes": 1440.0,
        "preferred_types": ("application", "virtual_network", "logging_service"),
        "dependencies": ["SVC-IDM-004"],
    },
]

RESILIENCE_MODEL_DISCLAIMER = (
    "Custom experimental OBSCURA resilience readiness model evaluated exclusively on "
    "synthetic cloud data. Not an industry-certified availability, ISO 22301, or SLA audit."
)


@dataclass(frozen=True)
class ResilienceWeights:
    w_backup_coverage: float = 0.20
    w_rto_compliance: float = 0.20
    w_rpo_compliance: float = 0.20
    w_redundancy: float = 0.15
    w_restoration_testing: float = 0.15
    w_dependency_resilience: float = 0.10

    def validate(self) -> None:
        vals = (
            self.w_backup_coverage,
            self.w_rto_compliance,
            self.w_rpo_compliance,
            self.w_redundancy,
            self.w_restoration_testing,
            self.w_dependency_resilience,
        )
        if any(v < 0.0 or v > 1.0 for v in vals):
            raise ValueError("All resilience score weights must be between 0.0 and 1.0.")
        total = sum(vals)
        if abs(total - 1.0) > 1e-3:
            raise ValueError(f"Resilience weights must sum to 1.00 (got {total:.4f}).")


def calculate_downtime_for_availability(availability_pct: float) -> dict[str, Any]:
    """
    Calculate mathematically exact expected downtime for a given availability percentage
    using 365.25 days/year (525,960 minutes/year).
    """
    clamped = max(0.0, min(100.0, float(availability_pct)))
    unavailability = (100.0 - clamped) / 100.0
    annual_minutes = unavailability * MINUTES_PER_YEAR
    annual_hours = annual_minutes / 60.0
    annual_seconds = annual_minutes * 60.0
    monthly_minutes = annual_minutes / 12.0
    daily_seconds = annual_seconds / 365.25

    return {
        "availability_pct": round(clamped, 5),
        "nines_label": f"{clamped:g}%",
        "annual_downtime_hours": round(annual_hours, 4),
        "annual_downtime_minutes": round(annual_minutes, 2),
        "annual_downtime_seconds": round(annual_seconds, 1),
        "monthly_downtime_minutes": round(monthly_minutes, 2),
        "daily_downtime_seconds": round(daily_seconds, 2),
        "human_readable_annual": _format_duration_minutes(annual_minutes),
    }


def _format_duration_minutes(minutes: float) -> str:
    if minutes >= 60.0:
        hrs = int(minutes // 60)
        rem_m = int(round(minutes % 60))
        return f"{hrs}h {rem_m}m / yr"
    if minutes >= 1.0:
        whole_m = int(minutes)
        rem_s = int(round((minutes - whole_m) * 60))
        return f"{whole_m}m {rem_s}s / yr"
    return f"{minutes * 60.0:.1f}s / yr"


def calculate_standard_sla_table() -> list[dict[str, Any]]:
    """Return exact annual/monthly downtime benchmarks for 99%, 99.9%, 99.99%, 99.999%."""
    return [calculate_downtime_for_availability(pct) for pct in (99.0, 99.9, 99.99, 99.999)]


def calculate_composite_availability(
    component_availabilities_pct: list[float],
    *,
    topology: str = "parallel",
    shared_failure_beta: float = 0.05,
) -> dict[str, Any]:
    """
    Calculate composite availability for series or parallel redundant components,
    explicitly contrasting idealized statistical independence against a shared
    failure-domain (common-cause beta-factor) model.
    """
    if not component_availabilities_pct:
        raise ValueError("At least one component availability percentage is required.")
    if topology not in {"series", "parallel"}:
        raise ValueError("Topology must be 'series' or 'parallel'.")
    beta = max(0.0, min(0.5, float(shared_failure_beta)))

    probs = [max(0.0, min(1.0, float(p) / 100.0)) for p in component_availabilities_pct]
    unavail = [1.0 - p for p in probs]

    if topology == "series":
        # Series system requires ALL components operational: A = prod(A_i)
        a_indep = math.prod(probs)
        a_realistic = a_indep
        formula = "A_series = Π A_i (all serial dependencies must be operational)"
    else:
        # Parallel active redundancy under strict independence: A = 1 - prod(1 - A_i)
        q_indep = math.prod(unavail)
        a_indep = 1.0 - q_indep
        # Common-cause beta-factor model accounting for shared control plane / DNS / region faults
        q_ccf = (1.0 - beta) * q_indep + beta * max(unavail)
        a_realistic = max(0.0, 1.0 - q_ccf)
        formula = (
            "A_indep = 1 - Π(1 - A_i); "
            "A_shared_domain = 1 - [(1 - β)·Π(1 - A_i) + β·max(1 - A_i)]"
        )

    return {
        "topology": topology,
        "component_availabilities_pct": [round(float(p), 4) for p in component_availabilities_pct],
        "shared_failure_beta": round(beta, 4),
        "ideal_independent": calculate_downtime_for_availability(a_indep * 100.0),
        "with_shared_failure_domain": calculate_downtime_for_availability(a_realistic * 100.0),
        "formula": formula,
        "assumptions": [
            "Assumes steady-state stationary failure and repair rates (A = MTBF / (MTBF + MTTR)).",
            "Ideal parallel calculation assumes statistically independent component failures.",
            (
                f"Shared failure domain calculation applies common-cause factor β={beta:.2f} "
                "for correlated faults (shared DNS, IAM, power, bad deploys, or single region)."
            ),
            "Year duration uses 365.25 days (525,960 minutes).",
        ],
    }


def _scenario_maturity_bias(scenario_slug: str) -> float:
    return {
        "startup": -0.14,
        "ecommerce": -0.02,
        "financial": 0.14,
        "enterprise": 0.05,
    }.get(scenario_slug, 0.0)


def generate_resilience_data_for_resources(
    *,
    scenario_slug: str,
    seed: int,
    resources: list[dict[str, Any]],
    reference_now: datetime | None = None,
) -> dict[str, Any]:
    """
    Deterministically generate synthetic Cloud Resilience & DR records (Phase 1)
    from existing synthetic CloudResource rows without modifying security data.
    """
    now = reference_now or datetime(2026, 12, 28, 12, 0, 0, tzinfo=UTC)
    rng = random.Random(seed * 31 + len(resources) + 7919)  # noqa: S311 - deterministic synthetic
    bias = _scenario_maturity_bias(scenario_slug)

    profiles: list[dict[str, Any]] = []
    backup_jobs: list[dict[str, Any]] = []
    backup_seq = 0

    for res in sorted(resources, key=lambda r: str(r["resource_uid"])):
        rtype = str(res["resource_type"])
        env = str(res["environment"])
        crit = str(res["business_criticality"])
        provider = str(res["provider"])
        region = str(res["region"])
        res_id = int(res["id"])
        res_uid = str(res["resource_uid"])

        # Lifecycle & provisioning
        life_roll = rng.random()
        if env == "dev" and life_roll < 0.22:
            lifecycle = "idle"
        elif env != "prod" and life_roll < 0.09:
            lifecycle = "deprecated"
        elif life_roll > 0.96:
            lifecycle = "provisioning"
        elif env == "dev" and life_roll > 0.91:
            lifecycle = "archived"
        else:
            lifecycle = "active"

        prov_status = (
            "scaling"
            if lifecycle == "provisioning"
            else ("degraded" if rng.random() < max(0.03, 0.09 - bias * 0.2) else "healthy")
        )

        # Department mapping correlated with resource type
        if rtype == "managed_database":
            dept = rng.choice(["Payments", "Data Analytics", "Customer Experience"])
        elif rtype in {"identity_account", "service_identity", "encryption_key"}:
            dept = "Security & Identity"
        elif rtype == "application":
            dept = rng.choice(["Customer Experience", "Payments", "Platform Engineering"])
        else:
            dept = rng.choice(DEPARTMENTS)

        # Tier & capacity
        if env == "prod" and crit in {"critical", "high"}:
            tier = rng.choices(["medium", "large", "xlarge"], weights=[25, 45, 30])[0]
        elif env == "prod":
            tier = rng.choices(["small", "medium", "large"], weights=[30, 50, 20])[0]
        else:
            tier = rng.choices(["small", "medium", "large"], weights=[60, 32, 8])[0]

        if lifecycle in {"idle", "archived"}:
            cpu = round(rng.uniform(2.0, 14.0), 1)
            mem = round(rng.uniform(6.0, 22.0), 1)
            net = round(rng.uniform(1.0, 10.0), 1)
        elif env == "prod":
            cpu = round(rng.uniform(28.0, 88.0), 1)
            mem = round(rng.uniform(34.0, 91.0), 1)
            net = round(rng.uniform(18.0, 82.0), 1)
        else:
            cpu = round(rng.uniform(8.0, 62.0), 1)
            mem = round(rng.uniform(14.0, 68.0), 1)
            net = round(rng.uniform(5.0, 46.0), 1)

        storage_cap = float(
            {"small": 250, "medium": 750, "large": 2000, "xlarge": 5000}[tier]
            * (2.2 if rtype in {"storage_bucket", "managed_database", "backup_resource"} else 1.0)
        )
        storage_pct = round(
            rng.uniform(12.0, 35.0) if lifecycle == "idle" else rng.uniform(26.0, 92.0),
            1,
        )
        storage_used = round(storage_cap * (storage_pct / 100.0), 1)

        alloc_units = float({"small": 40, "medium": 100, "large": 240, "xlarge": 500}[tier])
        avg_util = (cpu + mem) / 2.0
        consumed_units = round(alloc_units * (avg_util / 100.0), 1)
        is_underutilized = (cpu < 20.0 and mem < 26.0) or lifecycle == "idle"

        # High Availability & Redundancy model
        ha_prob = max(0.18, min(0.92, (0.64 if env == "prod" else 0.28) + bias))
        if rng.random() < ha_prob:
            if crit == "critical" and env == "prod":
                model = rng.choices(
                    [
                        "active_active",
                        "multi_region",
                        "hot_standby",
                        "multi_zone",
                        "active_passive",
                    ],
                    weights=[26, 20, 20, 20, 14],
                )[0]
            else:
                model = rng.choices(
                    [
                        "multi_zone",
                        "active_passive",
                        "load_balanced",
                        "warm_standby",
                        "cold_standby",
                    ],
                    weights=[28, 22, 22, 16, 12],
                )[0]
        else:
            model = rng.choices(
                ["single_instance", "cold_standby", "warm_standby"],
                weights=[64, 22, 14],
            )[0]

        multi_zone = model in {
            "active_active",
            "multi_zone",
            "multi_region",
            "hot_standby",
            "active_passive",
        }
        multi_region = model in {"multi_region", "active_active"}
        load_balanced = model in {"active_active", "load_balanced", "multi_zone", "multi_region"}
        replicas = (
            rng.choice([3, 4])
            if model in {"active_active", "multi_region"}
            else (2 if model in REDUNDANT_MODELS else 1)
        )
        primary_zone = f"{region}-a"
        secondary_zone = (
            f"{region}-b"
            if multi_zone and not multi_region
            else (f"{region}-dr-b" if multi_region else None)
        )

        # Single Point of Failure identification
        is_spof = (
            crit in {"critical", "high"}
            and lifecycle == "active"
            and model not in REDUNDANT_MODELS
            and replicas <= 1
        )
        spof_reason = (
            f"{crit.title()}-criticality {rtype.replace('_', ' ')} runs as "
            f"'{model.replace('_', ' ')}' in single zone {primary_zone} "
            f"with replica_count={replicas} and no automatic failover."
            if is_spof
            else None
        )

        base_avail = MODEL_AVAILABILITY_BASE[model]
        jitter = rng.uniform(-0.12, 0.04) if prov_status == "healthy" else rng.uniform(-0.65, -0.15)
        measured_avail = round(max(96.5, min(99.999, base_avail + jitter)), 3)

        # Simulated monthly cost (reflects tier, resource type, replicas, and multi-region overhead)
        base_cost = TIER_MONTHLY_BASE_COST[tier] * RESOURCE_COST_MULTIPLIER.get(rtype, 1.0)
        replica_factor = 1.0 + max(0, replicas - 1) * 0.55 + (0.25 if multi_region else 0.0)
        monthly_cost = round(base_cost * replica_factor * rng.uniform(0.92, 1.12), 2)

        has_backup_enabled = res.get("backup_enabled") is True
        backup_loc = (
            OFFSITE_BACKUP_VAULTS[provider]
            if (has_backup_enabled and rng.random() < max(0.35, 0.62 + bias))
            else (LOCAL_BACKUP_VAULTS[provider] if has_backup_enabled else None)
        )

        profiles.append(
            {
                "resource_id": res_id,
                "resource_uid": res_uid,
                "lifecycle_state": lifecycle,
                "provisioning_status": prov_status,
                "department": dept,
                "tier_size": tier,
                "cpu_utilization_pct": cpu,
                "memory_utilization_pct": mem,
                "storage_utilization_pct": storage_pct,
                "network_utilization_pct": net,
                "allocated_capacity_units": alloc_units,
                "consumed_capacity_units": consumed_units,
                "storage_capacity_gb": storage_cap,
                "storage_used_gb": storage_used,
                "is_underutilized": is_underutilized,
                "monthly_cost_usd": monthly_cost,
                "availability_model": model,
                "primary_zone": primary_zone,
                "secondary_zone": secondary_zone,
                "replica_count": replicas,
                "load_balanced": load_balanced,
                "multi_zone": multi_zone,
                "multi_region": multi_region,
                "measured_availability_pct": measured_avail,
                "is_single_point_of_failure": is_spof,
                "spof_reason": spof_reason,
                "backup_location": backup_loc,
            }
        )

        # Generate deterministic backup chains for stateful assets with backup enabled
        if rtype in STATEFUL_BACKUP_TYPES and (
            has_backup_enabled or (crit == "critical" and rng.random() < 0.55)
        ):
            is_offsite = backup_loc == OFFSITE_BACKUP_VAULTS[provider]
            copy_cnt = (
                3
                if (is_offsite and rng.random() < max(0.40, 0.65 + bias))
                else (2 if has_backup_enabled else 1)
            )
            ret_days = int(res.get("retention_days") or rng.choice([14, 30, 60, 90]))
            enc = res.get("encryption_at_rest") is not False
            imm = rng.random() < max(0.18, 0.45 + bias)
            freq = "hourly" if crit == "critical" else ("every_6h" if crit == "high" else "daily")
            freq_mins = {"hourly": 60.0, "every_6h": 360.0, "daily": 1440.0}[freq]

            # 1. Base Full Backup (or Immutable Full)
            backup_seq += 1
            root_uid = f"BKP-{scenario_slug[:3].upper()}-{backup_seq:04d}"
            root_failed = rng.random() < max(0.03, 0.08 - bias * 0.25)
            root_integrity = (
                "failed"
                if (root_failed or rng.random() < 0.03)
                else ("unknown" if rng.random() < 0.06 else "verified")
            )
            root_restore_test = (
                "failed"
                if root_failed
                else rng.choices(
                    ["passed", "not_tested", "unknown", "failed"],
                    weights=[max(25, int(52 + bias * 120)), 32, 10, 6],
                )[0]
            )
            root_time = now - timedelta(hours=rng.randint(18, 48))
            backup_jobs.append(
                {
                    "resource_id": res_id,
                    "resource_uid": res_uid,
                    "backup_uid": root_uid,
                    "backup_type": "immutable" if imm else "full",
                    "chain_root_uid": root_uid,
                    "parent_backup_uid": None,
                    "frequency": "weekly",
                    "last_backup_at": root_time,
                    "next_scheduled_at": root_time + timedelta(days=7),
                    "size_gb": round(max(12.0, storage_used * 0.85), 1),
                    "storage_location": backup_loc or LOCAL_BACKUP_VAULTS[provider],
                    "storage_media_type": "immutable_vault" if imm else "object_storage",
                    "is_offsite": is_offsite,
                    "copy_count": copy_cnt,
                    "retention_days": ret_days,
                    "encrypted": enc,
                    "immutable": imm,
                    "job_status": "failed" if root_failed else "succeeded",
                    "integrity_status": root_integrity,
                    "restoration_test_status": root_restore_test,
                    "last_restoration_test_at": (
                        now - timedelta(days=rng.randint(2, 28))
                        if root_restore_test in {"passed", "failed"}
                        else None
                    ),
                    "estimated_restore_minutes": round(rng.uniform(18.0, 95.0), 1),
                    "rpo_gap_minutes": round(freq_mins * rng.uniform(0.4, 1.15), 1),
                }
            )

            # 2. Add chain child(ren): Incremental chain OR Differential + Snapshot
            if crit in {"critical", "high"} or rng.random() < 0.35:
                chain_style = rng.choice(["incremental", "differential", "snapshot"])
                backup_seq += 1
                child1_uid = f"BKP-{scenario_slug[:3].upper()}-{backup_seq:04d}"
                c1_failed = rng.random() < max(0.04, 0.10 - bias * 0.25)
                c1_time = now - timedelta(hours=rng.randint(2, 12))
                c1_media = (
                    "block_snapshot"
                    if chain_style == "snapshot"
                    else ("cold_archive_tape" if rng.random() < 0.35 else "object_storage")
                )
                c1_restore = (
                    "failed"
                    if c1_failed
                    else rng.choices(
                        ["passed", "not_tested", "unknown"],
                        weights=[max(20, int(45 + bias * 110)), 40, 15],
                    )[0]
                )
                backup_jobs.append(
                    {
                        "resource_id": res_id,
                        "resource_uid": res_uid,
                        "backup_uid": child1_uid,
                        "backup_type": chain_style,
                        "chain_root_uid": None if chain_style == "snapshot" else root_uid,
                        "parent_backup_uid": None if chain_style == "snapshot" else root_uid,
                        "frequency": freq,
                        "last_backup_at": c1_time,
                        "next_scheduled_at": c1_time + timedelta(minutes=freq_mins),
                        "size_gb": round(
                            max(
                                2.5, storage_used * (0.14 if chain_style == "incremental" else 0.28)
                            ),
                            1,
                        ),
                        "storage_location": backup_loc or LOCAL_BACKUP_VAULTS[provider],
                        "storage_media_type": c1_media,
                        "is_offsite": is_offsite,
                        "copy_count": copy_cnt,
                        "retention_days": ret_days,
                        "encrypted": enc,
                        "immutable": imm and chain_style != "snapshot",
                        "job_status": "failed" if c1_failed else "succeeded",
                        "integrity_status": "failed"
                        if c1_failed
                        else ("verified" if rng.random() < 0.85 else "untested"),
                        "restoration_test_status": c1_restore,
                        "last_restoration_test_at": (
                            now - timedelta(days=rng.randint(1, 18))
                            if c1_restore in {"passed", "failed"}
                            else None
                        ),
                        "estimated_restore_minutes": round(
                            rng.uniform(10.0, 55.0)
                            if chain_style == "snapshot"
                            else rng.uniform(22.0, 80.0),
                            1,
                        ),
                        "rpo_gap_minutes": round(rng.uniform(4.0, max(12.0, freq_mins * 0.5)), 1),
                    }
                )

                # Second incremental link to model multi-step incremental chain dependency
                if chain_style == "incremental" and crit == "critical":
                    backup_seq += 1
                    child2_uid = f"BKP-{scenario_slug[:3].upper()}-{backup_seq:04d}"
                    c2_time = now - timedelta(minutes=rng.randint(15, 90))
                    backup_jobs.append(
                        {
                            "resource_id": res_id,
                            "resource_uid": res_uid,
                            "backup_uid": child2_uid,
                            "backup_type": "incremental",
                            "chain_root_uid": root_uid,
                            "parent_backup_uid": child1_uid,
                            "frequency": freq,
                            "last_backup_at": c2_time,
                            "next_scheduled_at": c2_time + timedelta(minutes=freq_mins),
                            "size_gb": round(max(1.2, storage_used * 0.06), 1),
                            "storage_location": backup_loc or LOCAL_BACKUP_VAULTS[provider],
                            "storage_media_type": "object_storage",
                            "is_offsite": is_offsite,
                            "copy_count": copy_cnt,
                            "retention_days": ret_days,
                            "encrypted": enc,
                            "immutable": False,
                            "job_status": "succeeded",
                            "integrity_status": "verified",
                            "restoration_test_status": "not_tested",
                            "last_restoration_test_at": None,
                            "estimated_restore_minutes": round(rng.uniform(28.0, 88.0), 1),
                            "rpo_gap_minutes": round(rng.uniform(3.0, 22.0), 1),
                        }
                    )

    # Evaluate backup chain validity so business services link to actual recoverable backups
    evaluated_backups = evaluate_backup_chains(backup_jobs)
    backups_by_res_uid: dict[str, list[dict[str, Any]]] = {}
    for b in evaluated_backups:
        backups_by_res_uid.setdefault(str(b["resource_uid"]), []).append(b)

    # Generate 7 fictional Business Services linked to real scenario resources
    services: list[dict[str, Any]] = []
    prod_resources = [r for r in resources if r["environment"] == "prod"] or resources

    for idx, svc in enumerate(FICTIONAL_SERVICES):
        pref = set(svc["preferred_types"])
        candidates = [r for r in prod_resources if r["resource_type"] in pref]
        if len(candidates) < 4:
            candidates = list(prod_resources)
        rng.shuffle(candidates)
        linked = [str(r["resource_uid"]) for r in candidates[: min(8, len(candidates))]]

        # Derive simulated recovery & data loss durations from linked backups
        svc_backups = [b for uid in linked for b in backups_by_res_uid.get(uid, [])]
        valid_backups = [
            b for b in svc_backups if b["chain_valid"] and b["job_status"] == "succeeded"
        ]
        latest_bkp = (
            max(valid_backups, key=lambda x: x["last_backup_at"] or now) if valid_backups else None
        )

        # Intentionally leave 1 lower-priority service (index 6) with missing recovery evidence
        # so 'Unknown' evidence handling is genuinely demonstrated across all scenarios.
        if idx == 6:
            sim_rto: float | None = None
            sim_rpo: float | None = None
        else:
            maturity_mult = max(0.55, 1.15 - bias * 1.6)
            if latest_bkp is not None:
                sim_rto = round(
                    max(
                        5.0,
                        float(svc["target_rto_minutes"]) * maturity_mult * rng.uniform(0.55, 1.45),
                    ),
                    1,
                )
                sim_rpo = round(
                    max(
                        1.0,
                        float(svc["target_rpo_minutes"]) * maturity_mult * rng.uniform(0.45, 1.50),
                    ),
                    1,
                )
            else:
                sim_rto = None
                sim_rpo = None

        mttr = round((sim_rto or float(svc["target_rto_minutes"])) * rng.uniform(0.85, 1.25), 1)
        mtbf = round(
            rng.uniform(420.0, 2400.0)
            * (1.25 if svc["business_criticality"] == "critical" else 0.9),
            1,
        )

        services.append(
            {
                "service_uid": svc["service_uid"],
                "name": svc["name"],
                "description": svc["description"],
                "department": svc["department"],
                "business_criticality": svc["business_criticality"],
                "recovery_priority": svc["recovery_priority"],
                "target_rto_minutes": float(svc["target_rto_minutes"]),
                "target_rpo_minutes": float(svc["target_rpo_minutes"]),
                "mtpd_minutes": float(svc["mtpd_minutes"]),
                "simulated_recovery_minutes": sim_rto,
                "simulated_data_loss_minutes": sim_rpo,
                "mttr_minutes": mttr,
                "mtbf_hours": mtbf,
                "latest_recoverable_backup_uid": latest_bkp["backup_uid"] if latest_bkp else None,
                "linked_resource_uids_json": linked,
                "dependency_service_uids_json": list(svc["dependencies"]),
            }
        )

    # Generate 90-day deterministic synthetic outage timeline (10-16 events)
    causes = [
        "zone_failure",
        "storage_degradation",
        "network_partition",
        "failed_deployment",
        "backup_corruption",
    ]
    outage_count = max(8, min(16, int(12 - bias * 15)))
    outages: list[dict[str, Any]] = []
    for i in range(1, outage_count + 1):
        days_ago = rng.randint(1, 88)
        occ = now - timedelta(days=days_ago, hours=rng.randint(0, 23))
        prov = rng.choice(["aws", "azure", "gcp"])
        reg = rng.choice(
            {
                "aws": ["us-east-1", "ca-central-1", "eu-central-1"],
                "azure": ["eastus", "canadacentral", "westeurope"],
                "gcp": ["us-central1", "northamerica-northeast1", "europe-west1"],
            }[prov]
        )
        svc_choice = rng.choice(FICTIONAL_SERVICES)["name"]
        cause = rng.choice(causes)
        failover = rng.random() < max(0.35, 0.65 + bias)
        dur = round(rng.uniform(4.0, 28.0) if failover else rng.uniform(35.0, 185.0), 1)
        impact = round((dur / MINUTES_PER_YEAR) * 100.0 * 4.0, 4)
        outages.append(
            {
                "event_uid": f"OUT-{scenario_slug[:3].upper()}-{i:03d}",
                "occurred_at": occ,
                "provider": prov,
                "region": reg,
                "service_name": svc_choice,
                "cause_category": cause,
                "duration_minutes": dur,
                "recovered_via_failover": failover,
                "availability_impact_pct": impact,
                "summary": (
                    f"Simulated {cause.replace('_', ' ')} affecting {svc_choice} in "
                    f"{prov.upper()} {reg} "
                    f"({'automatic failover succeeded' if failover else 'manual recovery'})."
                ),
            }
        )
    outages.sort(key=lambda o: o["occurred_at"])

    return {
        "profiles": profiles,
        "backup_jobs": backup_jobs,
        "business_services": services,
        "outage_events": outages,
    }


def evaluate_backup_chains(backups: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    Model backup chain dependencies accurately:
      - Full / Immutable / Snapshot backups are self-contained roots.
      - Differential backups depend directly on their chain_root_uid (base full).
      - Incremental backups depend transitively on parent_backup_uid all the way to base full.
    A backup is ONLY 'verified_restorable' if job_status == 'succeeded', chain_valid == True,
    integrity_status == 'verified', AND restoration_test_status == 'passed'.
    """
    by_uid = {str(b["backup_uid"]): b for b in backups}
    enriched: list[dict[str, Any]] = []

    for b in backups:
        item = dict(b)
        chain_nodes: list[str] = [str(b["backup_uid"])]
        chain_valid = True
        break_reason: str | None = None

        if b["job_status"] == "failed":
            chain_valid = False
            break_reason = f"Backup job {b['backup_uid']} failed."
        elif b["integrity_status"] == "failed":
            chain_valid = False
            break_reason = f"Checksum integrity verification failed on {b['backup_uid']}."

        # Walk ancestor chain for incremental & differential backups
        if b["backup_type"] in {"incremental", "differential"}:
            visited = {str(b["backup_uid"])}
            cursor_uid = b.get("parent_backup_uid") or b.get("chain_root_uid")
            while cursor_uid:
                if cursor_uid in visited:
                    chain_valid = False
                    break_reason = f"Cyclic backup chain detected at {cursor_uid}."
                    break
                visited.add(cursor_uid)
                parent = by_uid.get(cursor_uid)
                if parent is None:
                    chain_valid = False
                    break_reason = f"Missing ancestor backup {cursor_uid} breaks recovery chain."
                    break
                chain_nodes.append(cursor_uid)
                if parent["job_status"] == "failed":
                    chain_valid = False
                    break_reason = (
                        f"Dependent chain broken: ancestor {cursor_uid} "
                        f"({parent['backup_type']}) failed."
                    )
                    break
                if parent["integrity_status"] == "failed":
                    chain_valid = False
                    break_reason = (
                        f"Dependent chain broken: ancestor {cursor_uid} failed integrity check."
                    )
                    break
                if parent["backup_type"] in {"full", "immutable"}:
                    break
                cursor_uid = parent.get("parent_backup_uid") or parent.get("chain_root_uid")

        chain_nodes.reverse()
        verified_restorable = (
            b["job_status"] == "succeeded"
            and chain_valid
            and b["integrity_status"] == "verified"
            and b["restoration_test_status"] == "passed"
        )
        item["chain_valid"] = chain_valid
        item["chain_depth"] = len(chain_nodes)
        item["chain_lineage"] = chain_nodes
        item["chain_break_reason"] = break_reason
        item["verified_restorable"] = verified_restorable
        enriched.append(item)
    return enriched


def evaluate_321_and_backup_controls(
    evaluated_backups: list[dict[str, Any]],
    *,
    eligible_resource_uids: set[str],
) -> dict[str, Any]:
    """
    Evaluate the 3-2-1 Backup Strategy (3 copies, 2 distinct media types, 1 off-site copy)
    AND separately assess Immutability and Restoration Testing controls.
    """
    by_res: dict[str, list[dict[str, Any]]] = {}
    for b in evaluated_backups:
        by_res.setdefault(str(b["resource_uid"]), []).append(b)

    total_eligible = max(1, len(eligible_resource_uids))
    protected_uids = set(by_res.keys()) & eligible_resource_uids

    three_copies_ok = 0
    two_media_ok = 0
    offsite_ok = 0
    full_321_ok = 0
    immutable_ok = 0
    restoration_tested_ok = 0

    for uid in protected_uids:
        blist = [b for b in by_res[uid] if b["job_status"] == "succeeded" and b["chain_valid"]]
        if not blist:
            continue
        max_copies = max(int(b["copy_count"]) for b in blist)
        media_types = {str(b["storage_media_type"]) for b in blist}
        # Having >= 2 distinct backup media types OR an offsite vault + local copy counts as 2 media
        has_two_media = len(media_types) >= 2 or (
            any(b["is_offsite"] for b in blist) and max_copies >= 3
        )
        has_offsite = any(bool(b["is_offsite"]) for b in blist)
        has_three = max_copies >= 3

        if has_three:
            three_copies_ok += 1
        if has_two_media:
            two_media_ok += 1
        if has_offsite:
            offsite_ok += 1
        if has_three and has_two_media and has_offsite:
            full_321_ok += 1
        if any(bool(b["immutable"]) for b in blist):
            immutable_ok += 1
        if any(bool(b["verified_restorable"]) for b in blist):
            restoration_tested_ok += 1

    total_jobs = len(evaluated_backups)
    succeeded_jobs = sum(1 for b in evaluated_backups if b["job_status"] == "succeeded")
    failed_jobs = sum(1 for b in evaluated_backups if b["job_status"] == "failed")
    broken_chains = sum(1 for b in evaluated_backups if not b["chain_valid"])
    verified_restorable_jobs = sum(1 for b in evaluated_backups if b["verified_restorable"])
    untested_succeeded_jobs = sum(
        1
        for b in evaluated_backups
        if b["job_status"] == "succeeded" and b["restoration_test_status"] != "passed"
    )
    unknown_restore_tests = sum(
        1 for b in evaluated_backups if b["restoration_test_status"] in {"unknown", "not_tested"}
    )

    denom_prot = max(1, len(protected_uids))
    return {
        "eligible_resources": len(eligible_resource_uids),
        "protected_resources": len(protected_uids),
        "backup_coverage_pct": round((len(protected_uids) / total_eligible) * 100.0, 1),
        "total_backup_jobs": total_jobs,
        "succeeded_jobs": succeeded_jobs,
        "failed_jobs": failed_jobs,
        "broken_chains": broken_chains,
        "backup_success_rate_pct": round((succeeded_jobs / max(1, total_jobs)) * 100.0, 1),
        "verified_restorable_jobs": verified_restorable_jobs,
        "untested_succeeded_jobs": untested_succeeded_jobs,
        "unknown_restoration_tests": unknown_restore_tests,
        "strategy_321": {
            "three_copies_pct": round((three_copies_ok / denom_prot) * 100.0, 1),
            "two_media_types_pct": round((two_media_ok / denom_prot) * 100.0, 1),
            "one_offsite_copy_pct": round((offsite_ok / denom_prot) * 100.0, 1),
            "full_321_compliant_count": full_321_ok,
            "full_321_compliant_pct": round((full_321_ok / denom_prot) * 100.0, 1),
        },
        "separate_controls": {
            "immutability_coverage_pct": round((immutable_ok / denom_prot) * 100.0, 1),
            "restoration_testing_coverage_pct": round(
                (restoration_tested_ok / denom_prot) * 100.0,
                1,
            ),
            "distinction_note": (
                "A successful backup job confirms data was copied, NOT that it can be restored "
                "within RTO. Only backups with a passing restoration test and intact chain are "
                "counted as Verified Restorable."
            ),
        },
    }


def evaluate_business_services_recovery(
    services: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Evaluate RTO, RPO, MTTR, MTBF, MTPD, dependency cascades, and Unknown evidence
    across all synthetic business services.
    """
    by_uid = {str(s["service_uid"]): s for s in services}
    evaluated: list[dict[str, Any]] = []

    rto_compliant = 0
    rto_known = 0
    rpo_compliant = 0
    rpo_known = 0
    unknown_services = 0
    dep_healthy = 0

    for s in sorted(services, key=lambda x: (int(x["recovery_priority"]), str(x["service_uid"]))):
        target_rto = float(s["target_rto_minutes"])
        target_rpo = float(s["target_rpo_minutes"])
        mtpd = float(s["mtpd_minutes"])
        sim_rto = s.get("simulated_recovery_minutes")
        sim_rpo = s.get("simulated_data_loss_minutes")
        mttr = float(s["mttr_minutes"])
        mtbf = float(s["mtbf_hours"])

        mtpd_consistent = target_rto <= mtpd

        if sim_rto is None:
            rto_status = "unknown"
            rto_gap: float | None = None
        else:
            rto_known += 1
            sim_rto_f = float(sim_rto)
            rto_gap = round(max(0.0, sim_rto_f - target_rto), 1)
            if sim_rto_f <= target_rto:
                rto_status = "compliant"
                rto_compliant += 1
            else:
                rto_status = "non_compliant"

        if sim_rpo is None:
            rpo_status = "unknown"
            rpo_gap: float | None = None
        else:
            rpo_known += 1
            sim_rpo_f = float(sim_rpo)
            rpo_gap = round(max(0.0, sim_rpo_f - target_rpo), 1)
            if sim_rpo_f <= target_rpo:
                rpo_status = "compliant"
                rpo_compliant += 1
            else:
                rpo_status = "non_compliant"

        if rto_status == "unknown" or rpo_status == "unknown":
            unknown_services += 1

        # Steady-state availability derived from MTBF and MTTR: A = MTBF / (MTBF + MTTR_hrs)
        mttr_hours = mttr / 60.0
        steady_avail_pct = (
            round((mtbf / (mtbf + mttr_hours)) * 100.0, 4) if (mtbf + mttr_hours) > 0 else 0.0
        )

        # Check dependency resilience (upstream recovery <= this service's target RTO)
        deps = list(s.get("dependency_service_uids_json") or [])
        dep_issues: list[str] = []
        for dep_uid in deps:
            up = by_uid.get(dep_uid)
            if up is None:
                continue
            up_rto = up.get("simulated_recovery_minutes")
            if up_rto is None:
                dep_issues.append(f"Upstream {up['name']} has Unknown recovery evidence.")
            elif float(up_rto) > target_rto:
                dep_issues.append(
                    f"Upstream {up['name']} simulated recovery ({up_rto:.0f}m) exceeds "
                    f"{s['name']} target RTO ({target_rto:.0f}m)."
                )
        if not dep_issues:
            dep_healthy += 1

        if rto_status == "unknown" or rpo_status == "unknown":
            overall = "unknown"
        elif (
            rto_status == "compliant"
            and rpo_status == "compliant"
            and mtpd_consistent
            and not dep_issues
        ):
            overall = "compliant"
        else:
            overall = "non_compliant"

        recs: list[str] = []
        if rto_status == "unknown" or rpo_status == "unknown":
            recs.append(
                f"Execute a verified restoration drill for {s['name']} "
                "to replace Unknown recovery evidence."
            )
        if rto_status == "non_compliant" and rto_gap is not None:
            recs.append(
                f"Reduce recovery duration by {rto_gap:.1f} min via warm/hot standby "
                "failover or automated runbooks."
            )
        if rpo_status == "non_compliant" and rpo_gap is not None:
            recs.append(
                f"Shorten backup/replication interval to close the {rpo_gap:.1f} min RPO gap."
            )
        if dep_issues:
            recs.extend(dep_issues)
        if not recs:
            recs.append(
                "Maintain quarterly restoration testing and automated failover verification."
            )

        evaluated.append(
            {
                **s,
                "rto_status": rto_status,
                "rpo_status": rpo_status,
                "overall_status": overall,
                "mtpd_consistent": mtpd_consistent,
                "rto_gap_minutes": rto_gap,
                "rpo_gap_minutes": rpo_gap,
                "steady_state_availability_pct": steady_avail_pct,
                "dependency_issues": dep_issues,
                "recommendations": recs,
            }
        )

    total_svc = max(1, len(evaluated))
    # Unknown evidence is excluded from compliance numerator (conservative transparency)
    rto_pct = round((rto_compliant / total_svc) * 100.0, 1)
    rpo_pct = round((rpo_compliant / total_svc) * 100.0, 1)
    dep_pct = round((dep_healthy / total_svc) * 100.0, 1)

    return {
        "services": evaluated,
        "summary": {
            "total_services": len(evaluated),
            "rto_compliant_count": rto_compliant,
            "rto_known_count": rto_known,
            "rto_compliance_pct": rto_pct,
            "rpo_compliant_count": rpo_compliant,
            "rpo_known_count": rpo_known,
            "rpo_compliance_pct": rpo_pct,
            "unknown_evidence_services": unknown_services,
            "dependency_resilient_pct": dep_pct,
            "avg_mttr_minutes": round(
                sum(float(s["mttr_minutes"]) for s in evaluated) / total_svc,
                1,
            ),
            "avg_mtbf_hours": round(
                sum(float(s["mtbf_hours"]) for s in evaluated) / total_svc,
                1,
            ),
        },
    }


def calculate_resilience_readiness_score(
    *,
    backup_summary: dict[str, Any],
    recovery_summary: dict[str, Any],
    profiles: list[dict[str, Any]],
    weights: ResilienceWeights | None = None,
) -> dict[str, Any]:
    """
    Compute the explainable 6-factor experimental Resilience Readiness Score (0-100),
    strictly separate from OBSCURA's cybersecurity risk score.
    """
    w = weights or ResilienceWeights()
    w.validate()

    total_res = max(1, len(profiles))
    redundant_res = sum(
        1
        for p in profiles
        if str(p["availability_model"]) in REDUNDANT_MODELS or int(p["replica_count"]) >= 2
    )
    redundancy_pct = round((redundant_res / total_res) * 100.0, 1)

    f_backup = float(backup_summary["backup_coverage_pct"])
    f_rto = float(recovery_summary["rto_compliance_pct"])
    f_rpo = float(recovery_summary["rpo_compliance_pct"])
    f_redundancy = redundancy_pct
    f_restore_test = float(backup_summary["separate_controls"]["restoration_testing_coverage_pct"])
    f_dep = float(recovery_summary["dependency_resilient_pct"])

    factors = [
        {
            "key": "backup_coverage",
            "label": "Backup Coverage",
            "raw_score": round(f_backup, 1),
            "weight": w.w_backup_coverage,
            "weighted_contribution": round(f_backup * w.w_backup_coverage, 2),
        },
        {
            "key": "rto_compliance",
            "label": "RTO Compliance",
            "raw_score": round(f_rto, 1),
            "weight": w.w_rto_compliance,
            "weighted_contribution": round(f_rto * w.w_rto_compliance, 2),
        },
        {
            "key": "rpo_compliance",
            "label": "RPO Compliance",
            "raw_score": round(f_rpo, 1),
            "weight": w.w_rpo_compliance,
            "weighted_contribution": round(f_rpo * w.w_rpo_compliance, 2),
        },
        {
            "key": "redundancy",
            "label": "Infrastructure Redundancy",
            "raw_score": round(f_redundancy, 1),
            "weight": w.w_redundancy,
            "weighted_contribution": round(f_redundancy * w.w_redundancy, 2),
        },
        {
            "key": "restoration_testing",
            "label": "Restoration Testing",
            "raw_score": round(f_restore_test, 1),
            "weight": w.w_restoration_testing,
            "weighted_contribution": round(f_restore_test * w.w_restoration_testing, 2),
        },
        {
            "key": "dependency_resilience",
            "label": "Dependency Resilience",
            "raw_score": round(f_dep, 1),
            "weight": w.w_dependency_resilience,
            "weighted_contribution": round(f_dep * w.w_dependency_resilience, 2),
        },
    ]

    score = round(max(0.0, min(100.0, sum(f["weighted_contribution"] for f in factors))), 1)
    unknown_services = int(recovery_summary["unknown_evidence_services"])
    unknown_tests = int(backup_summary["unknown_restoration_tests"])
    missing_evidence = []
    if unknown_services > 0:
        missing_evidence.append(
            f"{unknown_services} business service(s) lack verified RTO/RPO drill evidence "
            "(scored conservatively as Unknown)."
        )
    if unknown_tests > 0:
        missing_evidence.append(
            f"{unknown_tests} synthetic backup job(s) have untested or unknown "
            "restoration verification."
        )

    confidence = (
        "High"
        if (unknown_services == 0 and unknown_tests < 10)
        else ("Moderate" if unknown_services <= 2 else "Low")
    )

    # Identify weakest factors to compute transparent projected uplift
    sorted_weak = sorted(factors, key=lambda x: x["raw_score"])
    recommendations: list[dict[str, Any]] = []
    projected_score = score
    for weak in sorted_weak[:3]:
        target_val = min(95.0, weak["raw_score"] + 25.0)
        gain = round((target_val - weak["raw_score"]) * weak["weight"], 2)
        if gain > 0.2:
            projected_score = round(min(100.0, projected_score + gain), 1)
            recommendations.append(
                {
                    "factor": weak["label"],
                    "current_pct": weak["raw_score"],
                    "target_pct": round(target_val, 1),
                    "projected_score_gain": gain,
                    "action": _recommendation_for_factor(weak["key"]),
                }
            )

    tier = (
        "Resilient"
        if score >= 80.0
        else (
            "Developing" if score >= 60.0 else ("Fragile" if score >= 40.0 else "Critical Exposure")
        )
    )

    weakest_lbl = sorted_weak[0]["label"]
    strongest_lbl = sorted_weak[-1]["label"]
    why_text = (
        f"Your experimental Resilience Readiness Score is {score:.1f}/100 ({tier}). "
        f"The strongest contributor is {strongest_lbl} ({sorted_weak[-1]['raw_score']:.1f}%), "
        f"while the largest drag is {weakest_lbl} ({sorted_weak[0]['raw_score']:.1f}%). "
        f"Addressing the top 3 gaps is projected to lift readiness to {projected_score:.1f}/100."
    )

    return {
        "score": score,
        "tier": tier,
        "projected_score_after_improvements": projected_score,
        "confidence_level": confidence,
        "factors": factors,
        "missing_evidence": missing_evidence,
        "confidence_limitations": [
            "Missing restoration drill evidence is treated as non-verified, not compliant.",
            "All utilization, outage, and failover metrics are deterministically simulated.",
            "This score is independent of OBSCURA's cybersecurity posture/risk score.",
        ],
        "why_this_score": why_text,
        "recommended_improvements": recommendations,
        "formula": (
            f"Resilience = {w.w_backup_coverage:.2f}·Backup + {w.w_rto_compliance:.2f}·RTO + "
            f"{w.w_rpo_compliance:.2f}·RPO + {w.w_redundancy:.2f}·Redundancy + "
            f"{w.w_restoration_testing:.2f}·RestoreTests + "
            f"{w.w_dependency_resilience:.2f}·Dependencies"
        ),
        "experimental_disclaimer": RESILIENCE_MODEL_DISCLAIMER,
    }


def _recommendation_for_factor(key: str) -> str:
    return {
        "backup_coverage": (
            "Enroll unprotected stateful assets into automated 3-2-1 off-site backup plans."
        ),
        "rto_compliance": (
            "Upgrade single-instance critical services to warm/hot standby with auto failover."
        ),
        "rpo_compliance": (
            "Tighten replication and incremental backup schedules to meet business RPO targets."
        ),
        "redundancy": (
            "Eliminate single points of failure via multi-zone or active-active deployments."
        ),
        "restoration_testing": (
            "Schedule sandbox restoration tests to convert backups into Verified Restorable."
        ),
        "dependency_resilience": (
            "Align upstream identity and database recovery times beneath dependent RTOs."
        ),
    }.get(key, "Improve synthetic resilience coverage.")


def simulate_resource_action(
    *,
    profiles: list[dict[str, Any]],
    backup_summary: dict[str, Any],
    recovery_summary: dict[str, Any],
    weights: ResilienceWeights,
    action: str,
    target_resource_uid: str | None = None,
    scale_factor: float = 1.25,
) -> dict[str, Any]:
    """
    Isolated, non-mutating simulation for Cloud Resource Management:
      - scale_up, scale_down, add_redundancy, reallocate_capacity, archive_unused, increase_storage
    """
    valid_actions = {
        "scale_up",
        "scale_down",
        "add_redundancy",
        "reallocate_capacity",
        "archive_unused",
        "increase_storage",
    }
    if action not in valid_actions:
        raise ValueError(f"Unsupported resource simulation action: '{action}'")

    before_profiles = copy.deepcopy(profiles)
    after_profiles = copy.deepcopy(profiles)
    affected_uids: list[str] = []

    def _matches_target(p: dict[str, Any]) -> bool:
        if target_resource_uid:
            return str(p["resource_uid"]) == target_resource_uid
        return True

    for p in after_profiles:
        if not _matches_target(p):
            continue
        if action == "scale_up":
            if target_resource_uid or float(p["cpu_utilization_pct"]) >= 75.0:
                factor = max(1.1, min(2.5, float(scale_factor)))
                p["allocated_capacity_units"] = round(
                    float(p["allocated_capacity_units"]) * factor, 1
                )
                p["cpu_utilization_pct"] = round(
                    max(12.0, float(p["cpu_utilization_pct"]) / factor), 1
                )
                p["memory_utilization_pct"] = round(
                    max(15.0, float(p["memory_utilization_pct"]) / factor), 1
                )
                p["monthly_cost_usd"] = round(
                    float(p["monthly_cost_usd"]) * (1.0 + (factor - 1.0) * 0.8), 2
                )
                p["measured_availability_pct"] = round(
                    min(99.999, float(p["measured_availability_pct"]) + 0.04), 3
                )
                affected_uids.append(str(p["resource_uid"]))
        elif action == "scale_down":
            if target_resource_uid or bool(p["is_underutilized"]):
                factor = max(0.4, min(0.9, 1.0 / max(1.1, float(scale_factor))))
                p["allocated_capacity_units"] = round(
                    max(20.0, float(p["allocated_capacity_units"]) * factor), 1
                )
                p["cpu_utilization_pct"] = round(
                    min(72.0, float(p["cpu_utilization_pct"]) / factor), 1
                )
                p["memory_utilization_pct"] = round(
                    min(76.0, float(p["memory_utilization_pct"]) / factor), 1
                )
                p["monthly_cost_usd"] = round(float(p["monthly_cost_usd"]) * factor, 2)
                p["is_underutilized"] = (
                    p["cpu_utilization_pct"] < 20.0 and p["memory_utilization_pct"] < 26.0
                )
                affected_uids.append(str(p["resource_uid"]))
        elif action == "add_redundancy":
            if target_resource_uid or bool(p["is_single_point_of_failure"]):
                p["availability_model"] = "multi_zone" if not p["multi_zone"] else "active_active"
                p["multi_zone"] = True
                p["load_balanced"] = True
                p["replica_count"] = max(2, int(p["replica_count"]) + 1)
                p["is_single_point_of_failure"] = False
                p["spof_reason"] = None
                p["monthly_cost_usd"] = round(float(p["monthly_cost_usd"]) * 1.45, 2)
                p["measured_availability_pct"] = round(
                    min(99.995, float(p["measured_availability_pct"]) + 0.35), 3
                )
                affected_uids.append(str(p["resource_uid"]))
        elif action == "reallocate_capacity":
            if bool(p["is_underutilized"]):
                p["allocated_capacity_units"] = round(
                    float(p["allocated_capacity_units"]) * 0.72, 1
                )
                p["monthly_cost_usd"] = round(float(p["monthly_cost_usd"]) * 0.78, 2)
                p["cpu_utilization_pct"] = round(
                    min(60.0, float(p["cpu_utilization_pct"]) * 1.35), 1
                )
                p["is_underutilized"] = False
                affected_uids.append(str(p["resource_uid"]))
            elif float(p["cpu_utilization_pct"]) >= 78.0:
                p["allocated_capacity_units"] = round(
                    float(p["allocated_capacity_units"]) * 1.25, 1
                )
                p["cpu_utilization_pct"] = round(float(p["cpu_utilization_pct"]) * 0.80, 1)
                p["memory_utilization_pct"] = round(float(p["memory_utilization_pct"]) * 0.82, 1)
                affected_uids.append(str(p["resource_uid"]))
        elif action == "archive_unused":
            if target_resource_uid or p["lifecycle_state"] in {"idle", "deprecated"}:
                p["lifecycle_state"] = "archived"
                p["cpu_utilization_pct"] = 0.0
                p["memory_utilization_pct"] = 0.0
                p["monthly_cost_usd"] = round(float(p["monthly_cost_usd"]) * 0.12, 2)
                p["is_underutilized"] = False
                p["is_single_point_of_failure"] = False
                affected_uids.append(str(p["resource_uid"]))
        elif action == "increase_storage":
            if target_resource_uid or float(p["storage_utilization_pct"]) >= 75.0:
                factor = max(1.2, min(3.0, float(scale_factor)))
                p["storage_capacity_gb"] = round(float(p["storage_capacity_gb"]) * factor, 1)
                p["storage_utilization_pct"] = round(
                    min(
                        100.0,
                        (float(p["storage_used_gb"]) / max(1.0, float(p["storage_capacity_gb"])))
                        * 100.0,
                    ),
                    1,
                )
                p["monthly_cost_usd"] = round(
                    float(p["monthly_cost_usd"]) * (1.0 + (factor - 1.0) * 0.25), 2
                )
                affected_uids.append(str(p["resource_uid"]))

    def _summarize(plist: list[dict[str, Any]]) -> dict[str, Any]:
        n = max(1, len(plist))
        res_score = calculate_resilience_readiness_score(
            backup_summary=backup_summary,
            recovery_summary=recovery_summary,
            profiles=plist,
            weights=weights,
        )
        return {
            "avg_cpu_pct": round(sum(float(x["cpu_utilization_pct"]) for x in plist) / n, 1),
            "avg_memory_pct": round(sum(float(x["memory_utilization_pct"]) for x in plist) / n, 1),
            "avg_storage_pct": round(
                sum(float(x["storage_utilization_pct"]) for x in plist) / n, 1
            ),
            "total_monthly_cost_usd": round(sum(float(x["monthly_cost_usd"]) for x in plist), 2),
            "underutilized_count": sum(1 for x in plist if x["is_underutilized"]),
            "spof_count": sum(1 for x in plist if x["is_single_point_of_failure"]),
            "avg_availability_pct": round(
                sum(float(x["measured_availability_pct"]) for x in plist) / n, 3
            ),
            "resilience_score": res_score["score"],
        }

    before_m = _summarize(before_profiles)
    after_m = _summarize(after_profiles)

    return {
        "action": action,
        "target_resource_uid": target_resource_uid,
        "affected_resources_count": len(affected_uids),
        "sample_affected_uids": affected_uids[:12],
        "current": before_m,
        "projected": after_m,
        "deltas": {
            "monthly_cost_usd": round(
                after_m["total_monthly_cost_usd"] - before_m["total_monthly_cost_usd"], 2
            ),
            "avg_cpu_pct": round(after_m["avg_cpu_pct"] - before_m["avg_cpu_pct"], 1),
            "avg_storage_pct": round(after_m["avg_storage_pct"] - before_m["avg_storage_pct"], 1),
            "spof_count": after_m["spof_count"] - before_m["spof_count"],
            "underutilized_count": after_m["underutilized_count"] - before_m["underutilized_count"],
            "resilience_score": round(
                after_m["resilience_score"] - before_m["resilience_score"], 1
            ),
        },
        "reversible_notice": (
            "Non-mutating in-memory simulation; baseline synthetic dataset remains unchanged."
        ),
    }


def simulate_backup_action(
    *,
    backups: list[dict[str, Any]],
    eligible_resource_uids: set[str],
    profiles: list[dict[str, Any]],
    recovery_summary: dict[str, Any],
    weights: ResilienceWeights,
    action: str,
    backup_uid: str | None = None,
    resource_uid: str | None = None,
    backup_type: str = "immutable",
    retention_days: int = 90,
    frequency: str = "hourly",
) -> dict[str, Any]:
    """
    Isolated, non-mutating simulation for Backup Governance:
      - create_backup, schedule_backup, change_retention, test_integrity,
        restore_resource, recover_failed_backup
    """
    valid = {
        "create_backup",
        "schedule_backup",
        "change_retention",
        "test_integrity",
        "restore_resource",
        "recover_failed_backup",
    }
    if action not in valid:
        raise ValueError(f"Unsupported backup simulation action: '{action}'")

    before_eval = evaluate_backup_chains(copy.deepcopy(backups))
    before_summary = evaluate_321_and_backup_controls(
        before_eval,
        eligible_resource_uids=eligible_resource_uids,
    )
    before_score = calculate_resilience_readiness_score(
        backup_summary=before_summary,
        recovery_summary=recovery_summary,
        profiles=profiles,
        weights=weights,
    )["score"]

    sim_backups = copy.deepcopy(backups)
    now = datetime(2026, 12, 28, 12, 0, 0, tzinfo=UTC)
    steps: list[str] = []

    if action == "create_backup":
        target_uid = resource_uid or next(iter(sorted(eligible_resource_uids)), "synthetic-res-001")
        new_uid = f"BKP-SIM-{len(sim_backups) + 1:04d}"
        sim_backups.append(
            {
                "resource_id": 0,
                "resource_uid": target_uid,
                "backup_uid": new_uid,
                "backup_type": backup_type,
                "chain_root_uid": new_uid,
                "parent_backup_uid": None,
                "frequency": frequency,
                "last_backup_at": now,
                "next_scheduled_at": now + timedelta(hours=6),
                "size_gb": 140.0,
                "storage_location": "offsite-immutable-vault",
                "storage_media_type": "immutable_vault"
                if backup_type == "immutable"
                else "object_storage",
                "is_offsite": True,
                "copy_count": 3,
                "retention_days": retention_days,
                "encrypted": True,
                "immutable": backup_type == "immutable",
                "job_status": "succeeded",
                "integrity_status": "verified",
                "restoration_test_status": "not_tested",
                "last_restoration_test_at": None,
                "estimated_restore_minutes": 24.0,
                "rpo_gap_minutes": 10.0,
            }
        )
        steps.append(
            f"Created simulated {backup_type} off-site backup {new_uid} for {target_uid} "
            "(note: still requires a restoration test before counting as Verified Restorable)."
        )
    elif action == "schedule_backup":
        changed = 0
        for b in sim_backups:
            if (backup_uid and b["backup_uid"] == backup_uid) or (
                not backup_uid and b["frequency"] == "daily"
            ):
                b["frequency"] = frequency
                b["rpo_gap_minutes"] = 15.0 if frequency == "hourly" else 90.0
                changed += 1
                if backup_uid:
                    break
        steps.append(f"Updated schedule to '{frequency}' across {changed} simulated backup job(s).")
    elif action == "change_retention":
        changed = 0
        for b in sim_backups:
            if not backup_uid or b["backup_uid"] == backup_uid:
                b["retention_days"] = max(7, min(3650, int(retention_days)))
                changed += 1
        steps.append(
            f"Updated simulated retention window to {retention_days} days on {changed} backup(s)."
        )
    elif action == "test_integrity":
        changed = 0
        for b in sim_backups:
            if (backup_uid and b["backup_uid"] == backup_uid) or (
                not backup_uid and b["integrity_status"] in {"untested", "unknown"}
            ):
                if b["job_status"] == "succeeded":
                    b["integrity_status"] = "verified"
                    changed += 1
        steps.append(
            f"Completed SHA-256 checksum integrity verification on {changed} succeeded backup(s)."
        )
    elif action == "restore_resource":
        changed = 0
        for b in sim_backups:
            if (
                (backup_uid and b["backup_uid"] == backup_uid)
                or (resource_uid and b["resource_uid"] == resource_uid)
                or (not backup_uid and not resource_uid and b["job_status"] == "succeeded")
            ):
                if b["job_status"] == "succeeded":
                    b["integrity_status"] = "verified"
                    b["restoration_test_status"] = "passed"
                    b["last_restoration_test_at"] = now
                    changed += 1
                    if backup_uid:
                        break
        steps.append(
            f"Executed sandbox restoration drill on {changed} backup(s) — "
            "promoted to Verified Restorable."
        )
    elif action == "recover_failed_backup":
        repaired = 0
        for b in sim_backups:
            if (backup_uid and b["backup_uid"] == backup_uid) or (
                not backup_uid
                and (b["job_status"] == "failed" or b["integrity_status"] == "failed")
            ):
                b["job_status"] = "succeeded"
                b["integrity_status"] = "verified"
                b["restoration_test_status"] = "passed"
                b["last_backup_at"] = now
                b["last_restoration_test_at"] = now
                repaired += 1
        steps.append(
            f"Re-ran {repaired} failed/corrupted backup(s), repaired dependent chains, "
            "and verified restoration."
        )

    after_eval = evaluate_backup_chains(sim_backups)
    after_summary = evaluate_321_and_backup_controls(
        after_eval,
        eligible_resource_uids=eligible_resource_uids,
    )
    after_score = calculate_resilience_readiness_score(
        backup_summary=after_summary,
        recovery_summary=recovery_summary,
        profiles=profiles,
        weights=weights,
    )["score"]

    return {
        "action": action,
        "steps_executed": steps,
        "current": {
            "backup_success_rate_pct": before_summary["backup_success_rate_pct"],
            "broken_chains": before_summary["broken_chains"],
            "verified_restorable_jobs": before_summary["verified_restorable_jobs"],
            "full_321_compliant_pct": before_summary["strategy_321"]["full_321_compliant_pct"],
            "restoration_testing_coverage_pct": before_summary["separate_controls"][
                "restoration_testing_coverage_pct"
            ],
            "resilience_score": before_score,
        },
        "projected": {
            "backup_success_rate_pct": after_summary["backup_success_rate_pct"],
            "broken_chains": after_summary["broken_chains"],
            "verified_restorable_jobs": after_summary["verified_restorable_jobs"],
            "full_321_compliant_pct": after_summary["strategy_321"]["full_321_compliant_pct"],
            "restoration_testing_coverage_pct": after_summary["separate_controls"][
                "restoration_testing_coverage_pct"
            ],
            "resilience_score": after_score,
        },
        "deltas": {
            "broken_chains": after_summary["broken_chains"] - before_summary["broken_chains"],
            "verified_restorable_jobs": (
                after_summary["verified_restorable_jobs"]
                - before_summary["verified_restorable_jobs"]
            ),
            "full_321_compliant_pct": round(
                after_summary["strategy_321"]["full_321_compliant_pct"]
                - before_summary["strategy_321"]["full_321_compliant_pct"],
                1,
            ),
            "restoration_testing_coverage_pct": round(
                after_summary["separate_controls"]["restoration_testing_coverage_pct"]
                - before_summary["separate_controls"]["restoration_testing_coverage_pct"],
                1,
            ),
            "resilience_score": round(after_score - before_score, 1),
        },
        "reversible_notice": (
            "Non-mutating in-memory backup simulation; baseline database preserved."
        ),
    }
