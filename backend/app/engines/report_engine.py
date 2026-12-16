from __future__ import annotations

import csv
import io
from collections import Counter
from datetime import UTC, datetime
from typing import Any

from reportlab.graphics.charts.barcharts import HorizontalBarChart, VerticalBarChart
from reportlab.graphics.shapes import Circle, Drawing, Path, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.csv_safety import sanitize_csv_row
from app.db.models import (
    CloudResource,
    Finding,
    IAMIdentity,
    Policy,
    PolicyEvaluation,
    RiskModelConfig,
    Scenario,
    SimulationScenario,
)
from app.engines.compliance_engine import evaluate_compliance_for_scenario
from app.engines.pipeline import _policy_orm_to_def, _resource_orm_to_dict, risk_settings_from_orm
from app.engines.privacy_engine import build_privacy_overview
from app.engines.risk_engine import calculate_posture_score
from app.engines.simulator_engine import (
    PREDEFINED_PRESETS,
    run_what_if_simulation,
)

# OBSCURA Print-Friendly Editorial Colour Palette
COL_IVORY = colors.HexColor("#FCF5EF")
COL_CARD = colors.HexColor("#FFFAF8")
COL_BURGUNDY = colors.HexColor("#501B3D")
COL_PLUM = colors.HexColor("#3D0C2E")
COL_PURPLE = colors.HexColor("#7B2465")
COL_LAVENDER = colors.HexColor("#C99AE5")
COL_APRICOT = colors.HexColor("#FFAB65")
COL_BLUSH = colors.HexColor("#F3DFE2")
COL_TEXT = colors.HexColor("#350C28")
COL_MUTED = colors.HexColor("#795D70")
COL_BORDER = colors.HexColor("#E5CED7")
COL_CRIT = colors.HexColor("#9F1D35")

REPORT_CATALOG: list[dict[str, str]] = [
    {
        "report_type": "executive_summary",
        "title": "Executive Security Summary",
        "subtitle": "Multi-Cloud Security Posture, Top Risks & Strategic Improvements",
        "category": "Executive",
        "description": (
            "Board-ready summary of security posture, severity distribution, "
            "provider comparison, and top defensive actions."
        ),
    },
    {
        "report_type": "cloud_inventory",
        "title": "Cloud Inventory Report",
        "subtitle": "Synthetic Multi-Cloud Asset Register Across AWS, Azure & GCP",
        "category": "Posture",
        "description": (
            "Complete asset inventory with provider, environment, criticality, "
            "encryption, logging, backup, and ownership posture."
        ),
    },
    {
        "report_type": "risk_assessment",
        "title": "Security Risk Assessment",
        "subtitle": "Explainable Five-Factor Risk Model & Prioritized Findings",
        "category": "Risk",
        "description": (
            "Detailed finding risk breakdown using OBSCURA's experimental 5-factor "
            "weighted model and deduplicated aggregation."
        ),
    },
    {
        "report_type": "compliance_coverage",
        "title": "Compliance Coverage Report",
        "subtitle": "Educational Control Mapping Across Six Governance Frameworks",
        "category": "Governance",
        "description": (
            "Simulated control coverage across NIST CSF 2.0, CIS v8, ISO "
            "27001:2022, SOC 2, GDPR, and Canadian PIPEDA."
        ),
    },
    {
        "report_type": "identity_governance",
        "title": "Identity Governance Report",
        "subtitle": "Fictional IAM Hygiene, MFA Adoption & Least-Privilege Review",
        "category": "Identity",
        "description": (
            "Assessment of human & service identities, MFA enrollment, dormant "
            "accounts, overdue access reviews, and excess privileges."
        ),
    },
    {
        "report_type": "privacy_impact",
        "title": "Privacy Impact Summary",
        "subtitle": "Synthetic Personal Information Inventory, Residency & Safeguards",
        "category": "Privacy",
        "description": (
            "Inventory of synthetic PII stores, regional residency, encryption, "
            "retention compliance, and data minimization posture."
        ),
    },
    {
        "report_type": "simulation_comparison",
        "title": "Risk Simulation Comparison",
        "subtitle": "What-If Posture Projections Across Preset & Saved Scenarios",
        "category": "Simulation",
        "description": (
            "Side-by-side baseline vs. Minimum, Balanced, and Comprehensive "
            "security improvement projections with simulated effort and cost."
        ),
    },
    {
        "report_type": "remediation_progress",
        "title": "Remediation Progress Report",
        "subtitle": "Workflow Status Tracking, Ownership & Verified Control Fixes",
        "category": "Operations",
        "description": (
            "Breakdown of open, under-review, in-progress, accepted-risk, and "
            "policy-verified resolved findings across teams."
        ),
    },
]

REPORT_TYPE_MAP = {item["report_type"]: item for item in REPORT_CATALOG}

SIMULATED_DISCLAIMER = (
    "SIMULATED ENVIRONMENT DISCLAIMER: All cloud infrastructure assets, identities, personal "
    "information inventories, risk scores, effort estimates, and control mappings in this report "
    "are generated from OBSCURA's deterministic synthetic dataset. No live cloud accounts or real "
    "personal data were accessed. Compliance metrics are educational control mappings and do not "
    "constitute formal compliance certification."
)


