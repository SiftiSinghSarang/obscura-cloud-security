from __future__ import annotations

from typing import Any

# ---------------------------------------------------------------------------
# Predefined Synthetic Disaster Scenarios (Exclusively Fictional Events)
# ---------------------------------------------------------------------------
DISASTER_SCENARIOS: dict[str, dict[str, Any]] = {
    "primary_server_failure": {
        "id": "primary_server_failure",
        "name": "Primary Server Failure",
        "category": "Compute",
        "severity": "high",
        "blast_radius": "Primary compute cluster & application tier",
        "description": (
            "Simulated kernel panic and hypervisor host failure across primary "
            "application servers, leaving databases and storage intact."
        ),
        "rto_multiplier": 0.85,
        "rpo_multiplier": 0.45,
        "backup_dependency_weight": 0.25,
        "requires_immutable_backups": False,
        "downtime_cost_per_min_usd": 420.0,
        "affected_nodes": ["primary_server"],
        "degraded_nodes": ["load_balancer", "primary_az"],
    },
    "cloud_region_outage": {
        "id": "cloud_region_outage",
        "name": "Cloud Region Outage",
        "category": "Regional Infrastructure",
        "severity": "critical",
        "blast_radius": "Entire primary cloud region (AZ, servers, DB, storage)",
        "description": (
            "Simulated regional control-plane and backbone isolation rendering all "
            "primary region resources unreachable and requiring cross-region DR cutover."
        ),
        "rto_multiplier": 1.35,
        "rpo_multiplier": 1.25,
        "backup_dependency_weight": 0.70,
        "requires_immutable_backups": False,
        "downtime_cost_per_min_usd": 1450.0,
        "affected_nodes": ["primary_az", "primary_server", "primary_db", "primary_storage"],
        "degraded_nodes": ["load_balancer"],
    },
    "availability_zone_failure": {
        "id": "availability_zone_failure",
        "name": "Availability Zone Failure",
        "category": "Zone Fault",
        "severity": "high",
        "blast_radius": "Primary availability zone compute & local storage",
        "description": (
            "Simulated power and cooling fault isolating Primary AZ-a while secondary "
            "zones and cross-zone replicas remain operational."
        ),
        "rto_multiplier": 1.0,
        "rpo_multiplier": 0.75,
        "backup_dependency_weight": 0.40,
        "requires_immutable_backups": False,
        "downtime_cost_per_min_usd": 780.0,
        "affected_nodes": ["primary_az", "primary_server"],
        "degraded_nodes": ["primary_db", "load_balancer"],
    },
    "database_corruption": {
        "id": "database_corruption",
        "name": "Database Corruption",
        "category": "Data Integrity",
        "severity": "critical",
        "blast_radius": "Primary relational database & synchronous replicas",
        "description": (
            "Simulated logical schema/index corruption propagating to synchronous "
            "mirrors, requiring point-in-time recovery from verified backups."
        ),
        "rto_multiplier": 1.45,
        "rpo_multiplier": 1.60,
        "backup_dependency_weight": 1.0,
        "requires_immutable_backups": False,
        "downtime_cost_per_min_usd": 1280.0,
        "affected_nodes": ["primary_db"],
        "degraded_nodes": ["primary_server", "dr_database"],
    },
    "storage_failure": {
        "id": "storage_failure",
        "name": "Storage Failure",
        "category": "Storage Subsystem",
        "severity": "high",
        "blast_radius": "Primary object buckets & block volume arrays",
        "description": (
            "Simulated storage array metadata failure causing primary object and "
            "block volumes to go offline until restored from off-site replicas."
        ),
        "rto_multiplier": 1.15,
        "rpo_multiplier": 1.10,
        "backup_dependency_weight": 0.85,
        "requires_immutable_backups": False,
        "downtime_cost_per_min_usd": 690.0,
        "affected_nodes": ["primary_storage"],
        "degraded_nodes": ["primary_server", "primary_db"],
    },
    "network_connectivity_failure": {
        "id": "network_connectivity_failure",
        "name": "Network Connectivity Failure",
        "category": "Networking",
        "severity": "high",
        "blast_radius": "Ingress load balancer, DNS routing & VPC peering",
        "description": (
            "Simulated BGP route withdrawal and transit gateway partition severing "
            "external user connectivity to the primary site."
        ),
        "rto_multiplier": 0.90,
        "rpo_multiplier": 0.35,
        "backup_dependency_weight": 0.20,
        "requires_immutable_backups": False,
        "downtime_cost_per_min_usd": 840.0,
        "affected_nodes": ["load_balancer"],
        "degraded_nodes": ["primary_az", "primary_server"],
    },
    "power_outage": {
        "id": "power_outage",
        "name": "Power Outage",
        "category": "Facility / Utility",
        "severity": "critical",
        "blast_radius": "Primary data-center utility feed & UPS failover",
        "description": (
            "Simulated dual-utility grid failure and generator transfer delay "
            "bringing down primary AZ servers, database, and local storage."
        ),
        "rto_multiplier": 1.20,
        "rpo_multiplier": 0.95,
        "backup_dependency_weight": 0.60,
        "requires_immutable_backups": False,
        "downtime_cost_per_min_usd": 1120.0,
        "affected_nodes": ["primary_az", "primary_server", "primary_db", "primary_storage"],
        "degraded_nodes": ["load_balancer"],
    },
    "backup_restoration_failure": {
        "id": "backup_restoration_failure",
        "name": "Backup Restoration Failure",
        "category": "Recovery Pipeline",
        "severity": "critical",
        "blast_radius": "Primary backup chain & recovery staging vault",
        "description": (
            "Simulated corrupted incremental backup link discovered mid-outage, "
            "forcing fallback to an older full backup or secondary DR replica."
        ),
        "rto_multiplier": 1.65,
        "rpo_multiplier": 2.10,
        "backup_dependency_weight": 1.25,
        "requires_immutable_backups": False,
        "downtime_cost_per_min_usd": 1180.0,
        "affected_nodes": ["backup_vault", "primary_db"],
        "degraded_nodes": ["primary_storage", "dr_database"],
    },
    "ransomware_disruption": {
        "id": "ransomware_disruption",
        "name": "Simulated Ransomware-Related Service Disruption",
        "category": "Cyber-Resilience",
        "severity": "critical",
        "blast_radius": "Primary compute, databases, storage & non-immutable backups",
        "description": (
            "Purely defensive continuity simulation: primary workloads and mutable "
            "local snapshots are unavailable, requiring clean-room recovery from "
            "immutable off-site vaults."
        ),
        "rto_multiplier": 1.85,
        "rpo_multiplier": 1.90,
        "backup_dependency_weight": 1.35,
        "requires_immutable_backups": True,
        "downtime_cost_per_min_usd": 1750.0,
        "affected_nodes": ["primary_server", "primary_db", "primary_storage"],
        "degraded_nodes": ["primary_az", "backup_vault", "load_balancer"],
    },
}

