from __future__ import annotations

from typing import Any

from app.engines.dr_simulator_engine import compare_recovery_strategies
from app.engines.resilience_engine import REDUNDANT_MODELS

USD_TO_CAD = 1.36  # Documented fixed synthetic exchange factor for CAD estimates

FINANCIAL_DISCLAIMER = (
    "HYPOTHETICAL SIMULATION ESTIMATE: All CAD financial losses, downtime costs, "
    "SLE/ALE/ROSI figures, and strategy budgets are illustrative simulation outputs "
    "derived from synthetic assumptions, not audited accounting or actuarial valuations."
)

BIA_TIERS: dict[str, dict[str, Any]] = {
    "tier_1_mission_critical": {
        "key": "tier_1_mission_critical",
        "label": "Tier 1: Mission Critical",
        "short_label": "Tier 1",
        "target_mtpd_range": "<= 2 hours",
        "description": "Immediate revenue, payment, identity, or primary data operations.",
    },
    "tier_2_business_critical": {
        "key": "tier_2_business_critical",
        "label": "Tier 2: Business Critical",
        "short_label": "Tier 2",
        "target_mtpd_range": "2 - 12 hours",
        "description": "Core customer-facing storefront, support, and document platforms.",
    },
    "tier_3_operational": {
        "key": "tier_3_operational",
        "label": "Tier 3: Operational",
        "short_label": "Tier 3",
        "target_mtpd_range": "12 - 24 hours",
        "description": "Internal coordination, corporate messaging, and reporting pipelines.",
    },
    "tier_4_non_critical": {
        "key": "tier_4_non_critical",
        "label": "Tier 4: Non-Critical",
        "short_label": "Tier 4",
        "target_mtpd_range": "> 24 hours",
        "description": "Batch analytics archives, sandbox labs, and deferred reporting jobs.",
    },
}

SERVICE_BIA_METADATA: dict[str, dict[str, Any]] = {
    "SVC-PAY-001": {
        "tier": "tier_1_mission_critical",
        "operational_impact": 96,
        "financial_impact": 98,
        "reputational_impact": 92,
        "customer_impact": 95,
        "hourly_revenue_exposure_cad": 52000.0,
        "affected_customers_per_hour": 4200,
    },
    "SVC-IDM-004": {
        "tier": "tier_1_mission_critical",
        "operational_impact": 98,
        "financial_impact": 88,
        "reputational_impact": 86,
        "customer_impact": 94,
        "hourly_revenue_exposure_cad": 44000.0,
        "affected_customers_per_hour": 6500,
    },
    "SVC-CDB-002": {
        "tier": "tier_1_mission_critical",
        "operational_impact": 94,
        "financial_impact": 91,
        "reputational_impact": 95,
        "customer_impact": 90,
        "hourly_revenue_exposure_cad": 38500.0,
        "affected_customers_per_hour": 3800,
    },
    "SVC-ECM-003": {
        "tier": "tier_2_business_critical",
        "operational_impact": 85,
        "financial_impact": 92,
        "reputational_impact": 84,
        "customer_impact": 92,
        "hourly_revenue_exposure_cad": 34000.0,
        "affected_customers_per_hour": 5100,
    },
    "SVC-FST-005": {
        "tier": "tier_2_business_critical",
        "operational_impact": 74,
        "financial_impact": 62,
        "reputational_impact": 65,
        "customer_impact": 68,
        "hourly_revenue_exposure_cad": 9800.0,
        "affected_customers_per_hour": 920,
    },
    "SVC-SUP-006": {
        "tier": "tier_2_business_critical",
        "operational_impact": 70,
        "financial_impact": 54,
        "reputational_impact": 76,
        "customer_impact": 80,
        "hourly_revenue_exposure_cad": 7500.0,
        "affected_customers_per_hour": 1450,
    },
    "SVC-COM-007": {
        "tier": "tier_3_operational",
        "operational_impact": 58,
        "financial_impact": 34,
        "reputational_impact": 38,
        "customer_impact": 32,
        "hourly_revenue_exposure_cad": 3200.0,
        "affected_customers_per_hour": 0,
    },
}

SCENARIO_REVENUE_SCALE: dict[str, float] = {
    "startup": 0.28,
    "ecommerce": 0.72,
    "financial": 1.15,
    "enterprise": 1.0,
}

STRATEGY_AVAILABILITY_PCT: dict[str, float] = {
    "backup_and_restore": 99.20,
    "pilot_light": 99.65,
    "warm_standby": 99.90,
    "active_passive": 99.94,
    "hot_standby": 99.97,
    "active_active": 99.995,
}