def _xml_escape(text: Any) -> str:
    s = str(text if text is not None else "")
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build_report_data(
    db: Session,
    scenario: Scenario,
    report_type: str,
) -> dict[str, Any]:
    """Assemble live, dynamically computed report payload used for preview, CSV, and PDF."""
    meta = REPORT_TYPE_MAP.get(report_type)
    if meta is None:
        raise ValueError(f"Unknown report type: {report_type}")

    generated_at = datetime.now(UTC)
    resources = list(
        db.scalars(
            select(CloudResource)
            .where(CloudResource.scenario_id == scenario.id)
            .order_by(CloudResource.risk_score.desc(), CloudResource.resource_uid.asc())
        ).all()
    )
    res_by_id = {r.id: r for r in resources}
    findings = list(
        db.scalars(
            select(Finding)
            .where(Finding.scenario_id == scenario.id)
            .order_by(Finding.risk_score.desc(), Finding.id.asc())
        ).all()
    )
    policies_by_id = {p.id: p for p in db.scalars(select(Policy)).all()}
    evals = list(
        db.scalars(
            select(PolicyEvaluation).where(PolicyEvaluation.scenario_id == scenario.id)
        ).all()
    )
    identities = list(
        db.scalars(
            select(IAMIdentity)
            .where(IAMIdentity.scenario_id == scenario.id)
            .order_by(IAMIdentity.identity_uid.asc())
        ).all()
    )

    risks = {r.resource_uid: r.risk_score for r in resources}
    crits = {r.resource_uid: r.business_criticality for r in resources}
    posture_score, overall_risk = calculate_posture_score(risks, crits)
    open_findings = [f for f in findings if f.status not in {"resolved", "accepted_risk"}]
    resolved_findings = [f for f in findings if f.status == "resolved"]
    applicable_evals = sum(1 for e in evals if e.outcome != "not_applicable")
    passed_evals = sum(1 for e in evals if e.outcome == "pass")
    compliance_pct = (
        round((passed_evals / applicable_evals) * 100.0, 1) if applicable_evals else 100.0
    )

    kpis: list[dict[str, str]] = []
    executive_summary = ""
    chart_title = ""
    chart_data: list[dict[str, Any]] = []
    table_headers: list[str] = []
    table_rows: list[list[str]] = []
    recommendations: list[str] = []
    methodology = (
        "OBSCURA evaluates 28 schema-validated defensive YAML policies against a deterministic "
        f"synthetic multi-cloud dataset ({len(resources)} "
        f"assets, seed {scenario.seed}) and computes "
        "explainable finding risk scores (30% Severity, 25% Business Criticality, 20% Data "
        "Sensitivity, 15% Exposure, 10% Control Coverage Gap) aggregated via Dominant-Finding + "
        "Bounded Residual (alpha = 0.15) after deduplication."
    )
    limitations = (
        "Risk weights, engineering effort estimates ($145 CAD/hr), and compliance mappings are "
        "experimental educational models. Missing telemetry uses the configured conservative "
        "midpoint (50/100) rather than inferring hidden cloud state."
    )

    if report_type == "executive_summary":
        crit_cnt = sum(1 for f in open_findings if f.severity == "critical")
        high_cnt = sum(1 for f in open_findings if f.severity == "high")
        med_cnt = sum(1 for f in open_findings if f.severity == "medium")
        low_cnt = sum(1 for f in open_findings if f.severity == "low")
        kpis = [
            {"label": "Security Posture", "value": f"{posture_score:.1f} / 100"},
            {"label": "Cloud Resources", "value": f"{len(resources):,}"},
            {"label": "Open Critical / High", "value": f"{crit_cnt} / {high_cnt}"},
            {"label": "Policy Compliance", "value": f"{compliance_pct:.1f}%"},
        ]
        executive_summary = (
            f"The simulated '{scenario.name}' multi-cloud environment spans {len(resources)} "
            f"synthetic resources across AWS, Azure, and GCP with an overall security posture of "
            f"{posture_score:.1f}/100 (overall risk index {overall_risk:.1f}). There are currently "
            f"{len(open_findings)} open findings ({crit_cnt} critical, {high_cnt} high) and "
            f"{len(resolved_findings)} resolved findings, yielding {compliance_pct:.1f}% defensive "
            "policy compliance."
        )
        chart_title = "Open Findings by Severity"
        chart_data = [
            {"label": "Critical", "value": crit_cnt},
            {"label": "High", "value": high_cnt},
            {"label": "Medium", "value": med_cnt},
            {"label": "Low", "value": low_cnt},
        ]
        table_headers = ["Finding", "Resource", "Provider", "Severity", "Risk", "Category"]
        for f in open_findings[:25]:
            res = res_by_id.get(f.resource_id)
            table_rows.append(
                [
                    f"FND-{f.id:05d}",
                    res.resource_uid if res else "N/A",
                    res.provider.upper() if res else "-",
                    f.severity.upper(),
                    f"{f.risk_score:.1f}",
                    "MFA"
                    if f.category == "mfa"
                    else f.category.replace("_", " ").title(),
                ]
            )
        recommendations = [
            (
                "Prioritize encryption-at-rest and phishing-resistant MFA on "
                "production crown-jewel assets."
            ),
            (
                "Eliminate public network exposure on confidential and restricted "
                "storage/database resources."
            ),
            (
                "Enforce automated immutable backups and 90-day recovery testing for "
                "stateful workloads."
            ),
            (
                "Complete overdue identity access reviews and deactivate dormant "
                "accounts exceeding 90 days."
            ),
        ]

    elif report_type == "cloud_inventory":
        prov_counts = Counter(r.provider.upper() for r in resources)
        enc_ok = sum(1 for r in resources if r.encryption_at_rest is True)
        log_ok = sum(1 for r in resources if r.logging_enabled is True)
        kpis = [
            {"label": "Total Assets", "value": f"{len(resources):,}"},
            {"label": "Encrypted at Rest", "value": f"{enc_ok}/{len(resources)}"},
            {"label": "Logging Active", "value": f"{log_ok}/{len(resources)}"},
            {"label": "Providers", "value": "AWS · Azure · GCP"},
        ]
        executive_summary = (
            f"Complete synthetic inventory of {len(resources)} cloud assets distributed across "
            f"AWS ({prov_counts.get('AWS', 0)}), Azure ({prov_counts.get('AZURE', 0)}), and "
            f"GCP ({prov_counts.get('GCP', 0)}), spanning development, testing, and production."
        )
        chart_title = "Synthetic Resources by Cloud Provider"
        chart_data = [
            {"label": p, "value": int(prov_counts.get(p, 0))} for p in ("AWS", "AZURE", "GCP")
        ]
        table_headers = ["Resource UID", "Type", "Provider", "Env", "Criticality", "Risk"]
        for r in resources[:40]:
            table_rows.append(
                [
                    r.resource_uid,
                    r.resource_type.replace("_", " "),
                    r.provider.upper(),
                    r.environment,
                    r.business_criticality,
                    f"{r.risk_score:.1f}",
                ]
            )
        recommendations = [
            (
                "Assign named technical owners to all unowned assets via "
                "infrastructure-as-code policies."
            ),
            (
                "Classify untagged data stores and verify encryption-at-rest coverage "
                "across all providers."
            ),
            (
                "Enable centralized security audit logging across development, "
                "testing, and production."
            ),
        ]

    elif report_type == "risk_assessment":
        cat_counts = Counter(f.category for f in open_findings)
        avg_risk = (
            round(sum(f.risk_score for f in open_findings) / len(open_findings), 1)
            if open_findings
            else 0.0
        )
        max_risk = max((f.risk_score for f in open_findings), default=0.0)
        kpis = [
            {"label": "Overall Risk Index", "value": f"{overall_risk:.1f} / 100"},
            {"label": "Open Findings", "value": f"{len(open_findings):,}"},
            {"label": "Mean Finding Risk", "value": f"{avg_risk:.1f}"},
            {"label": "Peak Finding Risk", "value": f"{max_risk:.1f}"},
        ]
        executive_summary = (
            f"Risk assessment across {len(open_findings)} active deduplicated findings using "
            f"OBSCURA's 5-factor model. Mean open finding risk is {avg_risk:.1f}/100 with peak "
            f"risk {max_risk:.1f}/100."
        )
        chart_title = "Top Finding Categories (Open Count)"
        chart_data = [
            {"label": cat.replace("_", " ").title()[:16], "value": cnt}
            for cat, cnt in cat_counts.most_common(6)
        ]
        table_headers = ["ID", "Policy", "Resource", "Severity", "Risk Score", "Effort (h)"]
        for f in open_findings[:30]:
            res = res_by_id.get(f.resource_id)
            pol = policies_by_id.get(f.policy_id)
            table_rows.append(
                [
                    f"FND-{f.id:05d}",
                    pol.policy_code if pol else "-",
                    res.resource_uid if res else "-",
                    f.severity.upper(),
                    f"{f.risk_score:.1f}",
                    f"{f.effort_hours:.1f}",
                ]
            )
        recommendations = [
            (
                "Use OBSCURA's Budget Optimizer (0/1 Knapsack or Context-Aware mode) "
                "to sequence fixes under constrained hours."
            ),
            (
                "Address critical exposure and missing-encryption findings on "
                "high-criticality production stores first."
            ),
            (
                "Resolve unknown-telemetry attributes to reduce conservative-midpoint "
                "uncertainty in risk scoring."
            ),
        ]

    elif report_type == "compliance_coverage":
        comp = evaluate_compliance_for_scenario(db, scenario)
        fws = comp["frameworks"]
        avg_cov = round(sum(fw["coverage_pct"] for fw in fws) / len(fws), 1) if fws else 0.0
        total_ctrls = sum(fw["total_controls"] for fw in fws)
        passed_ctrls = sum(fw["passed_controls"] for fw in fws)
        kpis = [
            {"label": "Frameworks Mapped", "value": f"{len(fws)}"},
            {"label": "Mean Coverage", "value": f"{avg_cov:.1f}%"},
            {"label": "Controls Passed", "value": f"{passed_ctrls} / {total_ctrls}"},
            {"label": "Mode", "value": "Educational Mapping"},
        ]
        executive_summary = (
            f"Educational cross-framework control mapping across {len(fws)} governance standards "
            f"(NIST CSF 2.0, CIS Controls v8, ISO 27001:2022, SOC 2, GDPR, and Canadian PIPEDA). "
            f"Average simulated control coverage is {avg_cov:.1f}%."
        )
        chart_title = "Simulated Control Coverage by Framework (%)"
        chart_data = [{"label": fw["short_name"], "value": fw["coverage_pct"]} for fw in fws]
        table_headers = ["Framework", "Ref", "Control", "Status", "Coverage", "Affected"]
        for c in comp["all_controls"][:35]:
            table_rows.append(
                [
                    c["framework_name"],
                    c["concept_ref"],
                    c["title"],
                    c["status"].upper(),
                    f"{c['coverage_pct']:.1f}%",
                    str(c["affected_resource_count"]),
                ]
            )
        recommendations = [
            (
                "Prioritize encryption, MFA, and logging remediations — each supports "
                "all 6 mapped governance frameworks."
            ),
            (
                "Enforce retention bounds (≤365 days) and non-prod data segregation to "
                "uplift GDPR & PIPEDA coverage."
            ),
            "Maintain verifiable audit evidence via immutable SIEM logging.",
        ]

    elif report_type == "identity_governance":
        total_id = len(identities)
        mfa_on = sum(1 for i in identities if i.mfa_enabled)
        inactive = sum(1 for i in identities if i.status == "inactive")
        excess = sum(1 for i in identities if len(i.unnecessary_permissions_json) > 0)
        mfa_pct = round((mfa_on / total_id) * 100.0, 1) if total_id else 100.0
        kpis = [
            {"label": "Total Identities", "value": f"{total_id}"},
            {"label": "MFA Adoption", "value": f"{mfa_pct:.1f}%"},
            {"label": "Dormant Accounts", "value": f"{inactive}"},
            {"label": "Excess Privileges", "value": f"{excess}"},
        ]
        executive_summary = (
            f"Governance assessment across {total_id} fictional human and service identities. "
            f"MFA adoption stands at {mfa_pct:.1f}%, with {inactive} inactive accounts and "
            f"{excess} identities carrying unnecessary permissions."
        )
        role_counts = Counter(
            (i.roles_json[0] if i.roles_json else "Unassigned") for i in identities
        )
        chart_title = "Identities by Primary Organizational Role"
        chart_data = [
            {"label": role[:16], "value": cnt} for role, cnt in role_counts.most_common(6)
        ]
        table_headers = ["Identity UID", "Name", "Type", "Provider", "MFA", "Excess Perms"]
        for i in identities[:35]:
            table_rows.append(
                [
                    i.identity_uid,
                    i.name[:24],
                    i.identity_type,
                    i.provider.upper(),
                    "Enabled" if i.mfa_enabled else "Missing",
                    str(len(i.unnecessary_permissions_json)),
                ]
            )
        recommendations = [
            "Enforce phishing-resistant MFA on all human identities with production privileges.",
            "Deactivate dormant fictional accounts inactive for >90 days.",
            "Revoke wildcard and unused permissions identified in the Role-Permission Matrix.",
        ]

    elif report_type == "privacy_impact":
        priv = build_privacy_overview(db, scenario)
        s = priv["summary"]
        kpis = [
            {"label": "Synthetic PII Stores", "value": f"{s['total_pii_assets']}"},
            {"label": "Synthetic Records", "value": f"{s['total_synthetic_records']:,}"},
            {"label": "PII Encryption (Rest)", "value": f"{s['encryption_at_rest_pct']:.1f}%"},
            {"label": "Retention Compliant", "value": f"{s['retention_compliance_pct']:.1f}%"},
        ]
        executive_summary = (
            f"Privacy impact summary across {s['total_pii_assets']} synthetic personal data "
            f"stores holding {s['total_synthetic_records']:,} fictional customer records. "
            f"Encryption at rest covers {s['encryption_at_rest_pct']:.1f}% of PII assets and "
            f"{s['retention_compliance_pct']:.1f}% comply with defined retention limits."
        )
        chart_title = "Synthetic PII Assets by Geographic Region"
        chart_data = [
            {"label": g["geo_region"][:18], "value": g["asset_count"]}
            for g in priv["geographic_distribution"][:6]
        ]
        table_headers = ["Resource", "Region", "Category", "Records", "Retention", "Risk"]
        for item in priv["inventory"][:30]:
            table_rows.append(
                [
                    item["resource_uid"],
                    item["geo_region"][:18],
                    item["data_category"][:18],
                    f"{item['synthetic_record_count']:,}",
                    "OK" if item["retention_compliant"] else "BREACH",
                    item["privacy_risk_level"].upper(),
                ]
            )
        recommendations = [
            "Encrypt every synthetic personal data store at rest and enforce TLS 1.2+ in transit.",
            (
                "Enforce automated lifecycle deletion on stores exceeding their "
                "defined retention policy."
            ),
            (
                "Apply k-anonymity or vetted OpenDP differential privacy before "
                "releasing analytical aggregates."
            ),
        ]

    elif report_type == "simulation_comparison":
        config_orm = db.scalar(select(RiskModelConfig).where(RiskModelConfig.is_active.is_(True)))
        risk_cfg = risk_settings_from_orm(config_orm)
        policies = list(db.scalars(select(Policy).order_by(Policy.policy_code.asc())).all())
        res_dicts = [_resource_orm_to_dict(r) for r in resources]
        pol_defs = [_policy_orm_to_def(p) for p in policies]
        resolved_keys = {
            (res_by_id[f.resource_id].resource_uid, policies_by_id[f.policy_id].policy_code)
            for f in findings
            if f.status in {"resolved", "accepted_risk"}
            and f.resource_id in res_by_id
            and f.policy_id in policies_by_id
        }
        preset_results: list[dict[str, Any]] = []
        for preset in PREDEFINED_PRESETS.values():
            sim = run_what_if_simulation(
                scenario_slug=scenario.slug,
                seed=scenario.seed,
                resources=res_dicts,
                policies=pol_defs,
                risk_cfg=risk_cfg,
                controls=preset["controls"],
                resolved_keys=resolved_keys,
            )
            preset_results.append({"name": preset["name"], "sim": sim})
        saved = list(
            db.scalars(
                select(SimulationScenario)
                .where(SimulationScenario.scenario_id == scenario.id)
                .order_by(SimulationScenario.created_at.desc())
                .limit(5)
            ).all()
        )
        comp_sim = preset_results[-1]["sim"]
        max_gain = round(comp_sim.simulated.posture_score - comp_sim.current.posture_score, 1)
        kpis = [
            {"label": "Baseline Posture", "value": f"{comp_sim.current.posture_score:.1f}"},
            {"label": "Comprehensive Target", "value": f"{comp_sim.simulated.posture_score:.1f}"},
            {"label": "Max Simulated Gain", "value": f"+{max_gain:.1f} pts"},
            {"label": "Saved Scenarios", "value": f"{len(saved)}"},
        ]
        executive_summary = (
            f"What-If risk simulation comparison on '{scenario.name}' comparing immutable baseline "
            f"({comp_sim.current.posture_score:.1f}/100) against Minimum Investment, Balanced "
            f"Security, and Comprehensive Security (up to "
            f"{comp_sim.simulated.posture_score:.1f}/100) "
            "using full policy and risk engine recalculation."
        )
        chart_title = "Projected Security Posture Score by Scenario"
        chart_data = [
            {"label": "Baseline", "value": comp_sim.current.posture_score},
            *[
                {"label": p["name"].split()[0], "value": p["sim"].simulated.posture_score}
                for p in preset_results
            ],
        ]
        table_headers = ["Scenario", "Posture", "Gain", "Crit After", "Affected", "Est. CAD"]
        table_rows.append(
            [
                "Current Baseline",
                f"{comp_sim.current.posture_score:.1f}",
                "0.0",
                str(comp_sim.current.critical_findings),
                "0",
                "$0",
            ]
        )
        for p in preset_results:
            s = p["sim"]
            gain = round(s.simulated.posture_score - s.current.posture_score, 1)
            table_rows.append(
                [
                    p["name"],
                    f"{s.simulated.posture_score:.1f}",
                    f"+{gain:.1f}",
                    str(s.simulated.critical_findings),
                    str(s.affected_resources),
                    f"${s.estimated_cost_cad:,.0f}",
                ]
            )
        for sv in saved:
            base_p = float(sv.baseline_metrics_json.get("posture_score", 0.0))
            sim_p = float(sv.simulated_metrics_json.get("posture_score", 0.0))
            table_rows.append(
                [
                    f"Saved: {sv.name[:22]}",
                    f"{sim_p:.1f}",
                    f"+{round(sim_p - base_p, 1):.1f}",
                    str(sv.simulated_metrics_json.get("critical_findings", "-")),
                    str(sv.affected_resource_count),
                    f"${sv.estimated_effort_hours * 145:,.0f}",
                ]
            )
        recommendations = [
            (
                "Start with Minimum Investment hygiene controls (MFA, ownership, "
                "dormant cleanup) for quick posture gains."
            ),
            (
                "Use Balanced Security as a pragmatic multi-quarter target across "
                "encryption, logging, and backups."
            ),
            (
                "Pair What-If targets with the Budget Optimizer to respect real "
                "engineering-hour ceilings."
            ),
        ]

    else:  # remediation_progress
        st_counts = Counter(f.status for f in findings)
        total_f = len(findings)
        res_pct = round((st_counts.get("resolved", 0) / total_f) * 100.0, 1) if total_f else 100.0
        kpis = [
            {"label": "Total Tracked", "value": f"{total_f:,}"},
            {
                "label": "Resolved (Verified)",
                "value": f"{st_counts.get('resolved', 0)} ({res_pct}%)",
            },
            {
                "label": "In Progress / Review",
                "value": f"{st_counts.get('in_progress', 0) + st_counts.get('under_review', 0)}",
            },
            {"label": "Accepted Risk", "value": f"{st_counts.get('accepted_risk', 0)}"},
        ]
        executive_summary = (
            f"Remediation workflow progress across {total_f} findings in '{scenario.name}'. "
            f"{st_counts.get('resolved', 0)} findings ({res_pct}%) are resolved, "
            f"{st_counts.get('in_progress', 0)} are in progress, "
            f"{st_counts.get('under_review', 0)} "
            f"are under review, and {st_counts.get('open', 0)} remain open."
        )
        chart_title = "Findings by Remediation Status"
        chart_data = [
            {"label": "Open", "value": int(st_counts.get("open", 0))},
            {"label": "Review", "value": int(st_counts.get("under_review", 0))},
            {"label": "In Prog", "value": int(st_counts.get("in_progress", 0))},
            {"label": "Resolved", "value": int(st_counts.get("resolved", 0))},
            {"label": "Accepted", "value": int(st_counts.get("accepted_risk", 0))},
        ]
        table_headers = ["Finding", "Resource", "Severity", "Status", "Assignee", "Risk"]
        for f in findings[:35]:
            res = res_by_id.get(f.resource_id)
            table_rows.append(
                [
                    f"FND-{f.id:05d}",
                    res.resource_uid if res else "-",
                    f.severity.upper(),
                    f.status.replace("_", " ").title(),
                    (f.assignee or "Unassigned")[:20],
                    f"{f.risk_score:.1f}",
                ]
            )
        recommendations = [
            "Assign fictional owners and target deadlines to every open critical finding.",
            (
                "Verify every remediation through live policy re-evaluation rather "
                "than manual closure."
            ),
            (
                "Review all Accepted Risk items quarterly to confirm compensating "
                "controls remain effective."
            ),
        ]

    return {
        "report_type": report_type,
        "title": meta["title"],
        "subtitle": meta["subtitle"],
        "category": meta["category"],
        "generated_at": generated_at.isoformat(),
        "scenario_slug": scenario.slug,
        "scenario_name": scenario.name,
        "seed": scenario.seed,
        "kpis": kpis,
        "executive_summary": executive_summary,
        "chart_title": chart_title,
        "chart_data": chart_data,
        "table_headers": table_headers,
        "table_rows": table_rows,
        "recommendations": recommendations,
        "methodology": methodology,
        "limitations": limitations,
        "disclaimer": SIMULATED_DISCLAIMER,
    }