# ---------------------------------------------------------------------------
# 6 Recovery Strategies with Explicit Assumptions & Realistic Trade-Offs
# ---------------------------------------------------------------------------
RECOVERY_STRATEGIES: dict[str, dict[str, Any]] = {
    "backup_and_restore": {
        "id": "backup_and_restore",
        "name": "Backup & Restore",
        "short_label": "Backup & Restore",
        "tier": "Cold",
        "base_detection_min": 8.0,
        "base_activation_min": 42.0,
        "base_failover_min": 35.0,
        "base_sync_restore_min": 68.0,
        "base_verify_min": 22.0,
        "base_failback_min": 45.0,
        "base_rpo_min": 120.0,
        "infra_cost_multiplier": 0.14,
        "base_restored_pct": 88.0,
        "standby_ready_state": "offline",
        "assumptions": [
            "Infrastructure in the DR site is provisioned from IaC after failure detection.",
            "Recovery speed depends directly on backup volume throughput and intact chains.",
            "Lowest steady-state DR spend (~14% of primary fleet cost), highest RTO/RPO.",
        ],
    },
    "pilot_light": {
        "id": "pilot_light",
        "name": "Pilot Light",
        "short_label": "Pilot Light",
        "tier": "Minimal Core",
        "base_detection_min": 5.0,
        "base_activation_min": 20.0,
        "base_failover_min": 16.0,
        "base_sync_restore_min": 24.0,
        "base_verify_min": 12.0,
        "base_failback_min": 32.0,
        "base_rpo_min": 30.0,
        "infra_cost_multiplier": 0.28,
        "base_restored_pct": 94.0,
        "standby_ready_state": "degraded",
        "assumptions": [
            "Core databases replicate continuously to DR while compute instances remain stopped.",
            "Compute tier boots from pre-baked images during recovery initiation.",
            "Balances low idle cost (~28% of primary spend) with sub-hour technical failover.",
        ],
    },
    "warm_standby": {
        "id": "warm_standby",
        "name": "Warm Standby",
        "short_label": "Warm Standby",
        "tier": "Scaled-Down Live",
        "base_detection_min": 3.5,
        "base_activation_min": 9.0,
        "base_failover_min": 8.5,
        "base_sync_restore_min": 12.0,
        "base_verify_min": 8.0,
        "base_failback_min": 22.0,
        "base_rpo_min": 10.0,
        "infra_cost_multiplier": 0.52,
        "base_restored_pct": 97.5,
        "standby_ready_state": "healthy",
        "assumptions": [
            "A scaled-down copy of production runs continuously in the secondary region.",
            "Auto-scaling expands capacity upon failover trigger; minimal data lag.",
            "Moderate DR infrastructure cost (~52% of primary monthly spend).",
        ],
    },
    "hot_standby": {
        "id": "hot_standby",
        "name": "Hot Standby",
        "short_label": "Hot Standby",
        "tier": "Full-Scale Mirror",
        "base_detection_min": 2.0,
        "base_activation_min": 3.0,
        "base_failover_min": 4.0,
        "base_sync_restore_min": 5.0,
        "base_verify_min": 5.0,
        "base_failback_min": 16.0,
        "base_rpo_min": 2.5,
        "infra_cost_multiplier": 0.85,
        "base_restored_pct": 99.2,
        "standby_ready_state": "healthy",
        "assumptions": [
            "Full-capacity passive mirror stays continuously synchronized in DR region.",
            "No scale-out wait during cutover; DNS/load-balancer flip completes rapidly.",
            "High ongoing cost (~85% of primary spend) for tight enterprise RTO/RPO.",
        ],
    },
    "active_passive": {
        "id": "active_passive",
        "name": "Active-Passive Redundancy",
        "short_label": "Active-Passive",
        "tier": "HA Failover Pair",
        "base_detection_min": 2.5,
        "base_activation_min": 5.5,
        "base_failover_min": 5.5,
        "base_sync_restore_min": 7.5,
        "base_verify_min": 6.0,
        "base_failback_min": 18.0,
        "base_rpo_min": 5.0,
        "infra_cost_multiplier": 0.72,
        "base_restored_pct": 98.5,
        "standby_ready_state": "healthy",
        "assumptions": [
            "Primary handles 100% of traffic while a synchronized passive peer monitors health.",
            "Health-check quorum triggers automatic or operator-approved promotion.",
            "Strong cost/speed balance (~72% of primary spend) with predictable failback.",
        ],
    },
    "active_active": {
        "id": "active_active",
        "name": "Active-Active Redundancy",
        "short_label": "Active-Active",
        "tier": "Multi-Site Live",
        "base_detection_min": 1.0,
        "base_activation_min": 1.0,
        "base_failover_min": 1.5,
        "base_sync_restore_min": 2.5,
        "base_verify_min": 3.0,
        "base_failback_min": 10.0,
        "base_rpo_min": 0.5,
        "infra_cost_multiplier": 1.12,
        "base_restored_pct": 100.0,
        "standby_ready_state": "healthy",
        "assumptions": [
            "Both primary and secondary sites actively serve traffic behind global load balancing.",
            "Infrastructure outages redistribute traffic nearly instantaneously.",
            "Logical DB corruption or ransomware still requires point-in-time immutable rollback.",
        ],
    },
}