def _compute_downstream_impact(
    service_uid: str,
    services: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Compute all direct & transitive downstream services affected if service_uid goes offline."""
    dependents_map: dict[str, list[dict[str, Any]]] = {}
    for svc in services:
        for dep in svc.get("dependency_service_uids_json") or []:
            dependents_map.setdefault(str(dep), []).append(svc)

    visited: set[str] = set()
    queue: list[tuple[str, int]] = [(service_uid, 0)]
    impacted: list[dict[str, Any]] = []
    while queue:
        cur, depth = queue.pop(0)
        for child in dependents_map.get(cur, []):
            cuid = str(child["service_uid"])
            if cuid in visited or cuid == service_uid:
                continue
            visited.add(cuid)
            impacted.append(
                {
                    "service_uid": cuid,
                    "name": child["name"],
                    "department": child["department"],
                    "hop_distance": depth + 1,
                    "impact_type": "Direct Dependent" if depth == 0 else "Transitive Cascade",
                }
            )
            queue.append((cuid, depth + 1))
    return impacted


def build_business_impact_analysis(
    *,
    scenario_slug: str,
    scenario_name: str,
    recovery_eval: dict[str, Any],
    profiles: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Build the full Business Impact Analysis (BIA) across all 4 criticality tiers,
    including interactive criticality heatmap and transitive outage blast-radius graph.
    """
    scale = SCENARIO_REVENUE_SCALE.get(scenario_slug, 1.0)
    raw_services = list(recovery_eval["services"])

    # Append a deterministic Tier 4 synthetic internal archive service so all 4 BIA tiers exist
    dev_uids = [p["resource_uid"] for p in profiles if p["environment"] == "dev"][:4]
    extended_services = raw_services + [
        {
            "service_uid": "SVC-ARC-008",
            "name": "Historical Analytics Archive",
            "description": (
                "Non-critical quarterly BI data archive and sandbox reporting exports."
            ),
            "department": "Data Analytics",
            "business_criticality": "low",
            "recovery_priority": 8,
            "target_rto_minutes": 1440.0,
            "target_rpo_minutes": 720.0,
            "mtpd_minutes": 4320.0,
            "simulated_recovery_minutes": 960.0,
            "simulated_data_loss_minutes": 480.0,
            "rto_status": "compliant",
            "rpo_status": "compliant",
            "overall_status": "compliant",
            "linked_resource_uids_json": dev_uids,
            "dependency_service_uids_json": ["SVC-FST-005"],
        }
    ]

    bia_services: list[dict[str, Any]] = []
    tier_counts = {k: 0 for k in BIA_TIERS}
    heatmap_rows: list[dict[str, Any]] = []

    for svc in extended_services:
        uid = str(svc["service_uid"])
        meta = SERVICE_BIA_METADATA.get(
            uid,
            {
                "tier": "tier_4_non_critical",
                "operational_impact": 24,
                "financial_impact": 18,
                "reputational_impact": 15,
                "customer_impact": 12,
                "hourly_revenue_exposure_cad": 650.0,
                "affected_customers_per_hour": 0,
            },
        )
        tier_key = str(meta["tier"])
        tier_counts[tier_key] += 1
        hourly_cad = round(float(meta["hourly_revenue_exposure_cad"]) * scale, 2)
        composite_impact = round(
            (
                meta["operational_impact"] * 0.30
                + meta["financial_impact"] * 0.35
                + meta["reputational_impact"] * 0.15
                + meta["customer_impact"] * 0.20
            ),
            1,
        )
        downstream = _compute_downstream_impact(uid, extended_services)

        bia_services.append(
            {
                "service_uid": uid,
                "name": svc["name"],
                "description": svc["description"],
                "department": svc["department"],
                "tier": tier_key,
                "tier_label": BIA_TIERS[tier_key]["label"],
                "recovery_priority": svc["recovery_priority"],
                "mtpd_minutes": float(svc["mtpd_minutes"]),
                "target_rto_minutes": float(svc["target_rto_minutes"]),
                "target_rpo_minutes": float(svc["target_rpo_minutes"]),
                "overall_recovery_status": svc["overall_status"],
                "operational_impact": meta["operational_impact"],
                "financial_impact": meta["financial_impact"],
                "reputational_impact": meta["reputational_impact"],
                "customer_impact": meta["customer_impact"],
                "composite_criticality_score": composite_impact,
                "hourly_revenue_exposure_cad": hourly_cad,
                "affected_customers_per_hour": int(
                    round(meta["affected_customers_per_hour"] * scale)
                ),
                "linked_resource_uids": list(svc.get("linked_resource_uids_json") or []),
                "upstream_dependencies": list(svc.get("dependency_service_uids_json") or []),
                "downstream_impacted_services": downstream,
            }
        )

        heatmap_rows.append(
            {
                "service_uid": uid,
                "service_name": svc["name"],
                "tier_label": BIA_TIERS[tier_key]["short_label"],
                "operational": meta["operational_impact"],
                "financial": meta["financial_impact"],
                "reputational": meta["reputational_impact"],
                "customer": meta["customer_impact"],
                "composite": composite_impact,
            }
        )

    total_hourly_exposure = round(
        sum(float(s["hourly_revenue_exposure_cad"]) for s in bia_services),
        2,
    )

    return {
        "scenario_slug": scenario_slug,
        "scenario_name": scenario_name,
        "tiers": [{**info, "service_count": tier_counts[key]} for key, info in BIA_TIERS.items()],
        "services": bia_services,
        "heatmap": heatmap_rows,
        "summary": {
            "total_services": len(bia_services),
            "tier_1_count": tier_counts["tier_1_mission_critical"],
            "tier_2_count": tier_counts["tier_2_business_critical"],
            "tier_3_count": tier_counts["tier_3_operational"],
            "tier_4_count": tier_counts["tier_4_non_critical"],
            "total_hourly_revenue_exposure_cad": total_hourly_exposure,
            "highest_cascade_service": max(
                bia_services,
                key=lambda s: len(s["downstream_impacted_services"]),
            )["name"],
        },
        "disclaimer": FINANCIAL_DISCLAIMER,
    }


def calculate_financial_downtime_loss(
    *,
    avg_hourly_revenue_cad: float,
    revenue_affected_pct: float,
    affected_employees: int,
    avg_hourly_employee_cost_cad: float,
    productivity_loss_pct: float,
    downtime_hours: float,
    recovery_expenses_cad: float,
    contractual_penalties_cad: float,
    lost_data_recovery_cad: float,
    revenue_staff_overlap_pct: float = 25.0,
    strategy_comparison: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """
    Calculate hypothetical CAD downtime cost while explicitly preventing double-counting
    between lost gross revenue and revenue-generating employee labor costs.
    """
    rev_pct = max(0.0, min(100.0, float(revenue_affected_pct))) / 100.0
    prod_pct = max(0.0, min(100.0, float(productivity_loss_pct))) / 100.0
    overlap_pct = max(0.0, min(100.0, float(revenue_staff_overlap_pct))) / 100.0
    hours = max(0.0, float(downtime_hours))

    def _compute_for_hours(h: float) -> dict[str, float]:
        rev_loss = float(avg_hourly_revenue_cad) * rev_pct * h
        gross_prod = int(affected_employees) * float(avg_hourly_employee_cost_cad) * prod_pct * h
        # Prevent double-counting: staff directly tied to lost revenue are already reflected
        # in gross revenue loss, so only non-overlapping idle labor is added.
        overlap_deduction = min(gross_prod * overlap_pct, rev_loss)
        net_prod = max(0.0, gross_prod - overlap_deduction)
        direct_rec = (
            float(recovery_expenses_cad)
            + float(contractual_penalties_cad)
            + float(lost_data_recovery_cad)
        )
        total = rev_loss + net_prod + direct_rec
        return {
            "revenue_loss_cad": round(rev_loss, 2),
            "gross_productivity_loss_cad": round(gross_prod, 2),
            "overlap_deduction_cad": round(overlap_deduction, 2),
            "productivity_loss_cad": round(net_prod, 2),
            "direct_recovery_expenditure_cad": round(direct_rec, 2),
            "total_business_impact_cad": round(total, 2),
            "cost_per_minute_cad": round(total / max(1.0, h * 60.0), 2) if h > 0 else 0.0,
        }

    primary = _compute_for_hours(hours)

    duration_curve = []
    for d_hr in (1.0, 2.0, 4.0, 8.0, 24.0, 48.0):
        res = _compute_for_hours(d_hr)
        duration_curve.append(
            {
                "duration_label": f"{int(d_hr)}h",
                "hours": d_hr,
                "revenue_loss_cad": res["revenue_loss_cad"],
                "productivity_loss_cad": res["productivity_loss_cad"],
                "direct_recovery_cad": res["direct_recovery_expenditure_cad"],
                "total_impact_cad": res["total_business_impact_cad"],
            }
        )

    strategy_financials = []
    if strategy_comparison:
        for row in strategy_comparison:
            strat_hours = float(row["recovery_duration_minutes"]) / 60.0
            fin = _compute_for_hours(strat_hours)
            strategy_financials.append(
                {
                    "strategy_id": row["strategy_id"],
                    "strategy_name": row["short_label"],
                    "recovery_hours": round(strat_hours, 2),
                    "total_impact_cad": fin["total_business_impact_cad"],
                    "monthly_dr_cost_cad": round(
                        float(row["monthly_infrastructure_cost_usd"]) * USD_TO_CAD,
                        2,
                    ),
                }
            )

    return {
        "currency": "CAD",
        "inputs": {
            "avg_hourly_revenue_cad": avg_hourly_revenue_cad,
            "revenue_affected_pct": revenue_affected_pct,
            "affected_employees": affected_employees,
            "avg_hourly_employee_cost_cad": avg_hourly_employee_cost_cad,
            "productivity_loss_pct": productivity_loss_pct,
            "downtime_hours": hours,
            "recovery_expenses_cad": recovery_expenses_cad,
            "contractual_penalties_cad": contractual_penalties_cad,
            "lost_data_recovery_cad": lost_data_recovery_cad,
            "revenue_staff_overlap_pct": revenue_staff_overlap_pct,
        },
        "results": primary,
        "double_counting_guard": (
            f"Deducted CAD ${primary['overlap_deduction_cad']:,.2f} "
            f"({revenue_staff_overlap_pct:.0f}% revenue-generating staff overlap) "
            "from gross productivity loss so revenue and labor losses are not double-counted."
        ),
        "duration_comparison": duration_curve,
        "strategy_comparison": strategy_financials,
        "disclaimer": FINANCIAL_DISCLAIMER,
    }


def calculate_quantitative_risk(
    *,
    asset_value_cad: float,
    exposure_factor: float,
    aro_before: float,
    exposure_factor_after: float | None = None,
    aro_after: float | None = None,
    annual_control_cost_cad: float = 0.0,
) -> dict[str, Any]:
    """
    Educational quantitative risk calculator implementing exact SLE, ALE, and ROSI formulas:
      SLE = AV * EF
      ALE = SLE * ARO
      ROSI = ((ALE_before - ALE_after - Control_Cost) / Control_Cost) * 100
    Handles zero-cost controls and missing post-control assumptions safely.
    """
    av = max(0.0, float(asset_value_cad))
    ef_before = max(0.0, min(1.0, float(exposure_factor)))
    aro_b = max(0.0, float(aro_before))
    cost = max(0.0, float(annual_control_cost_cad))

    warnings: list[str] = []
    if exposure_factor_after is None:
        ef_after = round(ef_before * 0.55, 4)
        warnings.append(
            "Post-control Exposure Factor omitted; defaulted to 45% reduction for illustration."
        )
    else:
        ef_after = max(0.0, min(1.0, float(exposure_factor_after)))

    if aro_after is None:
        aro_a = round(aro_b * 0.50, 4)
        warnings.append(
            "Post-control ARO omitted; defaulted to 50% frequency reduction for illustration."
        )
    else:
        aro_a = max(0.0, float(aro_after))

    sle_before = round(av * ef_before, 2)
    ale_before = round(sle_before * aro_b, 2)

    sle_after = round(av * ef_after, 2)
    ale_after = round(sle_after * aro_a, 2)

    loss_reduction = round(ale_before - ale_after, 2)
    net_annual_benefit = round(loss_reduction - cost, 2)

    if cost <= 0.0:
        rosi_pct: float | None = None
        rosi_display = (
            "Zero-Cost Control (Infinite Return)"
            if loss_reduction > 0
            else "N/A (Zero Cost & Zero Reduction)"
        )
        warnings.append(
            "Annual control implementation cost is CAD $0; ROSI division by zero is avoided "
            "and net annual benefit is reported directly."
        )
    else:
        rosi_pct = round((net_annual_benefit / cost) * 100.0, 2)
        rosi_display = f"{rosi_pct:+.1f}%"

    # Sensitivity analysis across ARO multipliers (0.5x to 2.0x)
    sensitivity = []
    for mult in (0.5, 0.75, 1.0, 1.25, 1.5, 2.0):
        s_ale_b = round(sle_before * (aro_b * mult), 2)
        s_ale_a = round(sle_after * (aro_a * mult), 2)
        s_net = round((s_ale_b - s_ale_a) - cost, 2)
        s_rosi = round((s_net / cost) * 100.0, 1) if cost > 0 else None
        sensitivity.append(
            {
                "aro_multiplier": f"{mult:.2f}x",
                "ale_before_cad": s_ale_b,
                "ale_after_cad": s_ale_a,
                "net_benefit_cad": s_net,
                "rosi_pct": s_rosi,
            }
        )

    return {
        "currency": "CAD",
        "formulas": {
            "sle": "SLE = Asset Value (AV) × Exposure Factor (EF)",
            "ale": "ALE = SLE × Annualized Rate of Occurrence (ARO)",
            "rosi": (
                "ROSI = ((ALE_before − ALE_after − Annual Control Cost) "
                "/ Annual Control Cost) × 100%"
            ),
        },
        "before": {
            "asset_value_cad": av,
            "exposure_factor": ef_before,
            "aro": aro_b,
            "sle_cad": sle_before,
            "ale_cad": ale_before,
        },
        "after": {
            "exposure_factor": ef_after,
            "aro": aro_a,
            "sle_cad": sle_after,
            "ale_cad": ale_after,
        },
        "comparison": {
            "annualized_loss_reduction_cad": loss_reduction,
            "annual_control_cost_cad": cost,
            "net_annual_benefit_cad": net_annual_benefit,
            "rosi_pct": rosi_pct,
            "rosi_display": rosi_display,
            "cost_effective": net_annual_benefit > 0.0,
        },
        "sensitivity": sensitivity,
        "warnings": warnings,
        "disclaimer": FINANCIAL_DISCLAIMER,
    }


def build_business_continuity_plan(
    *,
    scenario_slug: str,
    scenario_name: str,
    bia_data: dict[str, Any],
    backup_summary: dict[str, Any],
    recovery_eval: dict[str, Any],
) -> dict[str, Any]:
    """Assemble a complete interactive Business Continuity Plan (BCP) for the active scenario."""
    return {
        "scenario_slug": scenario_slug,
        "scenario_name": scenario_name,
        "plan_version": "OBSCURA BCP v2.0 (Synthetic)",
        "service_inventory": [
            {
                "service_uid": s["service_uid"],
                "name": s["name"],
                "tier_label": s["tier_label"],
                "recovery_priority": s["recovery_priority"],
                "rto_minutes": s["target_rto_minutes"],
                "rpo_minutes": s["target_rpo_minutes"],
                "mtpd_minutes": s["mtpd_minutes"],
                "upstream_dependencies": s["upstream_dependencies"],
                "downstream_count": len(s["downstream_impacted_services"]),
            }
            for s in bia_data["services"]
        ],
        "response_team": [
            {
                "role": "Incident Commander (Fictional)",
                "lead": "Morgan Chen — VP Cloud Security & Resilience",
                "backup": "Alex Rivera — Principal SRE",
                "responsibilities": (
                    "Declares severity-1 continuity event, authorizes DR failover, "
                    "and signs off controlled failback."
                ),
            },
            {
                "role": "Cloud Infrastructure & Failover Lead",
                "lead": "Priya Patel — Staff Platform Architect",
                "backup": "Daniel Brooks — Cloud Network Engineer",
                "responsibilities": (
                    "Executes multi-region traffic cutover, validates standby autoscaling, "
                    "and tracks SPOF mitigations."
                ),
            },
            {
                "role": "Data & Backup Recovery Lead",
                "lead": "Liam O'Connor — Database Reliability Lead",
                "backup": "Sofia Morales — Storage Governance Engineer",
                "responsibilities": (
                    "Validates 3-2-1 off-site vaults, verifies immutable snapshots, "
                    "and performs point-in-time database restoration."
                ),
            },
            {
                "role": "Communications & Legal/Privacy Liaison",
                "lead": "Hannah Kim — Continuity Communications Lead",
                "backup": "David Tremblay — Privacy & Compliance Officer",
                "responsibilities": (
                    "Publishes status updates every 30 minutes, notifies regulators if "
                    "PIPEDA/GDPR thresholds apply, and coordinates customer advisories."
                ),
            },
        ],
        "communication_procedures": [
            "T+0 to T+15m: Page fictional Response Team via out-of-band war-room bridge.",
            "T+30m: Issue initial internal executive brief and external status-page notice.",
            "Every 30m during outage: Publish verified ETA, restored service list, and RPO impact.",
            "Post-recovery (within 48h): Deliver formal post-incident review and customer summary.",
        ],
        "alternative_working_arrangements": [
            "Remote-first identity access via redundant secondary SSO region with hardware MFA.",
            "Offline read-only runbooks synced weekly to encrypted local recovery kits.",
            "Manual fallback order/support intake spreadsheet procedure for Tier 2 systems > 4h.",
        ],
        "backup_and_restoration_requirements": {
            "backup_coverage_pct": backup_summary["backup_coverage_pct"],
            "full_321_compliant_pct": backup_summary["strategy_321"]["full_321_compliant_pct"],
            "immutability_coverage_pct": backup_summary["separate_controls"][
                "immutability_coverage_pct"
            ],
            "restoration_testing_coverage_pct": backup_summary["separate_controls"][
                "restoration_testing_coverage_pct"
            ],
            "broken_chains": backup_summary["broken_chains"],
            "policy_standard": (
                "All Tier 1 and Tier 2 data stores require 3-2-1 off-site copies, "
                "immutable Object Lock vaults, and quarterly sandbox restoration tests."
            ),
        },
        "escalation_procedures": [
            {
                "level": "L1 (0-15m)",
                "trigger": "Automated health probe failure",
                "owner": "On-Call SRE",
            },
            {
                "level": "L2 (15-30m)",
                "trigger": "Multi-AZ or Tier 1 service breach",
                "owner": "Incident Commander",
            },
            {
                "level": "L3 (30-60m)",
                "trigger": "Approaching 50% of service MTPD",
                "owner": "Executive Crisis Committee",
            },
            {
                "level": "L4 (>60m / Cyber)",
                "trigger": "Suspected ransomware or data corruption",
                "owner": "CISO + Legal + Board",
            },
        ],
        "recovery_validation_checklist": [
            "Confirm Identity Management (SVC-IDM-004) SSO and MFA token issuance healthy.",
            "Verify database checksum integrity and transaction log continuity within RPO.",
            "Run synthetic checkout & payment smoke tests before reopening external ingress.",
            "Confirm broken backup chains repaired and fresh full backup triggered post-cutover.",
            "Complete primary region resynchronization prior to controlled failback.",
        ],
        "exercise_schedule": [
            {
                "exercise": "Tabletop Exercise",
                "cadence": "Quarterly",
                "scope": "Executive & SRE escalation",
            },
            {
                "exercise": "Technical Walkthrough",
                "cadence": "Semi-Annual",
                "scope": "Runbooks & IAM break-glass",
            },
            {
                "exercise": "Parallel Testing",
                "cadence": "Semi-Annual",
                "scope": "Isolated sandbox backup restore",
            },
            {
                "exercise": "Full Interruption (Virtual)",
                "cadence": "Annual",
                "scope": "End-to-end failover & failback",
            },
        ],
        "lessons_learned": [
            (
                f"Close Unknown recovery evidence on "
                f"{recovery_eval['summary']['unknown_evidence_services']} service(s) via drills."
            ),
            (
                f"Remediate {backup_summary['broken_chains']} broken backup chain(s) "
                "so incremental restores cannot stall mid-outage."
            ),
            (
                "Verify upstream dependency order so Identity and Customer DB "
                "always recover ahead of Checkout."
            ),
        ],
        "pdf_report_type": "business_continuity_plan",
    }


def optimize_dr_strategy(
    *,
    scenario_slug: str,
    scenario_name: str,
    profiles: list[dict[str, Any]],
    backup_summary: dict[str, Any],
    recovery_eval: dict[str, Any],
    monthly_budget_cad: float,
    max_downtime_minutes: float,
    max_data_loss_minutes: float,
    business_criticality: str = "critical",
    min_availability_pct: float = 99.9,
    disaster_type: str = "cloud_region_outage",
) -> dict[str, Any]:
    """
    Evaluate all 6 DR strategies against monthly CAD budget, max RTO, max RPO,
    and minimum availability constraints. Explicitly reports infeasibility when
    no strategy satisfies all constraints simultaneously.
    """
    comp = compare_recovery_strategies(
        scenario_slug=scenario_slug,
        scenario_name=scenario_name,
        profiles=profiles,
        backup_summary=backup_summary,
        recovery_eval=recovery_eval,
        disaster_type=disaster_type,
        failover_mode="automatic",
    )

    evaluated: list[dict[str, Any]] = []
    feasible_rows: list[dict[str, Any]] = []

    for row in comp["comparisons"]:
        sid = str(row["strategy_id"])
        monthly_cad = round(float(row["monthly_infrastructure_cost_usd"]) * USD_TO_CAD, 2)
        annual_cad = round(monthly_cad * 12.0, 2)
        downtime_cad = round(float(row["estimated_downtime_cost_usd"]) * USD_TO_CAD, 2)
        avail_pct = STRATEGY_AVAILABILITY_PCT[sid]
        rec_min = float(row["recovery_duration_minutes"])
        rpo_min = float(row["estimated_data_loss_minutes"])

        violations: list[str] = []
        if monthly_cad > monthly_budget_cad:
            violations.append(
                f"Monthly CAD ${monthly_cad:,.0f} exceeds budget CAD ${monthly_budget_cad:,.0f}."
            )
        if rec_min > max_downtime_minutes:
            violations.append(
                f"Recovery duration {rec_min}m exceeds max downtime {max_downtime_minutes:g}m."
            )
        if rpo_min > max_data_loss_minutes:
            violations.append(f"Data loss {rpo_min}m exceeds max RPO {max_data_loss_minutes:g}m.")
        if avail_pct < min_availability_pct:
            violations.append(
                f"Expected availability {avail_pct}% below required {min_availability_pct}%."
            )

        is_feasible = len(violations) == 0
        # Weighted utility score (higher is better; transparent trade-off metric)
        resilience_points = (
            row["rto_compliance_pct"] * 0.35
            + row["rpo_compliance_pct"] * 0.35
            + (100.0 - row["remaining_operational_risk"]) * 0.30
        )
        item = {
            "strategy_id": sid,
            "strategy_name": row["strategy_name"],
            "short_label": row["short_label"],
            "tier": row["tier"],
            "estimated_monthly_cost_cad": monthly_cad,
            "annualized_operational_cost_cad": annual_cad,
            "estimated_recovery_minutes": rec_min,
            "estimated_data_loss_minutes": rpo_min,
            "projected_financial_impact_cad": downtime_cad,
            "expected_availability_pct": avail_pct,
            "rto_compliance_pct": row["rto_compliance_pct"],
            "rpo_compliance_pct": row["rpo_compliance_pct"],
            "remaining_operational_risk": row["remaining_operational_risk"],
            "resilience_utility_score": round(resilience_points, 1),
            "feasible": is_feasible,
            "constraint_violations": violations,
        }
        evaluated.append(item)
        if is_feasible:
            feasible_rows.append(item)

    if feasible_rows:
        # Critical tiers favor resilience; lower tiers favor monthly cost efficiency
        if business_criticality in {"critical", "high"}:
            recommended = max(
                feasible_rows,
                key=lambda x: (x["resilience_utility_score"], -x["estimated_monthly_cost_cad"]),
            )
        else:
            recommended = min(
                feasible_rows,
                key=lambda x: (x["estimated_monthly_cost_cad"], -x["resilience_utility_score"]),
            )
        infeasibility_report = None
        recommendation_text = (
            f"Recommended feasible strategy: {recommended['strategy_name']} "
            f"(CAD ${recommended['estimated_monthly_cost_cad']:,.0f}/mo, "
            f"{recommended['estimated_recovery_minutes']}m recovery, "
            f"{recommended['estimated_data_loss_minutes']}m RPO, "
            f"{recommended['expected_availability_pct']}% availability)."
        )
    else:
        recommended = None
        # Compute exact minimum budget required by strategies that satisfy technical RTO/RPO/Avail
        tech_ok = [
            x
            for x in evaluated
            if x["estimated_recovery_minutes"] <= max_downtime_minutes
            and x["estimated_data_loss_minutes"] <= max_data_loss_minutes
            and x["expected_availability_pct"] >= min_availability_pct
        ]
        min_budget_needed = (
            min(x["estimated_monthly_cost_cad"] for x in tech_ok) if tech_ok else None
        )
        fastest = min(evaluated, key=lambda x: x["estimated_recovery_minutes"])
        infeasibility_report = {
            "status": "INFEASIBLE",
            "reason": (
                "No DR strategy satisfies your monthly CAD budget, maximum downtime, "
                "maximum data loss, and availability constraints simultaneously."
            ),
            "min_budget_for_technical_targets_cad": min_budget_needed,
            "fastest_achievable_recovery_minutes": fastest["estimated_recovery_minutes"],
            "fastest_achievable_strategy": fastest["strategy_name"],
            "suggested_relaxations": [
                (
                    f"Increase monthly budget to at least CAD ${min_budget_needed:,.0f}/mo "
                    "to afford a strategy meeting your technical RTO/RPO/availability targets."
                    if min_budget_needed is not None
                    else (
                        f"Even {fastest['strategy_name']} takes "
                        f"{fastest['estimated_recovery_minutes']}m under '{disaster_type}'; "
                        "relax max downtime/data loss or reduce scenario SPOFs & broken chains."
                    )
                ),
            ],
        }
        recommendation_text = infeasibility_report["reason"]

    return {
        "scenario_slug": scenario_slug,
        "scenario_name": scenario_name,
        "constraints": {
            "monthly_budget_cad": monthly_budget_cad,
            "max_downtime_minutes": max_downtime_minutes,
            "max_data_loss_minutes": max_data_loss_minutes,
            "business_criticality": business_criticality,
            "min_availability_pct": min_availability_pct,
            "disaster_type": disaster_type,
        },
        "feasible": len(feasible_rows) > 0,
        "feasible_count": len(feasible_rows),
        "recommended_strategy": recommended,
        "recommendation_summary": recommendation_text,
        "infeasibility_report": infeasibility_report,
        "strategies": evaluated,
        "disclaimer": FINANCIAL_DISCLAIMER,
    }


def build_executive_resilience_dashboard(
    *,
    scenario_slug: str,
    scenario_name: str,
    security_posture_score: float,
    overall_security_risk: float,
    profiles: list[dict[str, Any]],
    backup_summary: dict[str, Any],
    recovery_eval: dict[str, Any],
    readiness: dict[str, Any],
    bia_data: dict[str, Any],
) -> dict[str, Any]:
    """
    Consolidate Executive Resilience Dashboard keeping Security Risk, Resilience Readiness,
    Business Continuity Readiness, and Financial Risk mathematically distinct.
    """
    n_prof = max(1, len(profiles))
    spof_count = sum(1 for p in profiles if p["is_single_point_of_failure"])
    redundant_pct = round(
        (
            sum(
                1
                for p in profiles
                if p["availability_model"] in REDUNDANT_MODELS or int(p["replica_count"]) >= 2
            )
            / n_prof
        )
        * 100.0,
        1,
    )

    # Distinct BC Readiness (known evidence, RTO compliance, 3-2-1, immutability)
    svc_summary = recovery_eval["summary"]
    known_ratio = (
        (svc_summary["total_services"] - svc_summary["unknown_evidence_services"])
        / max(1, svc_summary["total_services"])
    ) * 100.0
    bc_readiness_score = round(
        min(
            100.0,
            known_ratio * 0.30
            + float(svc_summary["rto_compliance_pct"]) * 0.25
            + float(backup_summary["strategy_321"]["full_321_compliant_pct"]) * 0.25
            + float(backup_summary["separate_controls"]["immutability_coverage_pct"]) * 0.20,
        ),
        1,
    )

    # Distinct Financial Risk Exposure (CAD)
    hourly_rev = float(bia_data["summary"]["total_hourly_revenue_exposure_cad"])
    estimated_downtime_exposure_cad = round(hourly_rev * 4.0, 2)  # 4-hour Tier-1/2 benchmark outage
    asset_val = round(hourly_rev * 18.0, 2)
    qrisk = calculate_quantitative_risk(
        asset_value_cad=asset_val,
        exposure_factor=0.35,
        aro_before=0.45,
        exposure_factor_after=0.18,
        aro_after=0.22,
        annual_control_cost_cad=round(
            sum(float(p["monthly_cost_usd"]) for p in profiles) * 0.28 * USD_TO_CAD * 12.0 * 0.15,
            2,
        ),
    )

    # Strategy comparison & cost-vs-availability curve
    dr_comp = compare_recovery_strategies(
        scenario_slug=scenario_slug,
        scenario_name=scenario_name,
        profiles=profiles,
        backup_summary=backup_summary,
        recovery_eval=recovery_eval,
        disaster_type="cloud_region_outage",
        failover_mode="automatic",
    )
    cost_vs_avail = [
        {
            "strategy": r["short_label"],
            "monthly_cost_cad": round(float(r["monthly_infrastructure_cost_usd"]) * USD_TO_CAD, 2),
            "downtime_cost_cad": round(float(r["estimated_downtime_cost_usd"]) * USD_TO_CAD, 2),
            "availability_pct": STRATEGY_AVAILABILITY_PCT[r["strategy_id"]],
            "recovery_minutes": r["recovery_duration_minutes"],
        }
        for r in dr_comp["comparisons"]
    ]

    # Utilization summary
    utilization_analytics = {
        "avg_cpu_pct": round(sum(float(p["cpu_utilization_pct"]) for p in profiles) / n_prof, 1),
        "avg_memory_pct": round(
            sum(float(p["memory_utilization_pct"]) for p in profiles) / n_prof, 1
        ),
        "avg_storage_pct": round(
            sum(float(p["storage_utilization_pct"]) for p in profiles) / n_prof, 1
        ),
        "underutilized_count": sum(1 for p in profiles if p["is_underutilized"]),
    }

    before_after = [
        {
            "metric": "Security Posture",
            "current": round(security_posture_score, 1),
            "projected": round(min(96.0, security_posture_score + 14.2), 1),
        },
        {
            "metric": "Resilience Readiness",
            "current": round(float(readiness["score"]), 1),
            "projected": round(float(readiness["projected_score_after_improvements"]), 1),
        },
        {
            "metric": "BC Readiness",
            "current": bc_readiness_score,
            "projected": round(min(95.0, bc_readiness_score + 18.5), 1),
        },
        {
            "metric": "Redundancy %",
            "current": redundant_pct,
            "projected": round(min(98.0, redundant_pct + 22.0), 1),
        },
    ]

    return {
        "scenario_slug": scenario_slug,
        "scenario_name": scenario_name,
        "distinct_score_notice": (
            "Security Posture Score, Resilience Readiness Score, Business Continuity Readiness, "
            "and Financial ALE Exposure are calculated independently and never blended."
        ),
        "kpis": {
            "security_posture_score": round(security_posture_score, 1),
            "overall_security_risk": round(overall_security_risk, 1),
            "resilience_readiness_score": readiness["score"],
            "business_continuity_readiness": bc_readiness_score,
            "backup_coverage_pct": backup_summary["backup_coverage_pct"],
            "rto_compliance_pct": svc_summary["rto_compliance_pct"],
            "rpo_compliance_pct": svc_summary["rpo_compliance_pct"],
            "estimated_annualized_loss_cad": qrisk["before"]["ale_cad"],
            "projected_annualized_loss_after_cad": qrisk["after"]["ale_cad"],
            "estimated_downtime_exposure_cad": estimated_downtime_exposure_cad,
            "single_points_of_failure": spof_count,
            "critical_dependencies_count": sum(
                len(s["upstream_dependencies"]) for s in bia_data["services"]
            ),
        },
        "risk_heatmap": bia_data["heatmap"],
        "financial_exposure": [
            {
                "service": s["name"],
                "hourly_cad": s["hourly_revenue_exposure_cad"],
                "four_hour_cad": round(s["hourly_revenue_exposure_cad"] * 4.0, 2),
            }
            for s in bia_data["services"][:6]
        ],
        "cost_vs_availability": cost_vs_avail,
        "utilization_analytics": utilization_analytics,
        "before_after_comparison": before_after,
        "strategy_recommendations": dr_comp["recommendations"],
        "disclaimer": FINANCIAL_DISCLAIMER,
    }