def render_report_csv(report: dict[str, Any]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(sanitize_csv_row(["OBSCURA Report", report["title"]]))
    writer.writerow(
        sanitize_csv_row(["Scenario", f"{report['scenario_name']} (seed={report['seed']})"])
    )
    writer.writerow(sanitize_csv_row(["Generated (UTC)", report["generated_at"]]))
    writer.writerow(sanitize_csv_row(["Disclaimer", report["disclaimer"]]))
    writer.writerow([])
    writer.writerow(sanitize_csv_row(report["table_headers"]))
    for row in report["table_rows"]:
        writer.writerow(sanitize_csv_row(row))
    return buf.getvalue()


def _make_obscura_logo_drawing(width: float = 200, height: float = 42) -> Drawing:
    """Create a crisp vector OBSCURA emblem + wordmark in ReportLab."""
    d = Drawing(width, height)
    # Sculptural overlapping ribbon emblem (inspired by OBSCURA brand mark)
    d.add(Circle(20, 21, 14, strokeColor=COL_LAVENDER, strokeWidth=2.6, fillColor=None))
    d.add(Circle(18, 20, 12.5, strokeColor=COL_BURGUNDY, strokeWidth=2.8, fillColor=None))
    d.add(Circle(20, 20, 7, strokeColor=COL_PURPLE, strokeWidth=1.8, fillColor=None))
    d.add(Circle(29, 29, 2.4, strokeColor=None, fillColor=COL_APRICOT))
    d.add(
        String(
            44,
            20,
            "OBSCURA",
            fontName="Times-Bold",
            fontSize=17,
            fillColor=COL_PLUM,
        )
    )
    d.add(
        String(
            44,
            9,
            "VISIBILITY INTO THE UNSEEN",
            fontName="Helvetica",
            fontSize=7,
            fillColor=COL_MUTED,
        )
    )
    return d


def _make_vector_chart(title: str, chart_data: list[dict[str, Any]]) -> Drawing:
    """Render a crisp editorial vector bar chart in OBSCURA's print-friendly palette."""
    w, h = 475, 185
    d = Drawing(w, h)
    d.add(
        Rect(
            0,
            0,
            w,
            h,
            rx=8,
            ry=8,
            fillColor=COL_CARD,
            strokeColor=COL_BORDER,
            strokeWidth=0.8,
        )
    )
    d.add(String(16, h - 22, title, fontName="Times-Bold", fontSize=11, fillColor=COL_PLUM))

    if not chart_data:
        d.add(String(16, h / 2, "No chart data available.", fontSize=9, fillColor=COL_MUTED))
        return d

    values = [float(item["value"]) for item in chart_data]
    labels = [str(item["label"])[:18] for item in chart_data]
    max_val = max(values) if values else 1.0
    if max_val <= 0:
        max_val = 10.0

    use_horizontal = len(labels) >= 5 and any(len(lbl) > 10 for lbl in labels)
    if use_horizontal:
        bc = HorizontalBarChart()
        bc.x = 115
        bc.y = 22
        bc.width = w - 140
        bc.height = h - 56
        bc.data = [values]
        bc.categoryAxis.categoryNames = labels
        bc.categoryAxis.labels.fontName = "Helvetica"
        bc.categoryAxis.labels.fontSize = 8
        bc.categoryAxis.labels.fillColor = COL_TEXT
        bc.valueAxis.valueMin = 0
        bc.valueAxis.valueMax = max(10.0, max_val * 1.15)
        bc.valueAxis.labels.fontName = "Helvetica"
        bc.valueAxis.labels.fontSize = 7.5
        bc.valueAxis.labels.fillColor = COL_MUTED
        bc.bars[0].fillColor = COL_BURGUNDY
        bc.bars[0].strokeColor = None
        d.add(bc)
    else:
        bc = VerticalBarChart()
        bc.x = 45
        bc.y = 28
        bc.width = w - 70
        bc.height = h - 62
        bc.data = [values]
        bc.categoryAxis.categoryNames = labels
        bc.categoryAxis.labels.fontName = "Helvetica"
        bc.categoryAxis.labels.fontSize = 8
        bc.categoryAxis.labels.fillColor = COL_TEXT
        bc.valueAxis.valueMin = 0
        bc.valueAxis.valueMax = max(10.0, max_val * 1.18)
        bc.valueAxis.labels.fontName = "Helvetica"
        bc.valueAxis.labels.fontSize = 7.5
        bc.valueAxis.labels.fillColor = COL_MUTED
        palette = [COL_CRIT, COL_APRICOT, COL_PURPLE, COL_LAVENDER, COL_BURGUNDY]
        for idx in range(len(values)):
            bc.bars[(0, idx)].fillColor = palette[idx % len(palette)]
            bc.bars[(0, idx)].strokeColor = None
        d.add(bc)

    # Decorative thin top accent bar
    p = Path(strokeColor=COL_BURGUNDY, strokeWidth=2)
    p.moveTo(16, h - 28)
    p.lineTo(72, h - 28)
    d.add(p)
    return d


class _NumberedCanvas(canvas.Canvas):
    """Canvas subclass that stamps editorial running headers and 'Page X of Y' footers."""

    def __init__(self, *args: Any, report_title: str = "OBSCURA Report", **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._saved_page_states: list[dict[str, Any]] = []
        self._report_title = report_title

    def showPage(self) -> None:
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self) -> None:
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_chrome(num_pages)
            super().showPage()
        super().save()

    def _draw_chrome(self, page_count: int) -> None:
        page_num = self._pageNumber
        width, height = letter
        # Subtle warm ivory top/bottom border lines on pages after cover
        if page_num > 1:
            self.saveState()
            self.setStrokeColor(COL_BORDER)
            self.setLineWidth(0.6)
            self.line(0.65 * inch, height - 0.55 * inch, width - 0.65 * inch, height - 0.55 * inch)
            self.setFont("Times-Bold", 8.5)
            self.setFillColor(COL_BURGUNDY)
            self.drawString(0.65 * inch, height - 0.45 * inch, "OBSCURA")
            self.setFont("Helvetica", 8)
            self.setFillColor(COL_MUTED)
            self.drawRightString(width - 0.65 * inch, height - 0.45 * inch, self._report_title)
            self.restoreState()

        # Footer with simulated disclaimer & exact page numbering on every page
        self.saveState()
        self.setStrokeColor(COL_BORDER)
        self.setLineWidth(0.6)
        self.line(0.65 * inch, 0.58 * inch, width - 0.65 * inch, 0.58 * inch)
        self.setFont("Helvetica", 7.5)
        self.setFillColor(COL_MUTED)
        self.drawString(
            0.65 * inch,
            0.40 * inch,
            "OBSCURA Synthetic Cloud Security Platform · Simulated Environment Report",
        )
        self.drawRightString(
            width - 0.65 * inch,
            0.40 * inch,
            f"Page {page_num} of {page_count}",
        )
        self.restoreState()


def render_report_pdf(report: dict[str, Any]) -> bytes:
    """Render a print-friendly OBSCURA PDF with cover, charts, tables, and page numbers."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        leftMargin=0.65 * inch,
        rightMargin=0.65 * inch,
        topMargin=0.78 * inch,
        bottomMargin=0.78 * inch,
        title=f"OBSCURA - {report['title']}",
        author="OBSCURA Cloud Security Platform",
    )

    styles = getSampleStyleSheet()
    st_cover_kicker = ParagraphStyle(
        "CoverKicker",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=9,
        textColor=COL_PURPLE,
        spaceAfter=8,
    )
    st_cover_title = ParagraphStyle(
        "CoverTitle",
        parent=styles["Title"],
        fontName="Times-Bold",
        fontSize=28,
        leading=34,
        textColor=COL_PLUM,
        alignment=0,
        spaceAfter=10,
    )
    st_cover_sub = ParagraphStyle(
        "CoverSub",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=12,
        leading=17,
        textColor=COL_MUTED,
        spaceAfter=22,
    )
    st_h2 = ParagraphStyle(
        "SectionH2",
        parent=styles["Heading2"],
        fontName="Times-Bold",
        fontSize=15,
        leading=20,
        textColor=COL_PLUM,
        spaceBefore=12,
        spaceAfter=6,
    )
    st_body = ParagraphStyle(
        "EditorialBody",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9.5,
        leading=14,
        textColor=COL_TEXT,
        spaceAfter=8,
    )
    st_small = ParagraphStyle(
        "SmallMuted",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.3,
        leading=12,
        textColor=COL_MUTED,
    )
    st_cell = ParagraphStyle(
        "TableCell",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=7.8,
        leading=10.5,
        textColor=COL_TEXT,
    )
    st_cell_hdr = ParagraphStyle(
        "TableCellHdr",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=8,
        leading=10.5,
        textColor=colors.white,
    )

    story: list[Any] = []

    # ==================== PAGE 1: PROFESSIONAL COVER PAGE ====================
    story.append(_make_obscura_logo_drawing())
    story.append(Spacer(1, 0.55 * inch))
    story.append(
        Paragraph(
            f"OBSCURA · {_xml_escape(report['category']).upper()} REPORT",
            st_cover_kicker,
        )
    )
    story.append(Paragraph(_xml_escape(report["title"]), st_cover_title))
    story.append(Paragraph(_xml_escape(report["subtitle"]), st_cover_sub))

    # Metadata block
    meta_rows = [
        ["Organization Scenario", f"{report['scenario_name']} ({report['scenario_slug']})"],
        ["Deterministic Dataset Seed", str(report["seed"])],
        ["Generated Timestamp (UTC)", report["generated_at"][:19].replace("T", " ") + " UTC"],
        ["Assessment Classification", "Simulated / Educational Cloud Security Dataset"],
    ]
    meta_table = Table(meta_rows, colWidths=[2.2 * inch, 4.9 * inch])
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), COL_IVORY),
                ("BOX", (0, 0), (-1, -1), 0.8, COL_BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, COL_BORDER),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (1, 0), (1, -1), "Helvetica"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("TEXTCOLOR", (0, 0), (0, -1), COL_BURGUNDY),
                ("TEXTCOLOR", (1, 0), (1, -1), COL_TEXT),
                ("TOPPADDING", (0, 0), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
            ]
        )
    )
    story.append(meta_table)
    story.append(Spacer(1, 0.35 * inch))

    # Cover KPI Strip
    if report["kpis"]:
        kpi_headers = [
            Paragraph(f"<b>{_xml_escape(k['label']).upper()}</b>", st_small) for k in report["kpis"]
        ]
        kpi_vals = [
            Paragraph(
                f"<font name='Times-Bold' size='14' color='#501B3D'>"
                f"{_xml_escape(k['value'])}</font>",
                st_body,
            )
            for k in report["kpis"]
        ]
        col_w = 7.1 * inch / len(report["kpis"])
        kpi_tbl = Table([kpi_headers, kpi_vals], colWidths=[col_w] * len(report["kpis"]))
        kpi_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), COL_CARD),
                    ("BOX", (0, 0), (-1, -1), 0.8, COL_BORDER),
                    ("LINEBEFORE", (1, 0), (-1, -1), 0.5, COL_BORDER),
                    ("TOPPADDING", (0, 0), (-1, 0), 8),
                    ("BOTTOMPADDING", (0, 1), (-1, 1), 10),
                    ("LEFTPADDING", (0, 0), (-1, -1), 9),
                ]
            )
        )
        story.append(kpi_tbl)
        story.append(Spacer(1, 0.45 * inch))

    # Cover Disclaimer Box
    disc_tbl = Table(
        [[Paragraph(_xml_escape(report["disclaimer"]), st_small)]],
        colWidths=[7.1 * inch],
    )
    disc_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), COL_BLUSH),
                ("BOX", (0, 0), (-1, -1), 0.8, COL_BURGUNDY),
                ("TOPPADDING", (0, 0), (-1, -1), 10),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
            ]
        )
    )
    story.append(disc_tbl)
    story.append(PageBreak())

    # ==================== PAGE 2+: EXECUTIVE SUMMARY, CHART & DATA ====================
    story.append(Paragraph("1. Executive Summary", st_h2))
    story.append(Paragraph(_xml_escape(report["executive_summary"]), st_body))
    story.append(Spacer(1, 0.1 * inch))

    story.append(Paragraph("2. Visual Posture & Distribution Analysis", st_h2))
    story.append(_make_vector_chart(report["chart_title"], report["chart_data"]))
    story.append(Spacer(1, 0.18 * inch))

    story.append(Paragraph("3. Detailed Records & Findings", st_h2))
    if report["table_headers"] and report["table_rows"]:
        ncols = len(report["table_headers"])
        col_w = 7.1 * inch / ncols
        tbl_data = [
            [Paragraph(_xml_escape(h), st_cell_hdr) for h in report["table_headers"]],
            *[
                [Paragraph(_xml_escape(cell), st_cell) for cell in row]
                for row in report["table_rows"][:30]
            ],
        ]
        detail_tbl = Table(tbl_data, colWidths=[col_w] * ncols, repeatRows=1)
        detail_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), COL_BURGUNDY),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, COL_IVORY]),
                    ("BOX", (0, 0), (-1, -1), 0.6, COL_BORDER),
                    ("INNERGRID", (0, 0), (-1, -1), 0.35, COL_BORDER),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ("LEFTPADDING", (0, 0), (-1, -1), 5),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ]
            )
        )
        story.append(detail_tbl)
        story.append(Spacer(1, 0.15 * inch))

    story.append(Paragraph("4. Recommended Defensive Improvements", st_h2))
    for idx, rec in enumerate(report["recommendations"], start=1):
        story.append(Paragraph(f"<b>{idx}.</b> {_xml_escape(rec)}", st_body))

    story.append(Paragraph("5. Methodology & Limitations", st_h2))
    story.append(Paragraph(f"<b>Methodology:</b> {_xml_escape(report['methodology'])}", st_body))
    story.append(Paragraph(f"<b>Limitations:</b> {_xml_escape(report['limitations'])}", st_body))
    story.append(Paragraph(f"<b>Disclaimer:</b> {_xml_escape(report['disclaimer'])}", st_small))

    doc.build(
        story,
        canvasmaker=lambda *args, **kwargs: _NumberedCanvas(
            *args,
            report_title=report["title"],
            **kwargs,
        ),
    )
    return buf.getvalue()