# ---------------------------------------------------------------------------
# 4 Virtual Disaster Recovery Exercises (100% Virtual & Educational)
# ---------------------------------------------------------------------------
DR_EXERCISES: dict[str, dict[str, Any]] = {
    "tabletop": {
        "id": "tabletop",
        "name": "Tabletop Exercise",
        "disruption_level": "Zero (Discussion-Based)",
        "recommended_cadence": "Quarterly",
        "duration_minutes": 60,
        "description": (
            "Structured virtual leadership and SRE role-play reviewing escalation trees, "
            "communication plans, and RTO/RPO decision thresholds without touching systems."
        ),
        "objectives": [
            "Verify incident commander roles and escalation paths.",
            "Validate alignment between technical RTO targets and business MTPD limits.",
            "Identify Unknown recovery evidence and missing service runbooks.",
        ],
    },
    "walkthrough": {
        "id": "walkthrough",
        "name": "Technical Walkthrough",
        "disruption_level": "Zero (Procedure Verification)",
        "recommended_cadence": "Semi-Annual",
        "duration_minutes": 90,
        "description": (
            "Step-by-step virtual inspection of failover runbooks, DNS cutover commands, "
            "backup chain dependencies, and IAM break-glass credentials."
        ),
        "objectives": [
            "Trace upstream dependency order (Identity -> Database -> Applications).",
            "Audit backup chain integrity and checksum verification coverage.",
            "Confirm failover automation scripts match current cloud topology.",
        ],
    },
    "parallel": {
        "id": "parallel",
        "name": "Parallel Testing",
        "disruption_level": "Virtual Isolated Sandbox",
        "recommended_cadence": "Semi-Annual",
        "duration_minutes": 150,
        "description": (
            "Virtual simulation of activating DR compute and restoring backups into an "
            "isolated parallel environment while the synthetic primary continues serving traffic."
        ),
        "objectives": [
            "Measure real sandbox restoration speed against service RTO targets.",
            "Verify decrypted data consistency and backup immutability coverage.",
            "Validate secondary load balancer health checks without user cutover.",
        ],
    },
    "full_interruption": {
        "id": "full_interruption",
        "name": "Full Interruption Testing (Virtual)",
        "disruption_level": "100% Virtual Simulation Only",
        "recommended_cadence": "Annual",
        "duration_minutes": 240,
        "description": (
            "Strictly virtual end-to-end cutover and failback drill modeling full primary "
            "shutdown, DR traffic promotion, integrity audit, and controlled failback."
        ),
        "objectives": [
            "Stress-test failover sequencing and automatic vs. manual cutover latency.",
            "Measure data synchronization delta during primary restoration and failback.",
            "Surface hidden single points of failure under full regional load.",
        ],
    },
}

DR_SIMULATION_DISCLAIMER = (
    "All disaster scenarios, failover sequences, downtime costs, and exercises are "
    "100% virtual simulations executed exclusively on OBSCURA synthetic datasets. "
    "No live cloud services or infrastructure are interrupted."
)


def get_dr_catalog(
    *,
    scenario_slug: str,
    scenario_name: str,
    profiles: list[dict[str, Any]],
    backup_summary: dict[str, Any],
    recovery_eval: dict[str, Any],
) -> dict[str, Any]:
    """Return predefined disasters, recovery strategies, exercises, and scenario context."""
    spof_count = sum(1 for p in profiles if p["is_single_point_of_failure"])
    monthly_fleet_cost = round(sum(float(p["monthly_cost_usd"]) for p in profiles), 2)
    return {
        "scenario_slug": scenario_slug,
        "scenario_name": scenario_name,
        "disasters": list(DISASTER_SCENARIOS.values()),
        "strategies": list(RECOVERY_STRATEGIES.values()),
        "exercises": list(DR_EXERCISES.values()),
        "baseline_context": {
            "total_resources": len(profiles),
            "single_points_of_failure": spof_count,
            "monthly_fleet_cost_usd": monthly_fleet_cost,
            "backup_coverage_pct": backup_summary["backup_coverage_pct"],
            "broken_backup_chains": backup_summary["broken_chains"],
            "immutability_coverage_pct": backup_summary["separate_controls"][
                "immutability_coverage_pct"
            ],
            "restoration_testing_coverage_pct": backup_summary["separate_controls"][
                "restoration_testing_coverage_pct"
            ],
            "total_services": recovery_eval["summary"]["total_services"],
            "unknown_evidence_services": recovery_eval["summary"]["unknown_evidence_services"],
        },
        "virtual_disclaimer": DR_SIMULATION_DISCLAIMER,
    }


def _build_topology_nodes(
    *,
    profiles: list[dict[str, Any]],
    backup_summary: dict[str, Any],
    state_map: dict[str, str],
) -> list[dict[str, Any]]:
    """Build color-coded infrastructure nodes with scenario counts and operational state."""
    compute_cnt = sum(
        1 for p in profiles if p["resource_type"] in {"virtual_machine", "application"}
    )
    db_cnt = sum(1 for p in profiles if p["resource_type"] == "managed_database")
    storage_cnt = sum(1 for p in profiles if p["resource_type"] == "storage_bucket")
    lb_cnt = sum(1 for p in profiles if p["load_balanced"])
    dr_replicas = sum(1 for p in profiles if p["multi_zone"] or p["multi_region"])
    spof_cnt = sum(1 for p in profiles if p["is_single_point_of_failure"])

    node_specs = [
        (
            "load_balancer",
            "Global Load Balancer",
            "Traffic & DNS Routing",
            f"{lb_cnt} load-balanced endpoints",
            "edge",
        ),
        (
            "primary_az",
            "Primary Availability Zone",
            "Region-A / Zone-a",
            f"{len(profiles)} total synthetic assets",
            "primary",
        ),
        (
            "primary_server",
            "Primary Servers",
            "Compute & Applications",
            f"{compute_cnt} compute/app workloads ({spof_cnt} SPOFs)",
            "primary",
        ),
        (
            "primary_db",
            "Primary Databases",
            "Managed Relational Tier",
            f"{db_cnt} managed databases",
            "primary",
        ),
        (
            "primary_storage",
            "Primary Storage",
            "Object & Block Volumes",
            f"{storage_cnt} storage buckets",
            "primary",
        ),
        (
            "backup_vault",
            "Backup Storage Vault",
            "Off-Site & Immutable Vault",
            (
                f"{backup_summary['verified_restorable_jobs']} verified · "
                f"{backup_summary['broken_chains']} broken chains"
            ),
            "backup",
        ),
        (
            "secondary_az",
            "Secondary Servers (AZ-b)",
            "Standby / Failover Compute",
            f"{dr_replicas} multi-zone/region replicas",
            "dr",
        ),
        (
            "dr_database",
            "DR Recovery Database",
            "Replicated / Restored DB",
            f"{backup_summary['separate_controls']['immutability_coverage_pct']}% immutable",
            "dr",
        ),
        (
            "dr_site",
            "Disaster Recovery Site",
            "Secondary Cloud Region",
            "Isolated DR failover target",
            "dr",
        ),
    ]

    return [
        {
            "id": nid,
            "label": label,
            "subtitle": subtitle,
            "metric_summary": metric,
            "zone_group": zone,
            "state": state_map.get(nid, "healthy"),
        }
        for nid, label, subtitle, metric, zone in node_specs
    ]


def _build_topology_edges(phase_key: str, disaster_id: str) -> list[dict[str, Any]]:
    """Build animated resource dependency, traffic redirection, backup, and failback edges."""
    primary_down = phase_key in {
        "disaster_occurrence",
        "incident_detection",
        "recovery_initiation",
    }
    failover_active = phase_key in {
        "failover_completion",
        "service_restoration",
        "data_integrity_verification",
    }
    failback_done = phase_key == "controlled_failback"
    restoring_from_bkp = phase_key in {"recovery_initiation", "service_restoration"}
    bkp_impaired = disaster_id == "backup_restoration_failure" and phase_key in {
        "disaster_occurrence",
        "incident_detection",
    }

    return [
        {
            "id": "e-lb-primary",
            "source": "load_balancer",
            "target": "primary_server",
            "label": "Primary Traffic",
            "status": (
                "failed"
                if primary_down or failover_active
                else ("restored" if failback_done else "normal")
            ),
            "animated": failback_done,
        },
        {
            "id": "e-lb-secondary",
            "source": "load_balancer",
            "target": "secondary_az",
            "label": "Failover Traffic Redirect",
            "status": (
                "redirected"
                if failover_active
                else ("syncing" if phase_key == "recovery_initiation" else "normal")
            ),
            "animated": failover_active or phase_key == "recovery_initiation",
        },
        {
            "id": "e-srv-db",
            "source": "primary_server",
            "target": "primary_db",
            "label": "App -> DB Dependency",
            "status": "failed" if primary_down else ("restored" if failback_done else "normal"),
            "animated": failback_done,
        },
        {
            "id": "e-srv-storage",
            "source": "primary_server",
            "target": "primary_storage",
            "label": "App -> Storage",
            "status": "failed" if primary_down else ("restored" if failback_done else "normal"),
            "animated": False,
        },
        {
            "id": "e-db-bkp",
            "source": "primary_db",
            "target": "backup_vault",
            "label": "Backup Replication",
            "status": "failed" if bkp_impaired else ("syncing" if restoring_from_bkp else "normal"),
            "animated": restoring_from_bkp,
        },
        {
            "id": "e-bkp-drdb",
            "source": "backup_vault",
            "target": "dr_database",
            "label": "Backup Restore Stream",
            "status": (
                "failed"
                if bkp_impaired
                else (
                    "syncing"
                    if restoring_from_bkp
                    else ("restored" if failover_active else "normal")
                )
            ),
            "animated": restoring_from_bkp or phase_key == "data_integrity_verification",
        },
        {
            "id": "e-sec-drdb",
            "source": "secondary_az",
            "target": "dr_database",
            "label": "DR App -> DR DB",
            "status": "redirected" if failover_active else "normal",
            "animated": failover_active,
        },
        {
            "id": "e-dr-site",
            "source": "dr_database",
            "target": "dr_site",
            "label": "DR Site Hosting",
            "status": "redirected" if failover_active else "normal",
            "animated": failover_active,
        },
        {
            "id": "e-failback-sync",
            "source": "dr_database",
            "target": "primary_db",
            "label": "Controlled Failback Sync",
            "status": "restored"
            if failback_done
            else ("syncing" if phase_key == "data_integrity_verification" else "normal"),
            "animated": failback_done or phase_key == "data_integrity_verification",
        },
    ]


def simulate_disaster_recovery(
    *,
    scenario_slug: str,
    scenario_name: str,
    profiles: list[dict[str, Any]],
    backup_summary: dict[str, Any],
    recovery_eval: dict[str, Any],
    disaster_type: str,
    recovery_strategy: str,
    failover_mode: str = "automatic",
) -> dict[str, Any]:
    """
    Execute an isolated, deterministic Disaster Recovery & Failover simulation
    derived from the active scenario's real synthetic resources, backups, and business services.
    """
    if disaster_type not in DISASTER_SCENARIOS:
        raise ValueError(f"Unknown disaster scenario: '{disaster_type}'")
    if recovery_strategy not in RECOVERY_STRATEGIES:
        raise ValueError(f"Unknown recovery strategy: '{recovery_strategy}'")
    if failover_mode not in {"automatic", "manual"}:
        raise ValueError("failover_mode must be 'automatic' or 'manual'.")

    disaster = DISASTER_SCENARIOS[disaster_type]
    strategy = RECOVERY_STRATEGIES[recovery_strategy]

    total_profiles = max(1, len(profiles))
    spof_ratio = sum(1 for p in profiles if p["is_single_point_of_failure"]) / total_profiles
    broken_chains = int(backup_summary["broken_chains"])
    total_jobs = max(1, int(backup_summary["total_backup_jobs"]))
    broken_ratio = broken_chains / total_jobs
    imm_pct = float(backup_summary["separate_controls"]["immutability_coverage_pct"])
    restore_test_pct = float(
        backup_summary["separate_controls"]["restoration_testing_coverage_pct"]
    )
    monthly_fleet_cost = sum(float(p["monthly_cost_usd"]) for p in profiles)

    # Penalties grounded in actual scenario resilience posture
    manual_detect_overhead = 9.0 if failover_mode == "manual" else 0.0
    manual_cutover_overhead = 12.0 if failover_mode == "manual" else 0.0
    spof_time_factor = 1.0 + spof_ratio * 0.45

    # Backup dependency impact (broken chains + untested restorations slow recovery)
    bkp_weight = float(disaster["backup_dependency_weight"])
    chain_penalty_min = round(broken_ratio * 45.0 * bkp_weight, 1)
    untested_penalty_min = round(((100.0 - restore_test_pct) / 100.0) * 18.0 * bkp_weight, 1)

    # Ransomware / logical corruption penalty even for active-active if immutability is weak
    immutable_penalty_min = 0.0
    immutable_rpo_penalty_min = 0.0
    if disaster["requires_immutable_backups"]:
        imm_gap = max(0.0, (100.0 - imm_pct) / 100.0)
        immutable_penalty_min = round(imm_gap * 55.0, 1)
        immutable_rpo_penalty_min = round(imm_gap * 95.0, 1)

    # Logical corruption requires point-in-time rollback even in active-active
    logical_rollback_rto = (
        18.0
        if (
            disaster_type in {"database_corruption", "ransomware_disruption"}
            and recovery_strategy == "active_active"
        )
        else 0.0
    )
    logical_rollback_rpo = (
        8.0
        if (
            disaster_type in {"database_corruption", "ransomware_disruption"}
            and recovery_strategy == "active_active"
        )
        else 0.0
    )

    rto_mult = float(disaster["rto_multiplier"]) * spof_time_factor
    rpo_mult = float(disaster["rpo_multiplier"])

    t_detect = round(strategy["base_detection_min"] + manual_detect_overhead, 1)
    t_activate = round(strategy["base_activation_min"] * rto_mult + chain_penalty_min * 0.4, 1)
    t_failover = round(strategy["base_failover_min"] * rto_mult + manual_cutover_overhead, 1)
    t_restore = round(
        strategy["base_sync_restore_min"] * rto_mult
        + chain_penalty_min * 0.6
        + untested_penalty_min
        + immutable_penalty_min
        + logical_rollback_rto,
        1,
    )
    t_verify = round(strategy["base_verify_min"] * (1.0 + broken_ratio * 0.6), 1)
    t_failback = round(strategy["base_failback_min"] * (1.0 + spof_ratio * 0.25), 1)

    # Cumulative timestamps along the 7-stage chronological timeline
    ts_0 = 0.0
    ts_1 = round(ts_0 + t_detect, 1)
    ts_2 = round(ts_1 + t_activate, 1)
    ts_3 = round(ts_2 + t_failover, 1)
    ts_4 = round(ts_3 + t_restore, 1)  # Service Restoration = Effective Simulated RTO!
    ts_5 = round(ts_4 + t_verify, 1)
    ts_6 = round(ts_5 + t_failback, 1)

    effective_rto_min = ts_4
    effective_rpo_min = round(
        max(
            0.5,
            strategy["base_rpo_min"] * rpo_mult
            + broken_ratio * 60.0 * bkp_weight
            + immutable_rpo_penalty_min
            + logical_rollback_rpo,
        ),
        1,
    )

    # Build operational node states for each of the 7 chronological phases
    affected = set(disaster["affected_nodes"])
    degraded = set(disaster["degraded_nodes"])
    standby_init = str(strategy["standby_ready_state"])

    def _phase_states(phase_idx: int) -> dict[str, str]:
        states = {
            "load_balancer": "healthy",
            "primary_az": "healthy",
            "primary_server": "healthy",
            "primary_db": "healthy",
            "primary_storage": "healthy",
            "backup_vault": "healthy",
            "secondary_az": standby_init,
            "dr_database": standby_init,
            "dr_site": "healthy" if standby_init != "offline" else "degraded",
        }
        if phase_idx == 0:  # Disaster occurrence
            for n in affected:
                states[n] = "offline"
            for n in degraded:
                states[n] = "degraded"
        elif phase_idx == 1:  # Incident detection
            for n in affected:
                states[n] = "offline"
            for n in degraded:
                states[n] = "degraded"
            states["load_balancer"] = "degraded"
        elif phase_idx == 2:  # Recovery initiation & secondary activation
            for n in affected:
                states[n] = "offline"
            states["secondary_az"] = "recovering"
            states["dr_database"] = "recovering"
            states["dr_site"] = "recovering"
            if "backup_vault" in affected or "backup_vault" in degraded:
                states["backup_vault"] = "recovering"
        elif phase_idx == 3:  # Failover completion & traffic redirection
            for n in affected:
                states[n] = "offline"
            states["load_balancer"] = "restored"
            states["secondary_az"] = "restored"
            states["dr_database"] = "recovering"
            states["dr_site"] = "restored"
            states["backup_vault"] = "healthy"
        elif phase_idx == 4:  # Service restoration
            for n in affected:
                states[n] = "recovering"
            states["load_balancer"] = "restored"
            states["secondary_az"] = "restored"
            states["dr_database"] = "restored"
            states["dr_site"] = "restored"
            states["backup_vault"] = "healthy"
        elif phase_idx == 5:  # Data integrity verification
            for n in affected:
                states[n] = "recovering"
            states["load_balancer"] = "restored"
            states["secondary_az"] = "restored"
            states["dr_database"] = "restored"
            states["dr_site"] = "restored"
            states["backup_vault"] = "healthy"
        else:  # Controlled failback / full operational recovery
            for k in states:
                states[k] = "restored" if k in affected or k in degraded else "healthy"
            states["secondary_az"] = "healthy"
            states["dr_database"] = "healthy"
            states["dr_site"] = "healthy"
        return states

    stage_specs = [
        (
            "disaster_occurrence",
            "Disaster Occurrence",
            ts_0,
            0.0,
            "Failure Event",
            f"{disaster['name']} strikes {disaster['blast_radius']}.",
        ),
        (
            "incident_detection",
            "Incident Detection",
            ts_1,
            t_detect,
            "Detection",
            (
                "Automated synthetic health probes trigger failover alerts."
                if failover_mode == "automatic"
                else "Alerts routed to on-call responders for manual triage and approval."
            ),
        ),
        (
            "recovery_initiation",
            "Secondary Resource Activation",
            ts_2,
            t_activate,
            "Failover",
            f"Activating {strategy['name']} standby compute, DR database, and recovery vault.",
        ),
        (
            "failover_completion",
            "Traffic Redirection & Failover Completion",
            ts_3,
            t_failover,
            "Failover",
            "Global load balancer drains failed primary endpoints and shifts traffic to DR site.",
        ),
        (
            "service_restoration",
            "Data Sync & Service Restoration",
            ts_4,
            t_restore,
            "Restoration",
            (
                f"Business services restored after {effective_rto_min:.1f}m "
                f"(est. data loss window: {effective_rpo_min:.1f}m)."
            ),
        ),
        (
            "data_integrity_verification",
            "Data Integrity Verification",
            ts_5,
            t_verify,
            "Validation",
            "Checksum validation, transaction log reconciliation, and smoke tests complete.",
        ),
        (
            "controlled_failback",
            "Primary Restoration & Controlled Failback",
            ts_6,
            t_failback,
            "Failback",
            "Primary resources rebuilt, resynchronized from DR site, and traffic returned cleanly.",
        ),
    ]

    timeline = []
    for idx, (key, title, elapsed_min, step_min, phase_tag, summary) in enumerate(stage_specs):
        timeline.append(
            {
                "step_index": idx,
                "phase_key": key,
                "title": title,
                "phase_tag": phase_tag,
                "elapsed_minutes": elapsed_min,
                "step_duration_minutes": step_min,
                "summary": summary,
                "nodes": _build_topology_nodes(
                    profiles=profiles,
                    backup_summary=backup_summary,
                    state_map=_phase_states(idx),
                ),
                "edges": _build_topology_edges(key, disaster_type),
            }
        )

    # Evaluate all 7 fictional business services against their configured RTO & RPO targets
    services = recovery_eval["services"]
    service_outcomes: list[dict[str, Any]] = []
    rto_met = 0
    rpo_met = 0
    for svc in services:
        # Priority 1 services recover slightly faster than lower-priority tiers
        prio_factor = 0.85 + (int(svc["recovery_priority"]) - 1) * 0.05
        svc_rto = round(effective_rto_min * prio_factor, 1)
        svc_rpo = round(effective_rpo_min * (0.9 + (int(svc["recovery_priority"]) - 1) * 0.04), 1)
        t_rto = float(svc["target_rto_minutes"])
        t_rpo = float(svc["target_rpo_minutes"])
        mtpd = float(svc["mtpd_minutes"])

        meets_rto = svc_rto <= t_rto
        meets_rpo = svc_rpo <= t_rpo
        exceeds_mtpd = svc_rto > mtpd
        if meets_rto:
            rto_met += 1
        if meets_rpo:
            rpo_met += 1

        service_outcomes.append(
            {
                "service_uid": svc["service_uid"],
                "name": svc["name"],
                "business_criticality": svc["business_criticality"],
                "recovery_priority": svc["recovery_priority"],
                "target_rto_minutes": t_rto,
                "simulated_rto_minutes": svc_rto,
                "rto_compliant": meets_rto,
                "target_rpo_minutes": t_rpo,
                "simulated_rpo_minutes": svc_rpo,
                "rpo_compliant": meets_rpo,
                "mtpd_minutes": mtpd,
                "exceeds_mtpd": exceeds_mtpd,
            }
        )

    n_svc = max(1, len(service_outcomes))
    rto_compliance_pct = round((rto_met / n_svc) * 100.0, 1)
    rpo_compliance_pct = round((rpo_met / n_svc) * 100.0, 1)

    # Services restored percentage penalized if backup chains are broken or immutability missing
    restored_penalty = broken_ratio * 12.0 * bkp_weight + (
        (100.0 - imm_pct) * 0.14 if disaster["requires_immutable_backups"] else 0.0
    )
    services_restored_pct = round(
        max(45.0, min(100.0, float(strategy["base_restored_pct"]) - restored_penalty)),
        1,
    )

    downtime_cost_usd = round(
        effective_rto_min * float(disaster["downtime_cost_per_min_usd"]),
        2,
    )
    monthly_dr_infra_cost_usd = round(
        monthly_fleet_cost * float(strategy["infra_cost_multiplier"]),
        2,
    )

    # Remaining operational risk (0-100, lower is better)
    rto_gap_risk = (100.0 - rto_compliance_pct) * 0.35
    rpo_gap_risk = (100.0 - rpo_compliance_pct) * 0.30
    unrestored_risk = (100.0 - services_restored_pct) * 1.2
    spof_risk = spof_ratio * 25.0
    remaining_operational_risk = round(
        max(5.0, min(98.0, rto_gap_risk + rpo_gap_risk + unrestored_risk + spof_risk)),
        1,
    )

    return {
        "scenario_slug": scenario_slug,
        "scenario_name": scenario_name,
        "disaster": disaster,
        "strategy": strategy,
        "failover_mode": failover_mode,
        "metrics": {
            "simulated_recovery_minutes": effective_rto_min,
            "full_failback_minutes": ts_6,
            "estimated_data_loss_minutes": effective_rpo_min,
            "estimated_downtime_cost_usd": downtime_cost_usd,
            "monthly_dr_infrastructure_cost_usd": monthly_dr_infra_cost_usd,
            "services_restored_pct": services_restored_pct,
            "rto_compliance_pct": rto_compliance_pct,
            "rpo_compliance_pct": rpo_compliance_pct,
            "remaining_operational_risk": remaining_operational_risk,
            "backup_chain_penalty_minutes": chain_penalty_min,
            "immutability_penalty_minutes": immutable_penalty_min,
        },
        "service_outcomes": service_outcomes,
        "timeline": timeline,
        "assumptions": list(strategy["assumptions"])
        + [
            (
                f"Failover mode '{failover_mode}' adds "
                f"{manual_detect_overhead + manual_cutover_overhead:.0f}m coordination latency."
            ),
            (
                f"Scenario baseline has {broken_chains} broken backup chain(s) "
                f"and {imm_pct:.1f}% immutability coverage."
            ),
            "Downtime cost uses a linear synthetic $/minute rate for educational comparison.",
        ],
        "reversible_notice": DR_SIMULATION_DISCLAIMER,
    }


def compare_recovery_strategies(
    *,
    scenario_slug: str,
    scenario_name: str,
    profiles: list[dict[str, Any]],
    backup_summary: dict[str, Any],
    recovery_eval: dict[str, Any],
    disaster_type: str,
    failover_mode: str = "automatic",
) -> dict[str, Any]:
    """Compare all 6 recovery strategies under identical starting conditions."""
    if disaster_type not in DISASTER_SCENARIOS:
        raise ValueError(f"Unknown disaster scenario: '{disaster_type}'")

    rows: list[dict[str, Any]] = []
    for strat_id in RECOVERY_STRATEGIES:
        sim = simulate_disaster_recovery(
            scenario_slug=scenario_slug,
            scenario_name=scenario_name,
            profiles=profiles,
            backup_summary=backup_summary,
            recovery_eval=recovery_eval,
            disaster_type=disaster_type,
            recovery_strategy=strat_id,
            failover_mode=failover_mode,
        )
        m = sim["metrics"]
        rows.append(
            {
                "strategy_id": strat_id,
                "strategy_name": RECOVERY_STRATEGIES[strat_id]["name"],
                "short_label": RECOVERY_STRATEGIES[strat_id]["short_label"],
                "tier": RECOVERY_STRATEGIES[strat_id]["tier"],
                "recovery_duration_minutes": m["simulated_recovery_minutes"],
                "full_failback_minutes": m["full_failback_minutes"],
                "estimated_data_loss_minutes": m["estimated_data_loss_minutes"],
                "estimated_downtime_cost_usd": m["estimated_downtime_cost_usd"],
                "monthly_infrastructure_cost_usd": m["monthly_dr_infrastructure_cost_usd"],
                "total_first_incident_cost_usd": round(
                    m["estimated_downtime_cost_usd"] + m["monthly_dr_infrastructure_cost_usd"],
                    2,
                ),
                "services_restored_pct": m["services_restored_pct"],
                "rto_compliance_pct": m["rto_compliance_pct"],
                "rpo_compliance_pct": m["rpo_compliance_pct"],
                "remaining_operational_risk": m["remaining_operational_risk"],
            }
        )

    fastest = min(rows, key=lambda r: r["recovery_duration_minutes"])
    most_cost_balanced = min(rows, key=lambda r: r["total_first_incident_cost_usd"])
    highest_compliance = max(
        rows,
        key=lambda r: (
            r["rto_compliance_pct"] + r["rpo_compliance_pct"],
            -r["monthly_infrastructure_cost_usd"],
        ),
    )

    recommendations = [
        {
            "angle": "Lowest Recovery Time & Data Loss",
            "strategy": fastest["strategy_name"],
            "rationale": (
                f"Achieves {fastest['recovery_duration_minutes']}m recovery and "
                f"{fastest['estimated_data_loss_minutes']}m data loss for "
                f"{DISASTER_SCENARIOS[disaster_type]['name']}, at "
                f"${fastest['monthly_infrastructure_cost_usd']:,.0f}/mo DR infrastructure spend."
            ),
        },
        {
            "angle": "Best Combined Incident + Monthly Cost Balance",
            "strategy": most_cost_balanced["strategy_name"],
            "rationale": (
                f"Minimizes combined single-incident downtime + monthly standby cost at "
                f"${most_cost_balanced['total_first_incident_cost_usd']:,.0f} "
                f"with {most_cost_balanced['rto_compliance_pct']}% RTO compliance."
            ),
        },
        {
            "angle": "Highest RTO/RPO Compliance per Dollar",
            "strategy": highest_compliance["strategy_name"],
            "rationale": (
                f"Delivers {highest_compliance['rto_compliance_pct']}% RTO and "
                f"{highest_compliance['rpo_compliance_pct']}% RPO compliance while reducing "
                f"remaining operational risk to "
                f"{highest_compliance['remaining_operational_risk']}/100."
            ),
        },
    ]

    return {
        "scenario_slug": scenario_slug,
        "scenario_name": scenario_name,
        "disaster": DISASTER_SCENARIOS[disaster_type],
        "failover_mode": failover_mode,
        "comparisons": rows,
        "recommendations": recommendations,
        "virtual_disclaimer": DR_SIMULATION_DISCLAIMER,
    }


def run_virtual_dr_exercise(
    *,
    scenario_slug: str,
    scenario_name: str,
    profiles: list[dict[str, Any]],
    backup_summary: dict[str, Any],
    recovery_eval: dict[str, Any],
    exercise_type: str,
    disaster_type: str,
    recovery_strategy: str,
) -> dict[str, Any]:
    """
    Execute an educational virtual DR exercise grounded in actual scenario resilience metrics.
    """
    if exercise_type not in DR_EXERCISES:
        raise ValueError(f"Unknown virtual DR exercise type: '{exercise_type}'")
    if disaster_type not in DISASTER_SCENARIOS:
        raise ValueError(f"Unknown disaster scenario: '{disaster_type}'")
    if recovery_strategy not in RECOVERY_STRATEGIES:
        raise ValueError(f"Unknown recovery strategy: '{recovery_strategy}'")

    ex = DR_EXERCISES[exercise_type]
    sim = simulate_disaster_recovery(
        scenario_slug=scenario_slug,
        scenario_name=scenario_name,
        profiles=profiles,
        backup_summary=backup_summary,
        recovery_eval=recovery_eval,
        disaster_type=disaster_type,
        recovery_strategy=recovery_strategy,
        failover_mode="automatic"
        if exercise_type in {"parallel", "full_interruption"}
        else "manual",
    )

    spof_cnt = sum(1 for p in profiles if p["is_single_point_of_failure"])
    broken_chains = int(backup_summary["broken_chains"])
    imm_pct = float(backup_summary["separate_controls"]["immutability_coverage_pct"])
    restore_test_pct = float(
        backup_summary["separate_controls"]["restoration_testing_coverage_pct"]
    )
    unknown_svcs = int(recovery_eval["summary"]["unknown_evidence_services"])
    rto_pct = float(sim["metrics"]["rto_compliance_pct"])
    rpo_pct = float(sim["metrics"]["rpo_compliance_pct"])

    checkpoints = [
        {
            "id": "cp-evidence",
            "title": "Service Recovery Evidence & Runbook Completeness",
            "status": "pass" if unknown_svcs == 0 else "warning",
            "finding": (
                "All 7 fictional business services have verified drill telemetry."
                if unknown_svcs == 0
                else f"{unknown_svcs} business service(s) currently have Unknown recovery evidence."
            ),
            "action": "Run sandbox restoration drills for services marked Unknown before audit.",
        },
        {
            "id": "cp-chains",
            "title": "Backup Chain Integrity & Restoration Testing",
            "status": "pass"
            if (broken_chains == 0 and restore_test_pct >= 75.0)
            else ("warning" if broken_chains <= 5 else "fail"),
            "finding": (
                f"{broken_chains} broken backup chain(s); "
                f"{restore_test_pct:.1f}% restoration test coverage."
            ),
            "action": "Repair broken incremental ancestors and schedule sandbox restores.",
        },
        {
            "id": "cp-immutability",
            "title": "Ransomware & Tamper Resistance (Immutability)",
            "status": "pass" if imm_pct >= 75.0 else ("warning" if imm_pct >= 40.0 else "fail"),
            "finding": (
                f"{imm_pct:.1f}% of protected assets have immutable (WORM) off-site backups."
            ),
            "action": "Enable Object Lock / immutable vault policies on all critical data stores.",
        },
        {
            "id": "cp-spof",
            "title": "Single Points of Failure & Failover Readiness",
            "status": "pass" if spof_cnt == 0 else ("warning" if spof_cnt <= 25 else "fail"),
            "finding": (
                f"{spof_cnt} active critical/high single point(s) of failure detected in fleet."
            ),
            "action": "Migrate critical SPOFs to multi-zone or active-passive failover pairs.",
        },
        {
            "id": "cp-rto-rpo",
            "title": f"Simulated {RECOVERY_STRATEGIES[recovery_strategy]['name']} Target Alignment",
            "status": "pass"
            if (rto_pct >= 80.0 and rpo_pct >= 80.0)
            else ("warning" if rto_pct >= 50.0 else "fail"),
            "finding": (
                f"Simulated {sim['metrics']['simulated_recovery_minutes']}m RTO "
                f"({rto_pct}% compliant) and {sim['metrics']['estimated_data_loss_minutes']}m "
                f"RPO ({rpo_pct}% compliant)."
            ),
            "action": "Upgrade critical tiers to Warm/Hot Standby or tighten replication.",
        },
    ]

    score_map = {"pass": 100.0, "warning": 60.0, "fail": 20.0}
    readiness_score = round(
        sum(score_map[c["status"]] for c in checkpoints) / len(checkpoints),
        1,
    )
    grade = (
        "Exercise Passed"
        if readiness_score >= 80.0
        else (
            "Passed with Remediation Items" if readiness_score >= 55.0 else "Remediation Required"
        )
    )

    return {
        "scenario_slug": scenario_slug,
        "scenario_name": scenario_name,
        "exercise": ex,
        "disaster": DISASTER_SCENARIOS[disaster_type],
        "strategy": RECOVERY_STRATEGIES[recovery_strategy],
        "readiness_score": readiness_score,
        "outcome_label": grade,
        "checkpoints": checkpoints,
        "simulated_metrics": sim["metrics"],
        "virtual_safety_notice": (
            "100% Virtual Exercise — executed purely against synthetic OBSCURA records. "
            "No production or external systems were interrupted."
        ),
    }
