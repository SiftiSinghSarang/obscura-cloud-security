from __future__ import annotations

import hashlib
import importlib.metadata
import io
import json
import math
import platform
import random
import sys
import time
import tracemalloc
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import numpy as np
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from scipy import stats as sp_stats

from app.engines.policy_engine import PolicyDefinition, evaluate_policy, load_policies
from app.engines.prioritizer_engine import SEVERITY_RANK, solve_knapsack_01
from app.engines.report_engine import (
    COL_BLUSH,
    COL_BORDER,
    COL_BURGUNDY,
    COL_CARD,
    COL_IVORY,
    COL_MUTED,
    COL_PLUM,
    COL_PURPLE,
    COL_TEXT,
    SIMULATED_DISCLAIMER,
    _make_obscura_logo_drawing,
    _make_vector_chart,
    _NumberedCanvas,
    _xml_escape,
)
from app.engines.risk_engine import (
    RiskModelSettings,
    aggregate_resource_risk,
    calculate_finding_risk,
    calculate_posture_score,
)
from app.engines.simulator_engine import SIMULATED_CAD_PER_HOUR
from app.engines.synthetic_generator import SyntheticEnvironment, generate_synthetic_environment

ALL_ALGORITHMS: tuple[str, ...] = (
    "severity_first",
    "context_aware",
    "risk_per_effort",
    "knapsack_01",
    "random_baseline",
)

ALGORITHM_COLORS: dict[str, str] = {
    "severity_first": "#9F1D35",
    "context_aware": "#7B2465",
    "risk_per_effort": "#FFAB65",
    "knapsack_01": "#501B3D",
    "random_baseline": "#9A8594",
}

FIXED_BUDGET_CAD_OPTIONS: tuple[float, ...] = (1000.0, 2500.0, 5000.0, 10000.0, 25000.0)
NORMALIZED_BUDGET_PCT_OPTIONS: tuple[float, ...] = (10.0, 25.0, 50.0, 75.0)
DATASET_SIZE_OPTIONS: tuple[int, ...] = (100, 300, 500, 1000)
SCENARIO_OPTIONS: tuple[str, ...] = ("startup", "ecommerce", "financial", "enterprise")

RESEARCH_METADATA: dict[str, Any] = {
    "research_question": (
        "How effectively does context-aware cloud security risk prioritization perform "
        "compared with traditional severity-based prioritization under constrained "
        "remediation budgets?"
    ),
    "primary_metric": {
        "key": "independent_impact_reduction",
        "name": "Independent Synthetic Impact Reduction (ISIR)",
        "rationale": (
            "Pre-registered primary evaluation metric designed to avoid circular evaluation: "
            "it scores remediated assets using orthogonal structural signals (topology blast "
            "radius, logarithmic synthetic PII exposure volume, production availability tier, "
            "and unweighted defense-in-depth layer deficit) rather than reusing OBSCURA's "
            "5-factor linear ranking weights."
        ),
    },
    "objectives": [
        "Quantify non-circular security impact reduction across five prioritization strategies "
        "under identical synthetic cloud baselines and constrained CAD/hour budgets.",
        "Measure paired statistical differences across at least 30 independent random seeds "
        "with assumption-checked hypothesis tests and Holm-Bonferroni correction.",
        "Characterize runtime and memory scaling across 100 to 1,000 synthetic resources.",
        "Test sensitivity of algorithm rankings to scoring weights, missing-data handling, "
        "and risk aggregation formulas.",
    ],
    "null_hypothesis": (
        "H0: Under identical constrained remediation budgets, there is no statistically "
        "significant paired difference in Independent Synthetic Impact Reduction (ISIR) "
        "between context-aware / optimization-based prioritization strategies and traditional "
        "severity-first prioritization across independently seeded synthetic cloud environments."
    ),
    "alternative_hypothesis": (
        "H1: Under constrained remediation budgets, context-aware and/or effort-aware "
        "optimization strategies achieve a statistically significant paired difference in "
        "Independent Synthetic Impact Reduction (ISIR) relative to severity-first prioritization."
    ),
    "variables": {
        "independent": [
            "Prioritization algorithm (Severity-First, Context-Aware, Risk-per-Effort, "
            "0/1 Knapsack, Random Baseline)",
            "Synthetic dataset size (100, 300, 500, 1,000 resources)",
            "Organization scenario profile (Startup, E-commerce, Financial, Enterprise)",
            "Remediation budget (Fixed CAD 1k-25k or Normalized 10%-75% of total cost)",
            "Risk model parameters (5-factor weights, missing-data strategy, aggregation method)",
        ],
        "dependent": [
            "Independent Synthetic Impact Reduction (ISIR — Primary Metric)",
            "Total OBSCURA weighted risk reduction",
            "Remaining critical findings & remaining risk index",
            "Business-critical resources improved & policy coverage improvement (%)",
            "Budget utilization (%), remediation efficiency, engineering hours consumed",
            "Algorithm execution time (ms) and peak Python memory allocation (KB)",
        ],
        "controlled": [
            "Identical starting synthetic environment per (scenario, size, seed) tuple",
            "Identical 28-policy defensive YAML catalog and disjoint per-resource bundle set",
            "Identical simulated engineering rate ($145 CAD/hr) and budget cap per trial",
            "Deterministic random seed per trial (and fixed seeded RNG for random baseline)",
        ],
    },
    "independent_impact_model": {
        "formula": (
            "Impact(r) = ProdTier(r) * (1 + ln(1 + deg(r))) * "
            "(1 + 0.35 * log10(1 + ExposedPII(r))) * (1 + 0.50 * MissingControlLayers(r))"
        ),
        "assumptions": [
            "Graph degree deg(r) from synthetic ResourceRelationship topology approximates "
            "lateral/operational blast radius independently of OBSCURA's linear weights.",
            "ExposedPII(r) equals the asset's synthetic PII record count if the asset lacks "
            "encryption at rest or has public exposure, else 0.",
            "ProdTier(r) = 2.0 for production stateful/database/application/IAM assets and "
            "1.0 for non-production or auxiliary assets.",
            "MissingControlLayers(r) counts missing foundational layers (encryption, MFA, "
            "backup, logging, segmentation) with uniform weight — distinct from policy severity.",
        ],
    },
    "limitations": [
        "All environments, asset topologies, PII counts, and effort estimates are synthetic; "
        "findings do not establish real-world organizational security effectiveness.",
        "Per-resource bundling prevents double-counting within a resource but assumes "
        "cross-resource remediation efforts are additive without shared project economies.",
        "0/1 Knapsack discretizes capacity in 0.5-hour units and optimizes OBSCURA's modeled "
        "risk reduction rather than directly optimizing the external independent impact metric.",
        "Interpretation of experimental results and final academic conclusions are left to "
        "the project author.",
    ],
    "algorithms": [
        {
            "key": "severity_first",
            "code": "Algorithm A",
            "name": "Severity-First Prioritization",
            "color": ALGORITHM_COLORS["severity_first"],
            "formulation": (
                "Rank disjoint resource bundles b_i by (max_severity_rank(b_i), "
                "critical_count(b_i), -effort(b_i)) and greedily select while cost <= B."
            ),
            "pseudocode": (
                "sort bundles descending by (severity_tier, critical_count)\n"
                "for b in bundles:\n"
                "  if spent_hours + b.hours <= H_cap and spent_cad + b.cad <= B:\n"
                "    select(b)"
            ),
            "time_complexity": "O(n log n)",
            "space_complexity": "O(n)",
            "assumptions": [
                "Severity tier alone reflects remediation urgency.",
                "Engineering effort differences within the same severity tier are secondary.",
            ],
            "advantages": [
                "Simple, intuitive triage widely used in vulnerability dashboards.",
                "Maximizes rapid closure of headline Critical alerts when budgets allow.",
            ],
            "limitations": [
                "Ignores business criticality, data sensitivity, blast radius, and effort cost.",
                "May exhaust limited budgets on expensive non-production critical alerts.",
            ],
        },
        {
            "key": "context_aware",
            "code": "Algorithm B",
            "name": "Context-Aware Weighted Risk Prioritization",
            "color": ALGORITHM_COLORS["context_aware"],
            "formulation": (
                "Rank disjoint resource bundles b_i descending by OBSCURA's 5-factor "
                "aggregated resource risk reduction DeltaR(b_i), greedily selecting within B."
            ),
            "pseudocode": (
                "sort bundles descending by (delta_risk, max_finding_risk)\n"
                "for b in bundles:\n"
                "  if spent_hours + b.hours <= H_cap and spent_cad + b.cad <= B:\n"
                "    select(b)"
            ),
            "time_complexity": "O(n log n)",
            "space_complexity": "O(n)",
            "assumptions": [
                "Contextual weights (severity, criticality, sensitivity, exposure, gap) capture "
                "relative asset importance.",
                "Per-resource bundles are disjoint under Dominant + Bounded Residual aggregation.",
            ],
            "advantages": [
                "Elevates production, restricted-data, and internet-exposed crown-jewel assets.",
                "Directly explainable via five normalized risk-factor contributions.",
            ],
            "limitations": [
                "Does not normalize risk reduction by engineering effort/cost.",
                "Sensitive to subjective weight calibration.",
            ],
        },
        {
            "key": "risk_per_effort",
            "code": "Algorithm C",
            "name": "Risk-Reduction-per-Effort Prioritization",
            "color": ALGORITHM_COLORS["risk_per_effort"],
            "formulation": (
                "Rank disjoint resource bundles descending by efficiency ratio "
                "rho_i = DeltaR(b_i) / effort_hours(b_i) and select greedily within budget B."
            ),
            "pseudocode": (
                "sort bundles descending by (delta_risk / effort_hours, delta_risk)\n"
                "for b in bundles:\n"
                "  if spent_hours + b.hours <= H_cap and spent_cad + b.cad <= B:\n"
                "    select(b)"
            ),
            "time_complexity": "O(n log n)",
            "space_complexity": "O(n)",
            "assumptions": [
                "Engineering hours are the primary binding constraint.",
                "Risk reduction per hour is comparable across control categories.",
            ],
            "advantages": [
                "Strong risk reduction per CAD spent across broad asset populations.",
                "Fast O(n log n) greedy execution even at 1,000+ resources.",
            ],
            "limitations": [
                "Greedy density ordering can leave unused budget gaps (sub-optimal packing).",
                "May defer high-effort critical production fixes in favor of quick hygiene wins.",
            ],
        },
        {
            "key": "knapsack_01",
            "code": "Algorithm D",
            "name": "0/1 Knapsack Optimization",
            "color": ALGORITHM_COLORS["knapsack_01"],
            "formulation": (
                "Maximize sum(x_i * DeltaR(b_i)) subject to sum(x_i * w_i) <= C, x_i in {0, 1}, "
                "using exact DP over disjoint resource bundles with 0.5h discretized capacity C."
            ),
            "pseudocode": (
                "C = min(floor(B / rate), H_cap) * 2  # 0.5h units\n"
                "for i in 1..n:\n"
                "  for c in 0..C:\n"
                "    dp[i][c] = max(dp[i-1][c], dp[i-1][c-w_i] + v_i)\n"
                "backtrack optimal subset S*"
            ),
            "time_complexity": "O(n * C)",
            "space_complexity": "O(n * C)",
            "assumptions": [
                "Disjoint per-resource bundles make risk reductions strictly additive.",
                "Effort estimates can be discretized to 0.5-hour increments cleanly.",
            ],
            "advantages": [
                "Provably globally optimal for OBSCURA total modeled risk reduction under cap C.",
                "Eliminates greedy budget packing inefficiencies.",
            ],
            "limitations": [
                "Pseudo-polynomial O(n * C) memory/time grows with very large budgets.",
                "Optimizes aggregate modeled risk reduction, not necessarily critical alert count.",
            ],
        },
        {
            "key": "random_baseline",
            "code": "Baseline E",
            "name": "Reproducible Random Selection",
            "color": ALGORITHM_COLORS["random_baseline"],
            "formulation": (
                "Shuffle disjoint resource bundles with deterministic RNG(seed + 99991) "
                "and select feasible bundles sequentially until budget B is exhausted."
            ),
            "pseudocode": (
                "rng = Random(seed + 99991)\n"
                "shuffled = rng.sample(bundles, len(bundles))\n"
                "for b in shuffled:\n"
                "  if fits(b, remaining_budget): select(b)"
            ),
            "time_complexity": "O(n)",
            "space_complexity": "O(n)",
            "assumptions": [
                "Represents an unguided, non-prioritized remediation baseline.",
            ],
            "advantages": [
                "Provides a rigorous lower-bound control verifying all strategies beat chance.",
                "Strictly deterministic per trial seed.",
            ],
            "limitations": [
                "Not intended for operational remediation use.",
            ],
        },
    ],
}


def get_runtime_environment_info() -> dict[str, str]:
    """Capture hardware and software dependency versions for reproducibility manifests."""

    def _ver(pkg: str) -> str:
        try:
            return importlib.metadata.version(pkg)
        except importlib.metadata.PackageNotFoundError:
            return "unknown"

    return {
        "python_version": sys.version.split()[0],
        "platform": platform.platform(),
        "machine": platform.machine(),
        "processor": platform.processor() or platform.machine(),
        "numpy_version": _ver("numpy"),
        "scipy_version": _ver("scipy"),
        "opendp_version": _ver("opendp"),
        "reportlab_version": _ver("reportlab"),
        "fastapi_version": _ver("fastapi"),
        "sqlalchemy_version": _ver("sqlalchemy"),
        "obscura_version": "0.7.0-phase7",
    }


def compute_dataset_checksum(env: SyntheticEnvironment) -> str:
    """Compute a deterministic SHA-256 fingerprint of a generated synthetic dataset."""
    canonical = [
        (
            r["resource_uid"],
            r["provider"],
            r["resource_type"],
            r["environment"],
            r["business_criticality"],
            r["data_sensitivity"],
            r["exposure_level"],
            r["encryption_at_rest"],
            r["logging_enabled"],
            r["backup_enabled"],
        )
        for r in sorted(env.resources, key=lambda x: str(x["resource_uid"]))
    ]
    payload = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


@dataclass(frozen=True)
class ResourceBundle:
    """Disjoint per-resource remediation bundle preventing within-resource double-counting."""

    resource_uid: str
    findings: list[dict[str, Any]]
    total_effort_hours: float
    total_cost_cad: float
    risk_reduction: float
    max_finding_risk: float
    max_severity_rank: int
    critical_count: int
    efficiency_per_hour: float


def build_resource_bundles(
    open_findings: list[dict[str, Any]],
    *,
    risk_cfg: RiskModelSettings,
    hourly_rate_cad: float = SIMULATED_CAD_PER_HOUR,
) -> list[ResourceBundle]:
    """Group open findings into disjoint per-resource bundles with exact aggregated risk drop."""
    by_uid: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for f in open_findings:
        by_uid[str(f["resource_uid"])].append(f)

    bundles: list[ResourceBundle] = []
    for uid in sorted(by_uid.keys()):
        flist = by_uid[uid]
        scores = [float(f["risk_score"]) for f in flist]
        agg_risk = aggregate_resource_risk(
            scores,
            method=risk_cfg.aggregation_method,
            alpha=risk_cfg.residual_alpha,
        )
        hours = round(sum(max(0.5, float(f["effort_hours"])) for f in flist), 2)
        cost = round(hours * hourly_rate_cad, 2)
        max_sev = max(SEVERITY_RANK.get(str(f["severity"]), 1) for f in flist)
        crit_cnt = sum(1 for f in flist if f["severity"] == "critical")
        eff = round(agg_risk / hours, 4) if hours > 0 else 0.0
        bundles.append(
            ResourceBundle(
                resource_uid=uid,
                findings=flist,
                total_effort_hours=hours,
                total_cost_cad=cost,
                risk_reduction=round(agg_risk, 4),
                max_finding_risk=max(scores),
                max_severity_rank=max_sev,
                critical_count=crit_cnt,
                efficiency_per_hour=eff,
            )
        )
    return bundles


@dataclass
class PreparedDataset:
    scenario_slug: str
    dataset_size: int
    seed: int
    checksum: str
    bundles: list[ResourceBundle]
    total_remediation_cost_cad: float
    total_remediation_hours: float
    baseline_posture: float
    baseline_overall_risk: float
    baseline_critical_findings: int
    baseline_open_findings: int
    applicable_evaluations: int
    passed_evaluations: int
    crit_by_uid: dict[str, str]
    base_res_risks: dict[str, float]
    impact_by_uid: dict[str, float]
    total_baseline_impact: float
    pii_exposed_by_uid: dict[str, float]
    degree_by_uid: dict[str, int]


def prepare_synthetic_dataset(
    *,
    scenario_slug: str,
    dataset_size: int,
    seed: int,
    policies: list[PolicyDefinition] | None = None,
    risk_cfg: RiskModelSettings | None = None,
    hourly_rate_cad: float = SIMULATED_CAD_PER_HOUR,
) -> PreparedDataset:
    """
    Generate a reproducible synthetic environment in memory, evaluate all enabled policies,
    build disjoint resource bundles, and compute the orthogonal Independent Impact Model.
    """
    pols = policies if policies is not None else [p for p in load_policies() if p.enabled]
    cfg = risk_cfg if risk_cfg is not None else RiskModelSettings()

    env = generate_synthetic_environment(
        scenario_slug,
        seed=seed,
        target_resource_count=dataset_size,
    )
    checksum = compute_dataset_checksum(env)

    # Graph degree (blast radius proxy) from synthetic ResourceRelationship topology
    degree_by_uid: Counter[str] = Counter()
    for rel in env.relationships:
        degree_by_uid[str(rel["source_uid"])] += 1
        degree_by_uid[str(rel["target_uid"])] += 1

    # Synthetic PII record volume by resource UID
    pii_records_by_uid: dict[str, int] = defaultdict(int)
    for pa in env.privacy_assets:
        pii_records_by_uid[str(pa["resource_uid"])] += int(pa["synthetic_record_count"])

    open_findings: list[dict[str, Any]] = []
    crit_by_uid: dict[str, str] = {}
    base_res_risks: dict[str, float] = {}
    impact_by_uid: dict[str, float] = {}
    pii_exposed_by_uid: dict[str, float] = {}

    applicable_total = 0
    passed_total = 0
    fid_counter = 1

    for res in env.resources:
        uid = str(res["resource_uid"])
        crit_by_uid[uid] = str(res["business_criticality"])
        evals_for_res = []
        res_app = 0
        res_fail = 0
        for pdef in pols:
            ev = evaluate_policy(res, pdef)
            evals_for_res.append((pdef, ev))
            if ev.outcome != "not_applicable":
                res_app += 1
                applicable_total += 1
                if ev.outcome == "pass":
                    passed_total += 1
                else:
                    res_fail += 1

        control_gap = round((res_fail / res_app) * 100.0, 2) if res_app > 0 else 0.0
        res_finding_scores: list[float] = []
        failed_categories: set[str] = set()

        for pdef, ev in evals_for_res:
            if ev.outcome in {"fail", "unknown"}:
                risk_res = calculate_finding_risk(
                    resource_uid=uid,
                    policy_code=pdef.policy_code,
                    severity=pdef.severity,
                    business_criticality=res["business_criticality"],
                    data_sensitivity=res["data_sensitivity"],
                    exposure_level=res["exposure_level"],
                    control_coverage_gap=control_gap,
                    settings=cfg,
                    has_missing_telemetry=ev.missing_attribute,
                )
                res_finding_scores.append(risk_res.risk_score)
                failed_categories.add(pdef.category)
                open_findings.append(
                    {
                        "id": fid_counter,
                        "resource_uid": uid,
                        "resource_name": res["name"],
                        "provider": res["provider"],
                        "environment": res["environment"],
                        "policy_code": pdef.policy_code,
                        "title": pdef.title,
                        "category": pdef.category,
                        "severity": pdef.severity,
                        "risk_score": risk_res.risk_score,
                        "effort_hours": pdef.effort_hours,
                    }
                )
                fid_counter += 1

        base_res_risks[uid] = aggregate_resource_risk(
            res_finding_scores,
            method=cfg.aggregation_method,
            alpha=cfg.residual_alpha,
        )

        # Orthogonal Independent Synthetic Impact Score (does NOT reuse 5-factor linear weights)
        if res_finding_scores:
            deg = int(degree_by_uid.get(uid, 0))
            is_prod_core = res["environment"] == "prod" and res["resource_type"] in {
                "managed_database",
                "storage_bucket",
                "application",
                "identity_account",
                "backup_resource",
            }
            prod_mult = 2.0 if is_prod_core else 1.0
            pii_cnt = pii_records_by_uid.get(uid, 0)
            pii_unprotected = (
                pii_cnt
                if (res["encryption_at_rest"] is not True or res["exposure_level"] == "public")
                else 0
            )
            pii_exposed_by_uid[uid] = float(pii_unprotected)

            # Count distinct foundational defense-in-depth layers missing
            layer_groups = {"encryption", "mfa", "backup", "logging", "environment_separation"}
            missing_layers = len(failed_categories.intersection(layer_groups))

            impact = (
                prod_mult
                * (1.0 + math.log1p(deg))
                * (1.0 + 0.35 * math.log10(1.0 + pii_unprotected))
                * (1.0 + 0.50 * missing_layers)
            )
            impact_by_uid[uid] = round(impact, 4)
        else:
            impact_by_uid[uid] = 0.0
            pii_exposed_by_uid[uid] = 0.0

    bundles = build_resource_bundles(
        open_findings,
        risk_cfg=cfg,
        hourly_rate_cad=hourly_rate_cad,
    )
    total_hours = round(sum(b.total_effort_hours for b in bundles), 2)
    total_cost = round(total_hours * hourly_rate_cad, 2)
    baseline_posture, baseline_risk = calculate_posture_score(base_res_risks, crit_by_uid)
    baseline_crit = sum(1 for f in open_findings if f["severity"] == "critical")

    return PreparedDataset(
        scenario_slug=scenario_slug,
        dataset_size=dataset_size,
        seed=seed,
        checksum=checksum,
        bundles=bundles,
        total_remediation_cost_cad=total_cost,
        total_remediation_hours=total_hours,
        baseline_posture=baseline_posture,
        baseline_overall_risk=baseline_risk,
        baseline_critical_findings=baseline_crit,
        baseline_open_findings=len(open_findings),
        applicable_evaluations=applicable_total,
        passed_evaluations=passed_total,
        crit_by_uid=crit_by_uid,
        base_res_risks=base_res_risks,
        impact_by_uid=impact_by_uid,
        total_baseline_impact=round(sum(impact_by_uid.values()), 4),
        pii_exposed_by_uid=pii_exposed_by_uid,
        degree_by_uid=dict(degree_by_uid),
    )


def _select_bundles_for_algorithm(
    algorithm: str,
    bundles: list[ResourceBundle],
    *,
    budget_cad: float,
    max_hours: float,
    hourly_rate_cad: float,
    seed: int,
) -> list[ResourceBundle]:
    """Run a single prioritization algorithm on disjoint bundles within strict budget/hour caps."""
    if budget_cad <= 0.0 or max_hours <= 0.0 or not bundles:
        return []

    if algorithm == "knapsack_01":
        # Discretize capacity to 0.5-hour units (up to 20,000 units = 10,000 hours so large
        # normalized budgets at N=1,000+ are solved exactly without artificial capacity truncation)
        cap_hours = min(max_hours, budget_cad / hourly_rate_cad) if hourly_rate_cad > 0 else 0.0
        cap_units = min(20000, max(0, int(math.floor(cap_hours * 2.0 + 1e-9))))
        items = [
            (
                b.resource_uid,
                max(1, int(round(b.total_effort_hours * 2.0))),
                b.risk_reduction,
            )
            for b in bundles
        ]
        chosen_ids = set(solve_knapsack_01(items, cap_units))
        return [b for b in bundles if b.resource_uid in chosen_ids]

    if algorithm == "severity_first":
        ordered = sorted(
            bundles,
            key=lambda b: (
                -b.max_severity_rank,
                -b.critical_count,
                -b.risk_reduction,
                b.total_effort_hours,
                b.resource_uid,
            ),
        )
    elif algorithm == "context_aware":
        ordered = sorted(
            bundles,
            key=lambda b: (
                -b.risk_reduction,
                -b.max_finding_risk,
                b.total_effort_hours,
                b.resource_uid,
            ),
        )
    elif algorithm == "risk_per_effort":
        ordered = sorted(
            bundles,
            key=lambda b: (
                -b.efficiency_per_hour,
                -b.risk_reduction,
                b.total_effort_hours,
                b.resource_uid,
            ),
        )
    elif algorithm == "random_baseline":
        rng = random.Random(seed + 99991)  # noqa: S311 - reproducible research control baseline
        ordered = list(bundles)
        rng.shuffle(ordered)
    else:
        raise ValueError(f"Unknown algorithm: {algorithm}")

    selected: list[ResourceBundle] = []
    used_h = 0.0
    used_cad = 0.0
    for b in ordered:
        if used_h + b.total_effort_hours <= max_hours + 1e-9 and (
            used_cad + b.total_cost_cad <= budget_cad + 1e-6
        ):
            selected.append(b)
            used_h += b.total_effort_hours
            used_cad += b.total_cost_cad
    return selected


def evaluate_trial(
    prepared: PreparedDataset,
    *,
    algorithm: str,
    budget_cad: float,
    budget_label: str,
    hourly_rate_cad: float = SIMULATED_CAD_PER_HOUR,
    measure_memory: bool = True,
) -> dict[str, Any]:
    """Execute one algorithm on one prepared synthetic dataset and compute all 10 metrics."""
    max_hours = round(budget_cad / hourly_rate_cad, 4) if hourly_rate_cad > 0 else 0.0

    peak_mem_kb = 0.0
    started_trace = False
    if measure_memory and not tracemalloc.is_tracing():
        tracemalloc.start()
        started_trace = True
    elif measure_memory:
        tracemalloc.reset_peak()

    t0 = time.perf_counter()
    selected = _select_bundles_for_algorithm(
        algorithm,
        prepared.bundles,
        budget_cad=budget_cad,
        max_hours=max_hours,
        hourly_rate_cad=hourly_rate_cad,
        seed=prepared.seed,
    )
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    if measure_memory:
        _, peak_bytes = tracemalloc.get_traced_memory()
        peak_mem_kb = round(peak_bytes / 1024.0, 2)
        if started_trace:
            tracemalloc.stop()

    selected_uids = {b.resource_uid for b in selected}
    total_risk_red = round(sum(b.risk_reduction for b in selected), 2)
    hours_used = round(sum(b.total_effort_hours for b in selected), 2)
    cost_used = round(sum(b.total_cost_cad for b in selected), 2)
    crit_resolved = sum(b.critical_count for b in selected)
    findings_resolved = sum(len(b.findings) for b in selected)

    # Independent non-circular metrics
    impact_red = round(sum(prepared.impact_by_uid.get(uid, 0.0) for uid in selected_uids), 3)
    pii_red = round(sum(prepared.pii_exposed_by_uid.get(uid, 0.0) for uid in selected_uids), 1)
    centrality_red = round(
        sum(
            math.log1p(prepared.degree_by_uid.get(uid, 0)) * prepared.base_res_risks.get(uid, 0.0)
            for uid in selected_uids
        ),
        2,
    )
    biz_crit_improved = sum(
        1 for uid in selected_uids if prepared.crit_by_uid.get(uid) in {"critical", "high"}
    )

    after_risks = {
        uid: (0.0 if uid in selected_uids else r) for uid, r in prepared.base_res_risks.items()
    }
    posture_after, remaining_risk_idx = calculate_posture_score(after_risks, prepared.crit_by_uid)

    policy_cov_before = (
        (prepared.passed_evaluations / prepared.applicable_evaluations) * 100.0
        if prepared.applicable_evaluations > 0
        else 100.0
    )
    policy_cov_after = (
        ((prepared.passed_evaluations + findings_resolved) / prepared.applicable_evaluations)
        * 100.0
        if prepared.applicable_evaluations > 0
        else 100.0
    )
    policy_cov_delta = round(policy_cov_after - policy_cov_before, 2)
    budget_util_pct = round((cost_used / budget_cad) * 100.0, 1) if budget_cad > 0 else 0.0
    efficiency_per_1k = round(impact_red / (cost_used / 1000.0), 3) if cost_used > 0 else 0.0
    risk_eff_per_1k = round(total_risk_red / (cost_used / 1000.0), 2) if cost_used > 0 else 0.0

    return {
        "scenario_slug": prepared.scenario_slug,
        "dataset_size": prepared.dataset_size,
        "seed": prepared.seed,
        "dataset_checksum": prepared.checksum[:16],
        "budget_label": budget_label,
        "budget_cad": round(budget_cad, 2),
        "budget_hours": round(max_hours, 2),
        "strategy": algorithm,
        "independent_impact_reduction": impact_red,
        "total_risk_reduction": total_risk_red,
        "remaining_critical_findings": max(0, prepared.baseline_critical_findings - crit_resolved),
        "critical_findings_resolved": crit_resolved,
        "business_critical_resources_improved": biz_crit_improved,
        "resources_improved": len(selected_uids),
        "policy_coverage_improvement_pct": policy_cov_delta,
        "budget_consumed_cad": cost_used,
        "budget_utilization_pct": budget_util_pct,
        "remediation_efficiency": efficiency_per_1k,
        "risk_efficiency_per_1k_cad": risk_eff_per_1k,
        "remaining_risk_index": remaining_risk_idx,
        "projected_posture_score": posture_after,
        "baseline_posture_score": prepared.baseline_posture,
        "engineering_hours_consumed": hours_used,
        "execution_time_ms": elapsed_ms,
        "peak_memory_kb": peak_mem_kb,
        "pii_exposure_reduced": pii_red,
        "graph_centrality_risk_reduced": centrality_red,
        "selected_resource_uids": sorted(selected_uids),
    }


def _holm_bonferroni(raw_p_values: list[float]) -> list[float]:
    """Apply Holm-Bonferroni step-down multiple-comparison p-value adjustment."""
    m = len(raw_p_values)
    if m == 0:
        return []
    indexed = sorted(enumerate(raw_p_values), key=lambda x: x[1])
    adjusted = [1.0] * m
    running_max = 0.0
    for rank, (orig_idx, p_val) in enumerate(indexed):
        factor = m - rank
        adj = min(1.0, max(running_max, p_val * factor))
        running_max = adj
        adjusted[orig_idx] = round(adj, 6)
    return adjusted


def compute_summary_and_paired_statistics(
    trials: list[dict[str, Any]],
    *,
    metric: str = "independent_impact_reduction",
    baseline_strategy: str = "severity_first",
) -> dict[str, Any]:
    """
    Compute descriptive statistics, exact Student-t 95% CIs, Shapiro-Wilk normality checks,
    paired t-tests / Wilcoxon signed-rank tests, effect sizes, and Holm-Bonferroni correction.
    """
    by_strategy: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for t in trials:
        by_strategy[str(t["strategy"])].append(t)

    strategies_present = [a for a in ALL_ALGORITHMS if a in by_strategy]

    descriptive: list[dict[str, Any]] = []
    for strat in strategies_present:
        vals = np.array([float(t[metric]) for t in by_strategy[strat]], dtype=float)
        n = len(vals)
        mean_v = float(np.mean(vals)) if n else 0.0
        median_v = float(np.median(vals)) if n else 0.0
        std_v = float(np.std(vals, ddof=1)) if n > 1 else 0.0
        q1 = float(np.percentile(vals, 25)) if n else 0.0
        q3 = float(np.percentile(vals, 75)) if n else 0.0
        iqr = q3 - q1

        if n > 1 and std_v > 0:
            se = std_v / math.sqrt(n)
            t_crit = float(sp_stats.t.ppf(0.975, df=n - 1))
            ci_low = mean_v - t_crit * se
            ci_high = mean_v + t_crit * se
        else:
            ci_low = mean_v
            ci_high = mean_v

        descriptive.append(
            {
                "strategy": strat,
                "n": n,
                "mean": round(mean_v, 3),
                "median": round(median_v, 3),
                "std": round(std_v, 3),
                "min": round(float(np.min(vals)), 3) if n else 0.0,
                "q1": round(q1, 3),
                "q3": round(q3, 3),
                "max": round(float(np.max(vals)), 3) if n else 0.0,
                "iqr": round(iqr, 3),
                "ci95_low": round(ci_low, 3),
                "ci95_high": round(ci_high, 3),
                "avg_risk_reduction": round(
                    float(np.mean([t["total_risk_reduction"] for t in by_strategy[strat]])), 2
                ),
                "avg_remaining_critical": round(
                    float(np.mean([t["remaining_critical_findings"] for t in by_strategy[strat]])),
                    2,
                ),
                "avg_biz_crit_improved": round(
                    float(
                        np.mean(
                            [t["business_critical_resources_improved"] for t in by_strategy[strat]]
                        )
                    ),
                    2,
                ),
                "avg_policy_cov_delta": round(
                    float(
                        np.mean([t["policy_coverage_improvement_pct"] for t in by_strategy[strat]])
                    ),
                    2,
                ),
                "avg_budget_util_pct": round(
                    float(np.mean([t["budget_utilization_pct"] for t in by_strategy[strat]])), 1
                ),
                "avg_efficiency": round(
                    float(np.mean([t["remediation_efficiency"] for t in by_strategy[strat]])), 3
                ),
                "avg_runtime_ms": round(
                    float(np.mean([t["execution_time_ms"] for t in by_strategy[strat]])), 3
                ),
                "avg_memory_kb": round(
                    float(np.mean([t["peak_memory_kb"] for t in by_strategy[strat]])), 2
                ),
            }
        )

    # Align paired observations by (scenario_slug, dataset_size, seed, budget_label)
    paired_lookup: dict[tuple[str, int, int, str], dict[str, float]] = defaultdict(dict)
    for t in trials:
        key = (
            str(t["scenario_slug"]),
            int(t["dataset_size"]),
            int(t["seed"]),
            str(t["budget_label"]),
        )
        paired_lookup[key][str(t["strategy"])] = float(t[metric])

    comparisons: list[dict[str, Any]] = []
    raw_p_list: list[float] = []

    ref = (
        baseline_strategy
        if baseline_strategy in strategies_present
        else (strategies_present[0] if strategies_present else "")
    )

    for strat in strategies_present:
        if strat == ref:
            continue
        x_vals: list[float] = []
        y_vals: list[float] = []
        for pair in paired_lookup.values():
            if strat in pair and ref in pair:
                x_vals.append(pair[strat])
                y_vals.append(pair[ref])

        n_pairs = len(x_vals)
        if n_pairs < 2:
            continue

        x_arr = np.array(x_vals, dtype=float)
        y_arr = np.array(y_vals, dtype=float)
        diffs = x_arr - y_arr
        mean_diff = float(np.mean(diffs))
        median_diff = float(np.median(diffs))
        std_diff = float(np.std(diffs, ddof=1))

        # 95% CI on mean paired difference
        if std_diff > 0:
            se_d = std_diff / math.sqrt(n_pairs)
            t_crit = float(sp_stats.t.ppf(0.975, df=n_pairs - 1))
            diff_ci_low = mean_diff - t_crit * se_d
            diff_ci_high = mean_diff + t_crit * se_d
        else:
            diff_ci_low = mean_diff
            diff_ci_high = mean_diff

        # Check normality of paired differences with Shapiro-Wilk (requires n >= 3 & non-zero std)
        shapiro_p: float | None = None
        normal_assumption_met = False
        if n_pairs >= 3 and std_diff > 1e-12:
            _, sw_p = sp_stats.shapiro(diffs)
            shapiro_p = round(float(sw_p), 6)
            normal_assumption_met = bool(sw_p >= 0.05)

        # Paired t-test & Cohen's d_z
        if std_diff > 1e-12:
            t_stat, t_p = sp_stats.ttest_rel(x_arr, y_arr)
            t_p_val = float(t_p)
            cohens_dz = round(mean_diff / std_diff, 3)
        else:
            t_stat, t_p_val, cohens_dz = 0.0, 1.0, 0.0

        # Wilcoxon signed-rank test & rank-biserial effect size r
        non_zero_diffs = diffs[np.abs(diffs) > 1e-12]
        if len(non_zero_diffs) >= 1:
            try:
                w_stat, w_p = sp_stats.wilcoxon(non_zero_diffs, zero_method="wilcox")
                w_p_val = float(w_p)
                ranks = sp_stats.rankdata(np.abs(non_zero_diffs))
                r_plus = float(np.sum(ranks[non_zero_diffs > 0]))
                r_minus = float(np.sum(ranks[non_zero_diffs < 0]))
                denom = r_plus + r_minus
                rank_biserial_r = round((r_plus - r_minus) / denom, 3) if denom > 0 else 0.0
            except ValueError:
                w_stat, w_p_val, rank_biserial_r = 0.0, 1.0, 0.0
        else:
            w_stat, w_p_val, rank_biserial_r = 0.0, 1.0, 0.0

        selected_test = (
            "Paired t-test (normality not rejected)"
            if normal_assumption_met
            else "Wilcoxon signed-rank (non-normal / small-n safe)"
        )
        selected_p = t_p_val if normal_assumption_met else w_p_val
        raw_p_list.append(selected_p)

        # Percentage improvement strictly guarded against zero or negative baseline mean
        ref_mean = float(np.mean(y_arr))
        pct_imp = round((mean_diff / ref_mean) * 100.0, 2) if ref_mean > 1e-9 else None

        comparisons.append(
            {
                "strategy": strat,
                "baseline": ref,
                "n_pairs": n_pairs,
                "mean_difference": round(mean_diff, 3),
                "median_difference": round(median_diff, 3),
                "diff_ci95_low": round(diff_ci_low, 3),
                "diff_ci95_high": round(diff_ci_high, 3),
                "pct_improvement": pct_imp,
                "shapiro_wilk_p": shapiro_p,
                "normality_met": normal_assumption_met,
                "selected_test": selected_test,
                "t_statistic": round(float(t_stat), 4),
                "t_p_value": round(t_p_val, 6),
                "wilcoxon_statistic": round(float(w_stat), 4),
                "wilcoxon_p_value": round(w_p_val, 6),
                "raw_p_value": round(selected_p, 6),
                "p_adjusted_holm": 1.0,
                "cohens_dz": cohens_dz,
                "rank_biserial_r": rank_biserial_r,
            }
        )

    adjusted_ps = _holm_bonferroni(raw_p_list)
    for comp, adj_p in zip(comparisons, adjusted_ps, strict=False):
        comp["p_adjusted_holm"] = adj_p

    return {
        "metric": metric,
        "baseline_strategy": ref,
        "multiple_comparison_method": "Holm-Bonferroni step-down adjustment",
        "uncertainty_note": (
            "Statistical tests evaluate paired differences on synthetic environments only. "
            "Small sample sizes (<30 seeds in Quick Mode) produce wider confidence intervals "
            "and lower statistical power; interpret p-values alongside effect sizes and CIs."
        ),
        "descriptive": descriptive,
        "paired_comparisons": comparisons,
    }


def build_research_charts(trials: list[dict[str, Any]]) -> dict[str, Any]:
    """Build structured datasets for all 8 interactive Research Lab visualizations."""
    if not trials:
        return {
            "bar_comparison": [],
            "budget_curve": [],
            "scaling_runtime": [],
            "box_plot": [],
            "efficiency_heatmap": [],
            "remaining_risk": [],
            "confidence_intervals": [],
            "resource_improvements": [],
        }

    stats_primary = compute_summary_and_paired_statistics(
        trials,
        metric="independent_impact_reduction",
    )
    desc = stats_primary["descriptive"]

    # 1. Algorithm comparison bar chart
    bar_comparison = [
        {
            "strategy": d["strategy"],
            "independent_impact_reduction": d["mean"],
            "total_risk_reduction": d["avg_risk_reduction"],
            "color": ALGORITHM_COLORS.get(d["strategy"], "#501B3D"),
        }
        for d in desc
    ]

    # 2. Risk & Impact Reduction vs. Budget Curve
    by_budget: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    budget_order_val: dict[str, float] = {}
    for t in trials:
        lbl = str(t["budget_label"])
        budget_order_val[lbl] = float(t["budget_cad"])
        by_budget[lbl][str(t["strategy"])].append(float(t["independent_impact_reduction"]))

    budget_curve = []
    for lbl in sorted(by_budget.keys(), key=lambda k: budget_order_val.get(k, 0.0)):
        row: dict[str, Any] = {"budget_label": lbl, "budget_cad": round(budget_order_val[lbl], 0)}
        for strat, vals in by_budget[lbl].items():
            row[strat] = round(float(np.mean(vals)), 3)
        budget_curve.append(row)

    # 3. Execution Time & Memory vs. Dataset Size
    by_size: dict[int, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    by_size_mem: dict[int, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    for t in trials:
        sz = int(t["dataset_size"])
        by_size[sz][str(t["strategy"])].append(float(t["execution_time_ms"]))
        by_size_mem[sz][str(t["strategy"])].append(float(t["peak_memory_kb"]))

    scaling_runtime = []
    for sz in sorted(by_size.keys()):
        row = {"dataset_size": sz}
        for strat, vals in by_size[sz].items():
            row[strat] = round(float(np.mean(vals)), 3)
            row[f"{strat}_mem_kb"] = round(float(np.mean(by_size_mem[sz][strat])), 1)
        scaling_runtime.append(row)

    # 4. Box plot summary distributions
    box_plot = [
        {
            "strategy": d["strategy"],
            "min": d["min"],
            "q1": d["q1"],
            "median": d["median"],
            "q3": d["q3"],
            "max": d["max"],
            "mean": d["mean"],
            "color": ALGORITHM_COLORS.get(d["strategy"], "#501B3D"),
        }
        for d in desc
    ]

    # 5. Budget Efficiency Heatmap (algorithm x budget_label)
    eff_grid: dict[tuple[str, str], list[float]] = defaultdict(list)
    for t in trials:
        eff_grid[(str(t["strategy"]), str(t["budget_label"]))].append(
            float(t["remediation_efficiency"])
        )
    ordered_budgets = sorted(by_budget.keys(), key=lambda k: budget_order_val.get(k, 0.0))
    efficiency_heatmap = []
    for strat in [d["strategy"] for d in desc]:
        cells = []
        for lbl in ordered_budgets:
            vals = eff_grid.get((strat, lbl), [])
            cells.append(
                {
                    "budget_label": lbl,
                    "efficiency": round(float(np.mean(vals)), 3) if vals else 0.0,
                }
            )
        efficiency_heatmap.append({"strategy": strat, "cells": cells})

    # 6. Remaining Risk & Remaining Critical Findings
    by_strat_rem: dict[str, list[float]] = defaultdict(list)
    for t in trials:
        by_strat_rem[str(t["strategy"])].append(float(t["remaining_risk_index"]))
    remaining_risk = [
        {
            "strategy": d["strategy"],
            "remaining_risk_index": round(float(np.mean(by_strat_rem[d["strategy"]])), 2),
            "remaining_critical_findings": d["avg_remaining_critical"],
            "color": ALGORITHM_COLORS.get(d["strategy"], "#501B3D"),
        }
        for d in desc
    ]

    # 7. Confidence Interval Plot data
    confidence_intervals = [
        {
            "strategy": d["strategy"],
            "mean": d["mean"],
            "ci95_low": d["ci95_low"],
            "ci95_high": d["ci95_high"],
            "color": ALGORITHM_COLORS.get(d["strategy"], "#501B3D"),
        }
        for d in desc
    ]

    # 8. Business-Critical Resources Improved & Policy Coverage Improvement
    resource_improvements = [
        {
            "strategy": d["strategy"],
            "business_critical_improved": d["avg_biz_crit_improved"],
            "policy_coverage_delta": d["avg_policy_cov_delta"],
            "color": ALGORITHM_COLORS.get(d["strategy"], "#501B3D"),
        }
        for d in desc
    ]

    return {
        "bar_comparison": bar_comparison,
        "budget_curve": budget_curve,
        "scaling_runtime": scaling_runtime,
        "box_plot": box_plot,
        "efficiency_heatmap": efficiency_heatmap,
        "remaining_risk": remaining_risk,
        "confidence_intervals": confidence_intervals,
        "resource_improvements": resource_improvements,
    }


def run_pilot_experiment(
    *,
    scenarios: list[str],
    dataset_sizes: list[int],
    budget_mode: str,
    budgets: list[float],
    algorithms: list[str],
    full_num_seeds: int = 30,
    seed_start: int = 1000,
) -> dict[str, Any]:
    """Run a real 3-seed pilot and project honest runtime & memory for Full Research Mode."""
    pilot_seeds = 3
    pols = [p for p in load_policies() if p.enabled]
    risk_cfg = RiskModelSettings()

    sample_scenario = scenarios[0] if scenarios else "enterprise"
    sample_sizes = sorted(set(dataset_sizes)) or [100, 300]
    sample_budgets = (
        budgets[:2]
        if budgets
        else ([2500.0, 10000.0] if budget_mode == "fixed_cad" else [25.0, 50.0])
    )

    tracemalloc.start()
    t0 = time.perf_counter()
    trials: list[dict[str, Any]] = []
    for sz in sample_sizes:
        for s_off in range(pilot_seeds):
            seed = seed_start + s_off
            prep = prepare_synthetic_dataset(
                scenario_slug=sample_scenario,
                dataset_size=sz,
                seed=seed,
                policies=pols,
                risk_cfg=risk_cfg,
            )
            for b_val in sample_budgets:
                if budget_mode == "normalized_pct":
                    b_cad = round(prep.total_remediation_cost_cad * (b_val / 100.0), 2)
                    b_lbl = f"{int(b_val)}%"
                else:
                    b_cad = float(b_val)
                    b_lbl = f"${int(b_cad):,}"
                for alg in algorithms:
                    trials.append(
                        evaluate_trial(
                            prep,
                            algorithm=alg,
                            budget_cad=b_cad,
                            budget_label=b_lbl,
                            measure_memory=False,
                        )
                    )
    pilot_seconds = time.perf_counter() - t0
    _, peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    pilot_datasets = len(sample_sizes) * pilot_seeds
    sec_per_dataset = pilot_seconds / max(1, pilot_datasets)

    full_datasets = max(1, len(scenarios)) * max(1, len(dataset_sizes)) * max(1, full_num_seeds)
    full_total_trials = full_datasets * max(1, len(budgets)) * max(1, len(algorithms))
    est_full_seconds = round(sec_per_dataset * full_datasets, 1)

    return {
        "pilot_seeds": pilot_seeds,
        "pilot_trials_executed": len(trials),
        "pilot_elapsed_seconds": round(pilot_seconds, 2),
        "pilot_peak_memory_mb": round(peak_bytes / (1024 * 1024), 2),
        "full_matrix_datasets": full_datasets,
        "full_matrix_trials": full_total_trials,
        "estimated_full_runtime_seconds": est_full_seconds,
        "estimated_full_memory_mb": round(max(12.0, (peak_bytes / (1024 * 1024)) * 1.4), 1),
        "pilot_preview_stats": compute_summary_and_paired_statistics(trials),
        "environment": get_runtime_environment_info(),
    }


def run_sensitivity_analysis(
    *,
    scenario_slug: str = "enterprise",
    dataset_size: int = 300,
    budget_cad: float = 10000.0,
    num_seeds: int = 10,
    seed_start: int = 1000,
    custom_weights: dict[str, float],
    missing_data_strategy: str = "conservative_midpoint",
    aggregation_method: str = "dominant_bounded_residual",
) -> dict[str, Any]:
    """
    Evaluate whether algorithm rankings, risk reduction, independent impact reduction,
    and selected remediations remain stable under perturbed risk-model assumptions.
    """
    w_sum = sum(custom_weights.values())
    if abs(w_sum - 1.0) > 0.005:
        raise ValueError(f"Risk weights must sum to 1.0 (100%); received {w_sum:.4f}.")

    baseline_cfg = RiskModelSettings()
    perturbed_cfg = RiskModelSettings(
        w_severity=float(custom_weights["w_severity"]),
        w_criticality=float(custom_weights["w_criticality"]),
        w_sensitivity=float(custom_weights["w_sensitivity"]),
        w_exposure=float(custom_weights["w_exposure"]),
        w_control_gap=float(custom_weights["w_control_gap"]),
        missing_data_strategy=missing_data_strategy,  # type: ignore[arg-type]
        aggregation_method=aggregation_method,  # type: ignore[arg-type]
    )

    pols = [p for p in load_policies() if p.enabled]
    base_trials: list[dict[str, Any]] = []
    pert_trials: list[dict[str, Any]] = []
    jaccards_by_alg: dict[str, list[float]] = defaultdict(list)

    for s_off in range(max(3, min(num_seeds, 30))):
        seed = seed_start + s_off
        prep_base = prepare_synthetic_dataset(
            scenario_slug=scenario_slug,
            dataset_size=dataset_size,
            seed=seed,
            policies=pols,
            risk_cfg=baseline_cfg,
        )
        prep_pert = prepare_synthetic_dataset(
            scenario_slug=scenario_slug,
            dataset_size=dataset_size,
            seed=seed,
            policies=pols,
            risk_cfg=perturbed_cfg,
        )
        for alg in ALL_ALGORITHMS:
            tb = evaluate_trial(
                prep_base,
                algorithm=alg,
                budget_cad=budget_cad,
                budget_label=f"${int(budget_cad):,}",
                measure_memory=False,
            )
            tp = evaluate_trial(
                prep_pert,
                algorithm=alg,
                budget_cad=budget_cad,
                budget_label=f"${int(budget_cad):,}",
                measure_memory=False,
            )
            base_trials.append(tb)
            pert_trials.append(tp)

            set_b = set(tb["selected_resource_uids"])
            set_p = set(tp["selected_resource_uids"])
            union = len(set_b | set_p)
            jaccards_by_alg[alg].append(len(set_b & set_p) / union if union > 0 else 1.0)

    base_stats = compute_summary_and_paired_statistics(base_trials)
    pert_stats = compute_summary_and_paired_statistics(pert_trials)

    base_by_s = {d["strategy"]: d for d in base_stats["descriptive"]}
    pert_by_s = {d["strategy"]: d for d in pert_stats["descriptive"]}

    base_rank_order = sorted(
        ALL_ALGORITHMS,
        key=lambda a: -base_by_s[a]["mean"],
    )
    pert_rank_order = sorted(
        ALL_ALGORITHMS,
        key=lambda a: -pert_by_s[a]["mean"],
    )
    base_ranks = [base_rank_order.index(a) + 1 for a in ALL_ALGORITHMS]
    pert_ranks = [pert_rank_order.index(a) + 1 for a in ALL_ALGORITHMS]

    rho, _ = sp_stats.spearmanr(base_ranks, pert_ranks)
    tau, _ = sp_stats.kendalltau(base_ranks, pert_ranks)

    comparison_rows = []
    for alg in ALL_ALGORITHMS:
        b = base_by_s[alg]
        p = pert_by_s[alg]
        comparison_rows.append(
            {
                "strategy": alg,
                "baseline_rank": base_rank_order.index(alg) + 1,
                "perturbed_rank": pert_rank_order.index(alg) + 1,
                "rank_changed": base_rank_order.index(alg) != pert_rank_order.index(alg),
                "baseline_impact_mean": b["mean"],
                "perturbed_impact_mean": p["mean"],
                "baseline_risk_mean": b["avg_risk_reduction"],
                "perturbed_risk_mean": p["avg_risk_reduction"],
                "baseline_efficiency": b["avg_efficiency"],
                "perturbed_efficiency": p["avg_efficiency"],
                "recommendation_jaccard_overlap": round(
                    float(np.mean(jaccards_by_alg[alg])) * 100.0, 1
                ),
            }
        )

    rank_stable = base_rank_order == pert_rank_order
    return {
        "scenario_slug": scenario_slug,
        "dataset_size": dataset_size,
        "budget_cad": budget_cad,
        "num_seeds": max(3, min(num_seeds, 30)),
        "baseline_assumptions": {
            "weights": {
                "w_severity": 0.30,
                "w_criticality": 0.25,
                "w_sensitivity": 0.20,
                "w_exposure": 0.15,
                "w_control_gap": 0.10,
            },
            "missing_data_strategy": "conservative_midpoint",
            "aggregation_method": "dominant_bounded_residual",
        },
        "perturbed_assumptions": {
            "weights": custom_weights,
            "missing_data_strategy": missing_data_strategy,
            "aggregation_method": aggregation_method,
        },
        "spearman_rank_rho": round(float(rho), 3) if not math.isnan(float(rho)) else 1.0,
        "kendall_rank_tau": round(float(tau), 3) if not math.isnan(float(tau)) else 1.0,
        "rankings_identical": rank_stable,
        "stability_summary": (
            "Algorithm rankings on the Independent Synthetic Impact metric remained identical "
            "under the perturbed risk-model assumptions."
            if rank_stable
            else "Perturbed weights or aggregation settings shifted algorithm rankings — "
            "inspect per-strategy rank changes and Jaccard remediation overlap below."
        ),
        "comparison_rows": comparison_rows,
    }


def render_research_experiment_pdf(run_payload: dict[str, Any]) -> bytes:
    """Generate a publication-grade OBSCURA PDF report for a completed research experiment."""
    buf = io.BytesIO()
    title = f"Experimental Evaluation — {run_payload['name']}"
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        leftMargin=0.65 * inch,
        rightMargin=0.65 * inch,
        topMargin=0.78 * inch,
        bottomMargin=0.78 * inch,
        title=f"OBSCURA Research Lab - {run_payload['name']}",
        author="OBSCURA Research Lab",
    )
    styles = getSampleStyleSheet()
    st_h2 = ParagraphStyle(
        "ResH2",
        parent=styles["Heading2"],
        fontName="Times-Bold",
        fontSize=14,
        textColor=COL_PLUM,
        spaceBefore=10,
        spaceAfter=5,
    )
    st_body = ParagraphStyle(
        "ResBody",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        leading=13,
        textColor=COL_TEXT,
        spaceAfter=6,
    )
    st_small = ParagraphStyle(
        "ResSmall",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8,
        leading=11,
        textColor=COL_MUTED,
    )
    st_hdr = ParagraphStyle(
        "ResCellHdr",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=7.5,
        textColor=colors.white,
    )
    st_cell = ParagraphStyle(
        "ResCell",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=7.5,
        textColor=COL_TEXT,
    )

    stats_block = run_payload.get("statistics", {})
    desc = stats_block.get("descriptive", [])
    paired = stats_block.get("paired_comparisons", [])
    cfg = run_payload.get("config", {})
    env_info = run_payload.get("environment", {})

    story: list[Any] = []
    story.append(_make_obscura_logo_drawing())
    story.append(Spacer(1, 0.45 * inch))
    story.append(
        Paragraph(
            "<font name='Helvetica-Bold' size='9' color='#7B2465'>"
            "OBSCURA · RESEARCH LAB EXPERIMENTAL REPORT</font>",
            st_body,
        )
    )
    story.append(
        Paragraph(
            f"<font name='Times-Bold' size='24' color='#3D0C2E'>"
            f"{_xml_escape(run_payload['name'])}</font>",
            st_body,
        )
    )
    story.append(Spacer(1, 0.15 * inch))
    story.append(Paragraph(_xml_escape(RESEARCH_METADATA["research_question"]), st_body))
    story.append(Spacer(1, 0.2 * inch))

    meta_rows = [
        ["Experiment Run ID", f"EXP-{run_payload['id']:04d}"],
        ["Execution Mode & Status", f"{cfg.get('mode', 'custom')} ({run_payload['status']})"],
        [
            "Seeds / Sizes",
            f"{run_payload['num_seeds']} seeds (start {run_payload['seed_start']}) · "
            f"N={cfg.get('dataset_sizes', [])}",
        ],
        [
            "Scenarios & Budgets",
            f"{cfg.get('scenarios', [])} · "
            f"{cfg.get('budget_mode', 'fixed_cad')} {cfg.get('budgets', [])}",
        ],
        [
            "Primary Evaluation Metric",
            "Independent Synthetic Impact Reduction (ISIR — non-circular)",
        ],
        [
            "Runtime Environment",
            f"Python {env_info.get('python_version', '?')} · "
            f"NumPy {env_info.get('numpy_version', '?')} · "
            f"SciPy {env_info.get('scipy_version', '?')}",
        ],
        ["Generated (UTC)", datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S UTC")],
    ]
    meta_tbl = Table(meta_rows, colWidths=[2.1 * inch, 5.0 * inch])
    meta_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), COL_IVORY),
                ("BOX", (0, 0), (-1, -1), 0.8, COL_BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.35, COL_BORDER),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("TEXTCOLOR", (0, 0), (0, -1), COL_BURGUNDY),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(meta_tbl)
    story.append(Spacer(1, 0.25 * inch))

    disc_tbl = Table(
        [[Paragraph(_xml_escape(SIMULATED_DISCLAIMER), st_small)]], colWidths=[7.1 * inch]
    )
    disc_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), COL_BLUSH),
                ("BOX", (0, 0), (-1, -1), 0.8, COL_BURGUNDY),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
            ]
        )
    )
    story.append(disc_tbl)
    story.append(PageBreak())

    # Page 2: Visual Comparison & Descriptive Statistics
    story.append(Paragraph("1. Primary Metric Comparison (Independent Impact Reduction)", st_h2))
    chart_data = [
        {"label": d["strategy"].replace("_", " ").title(), "value": d["mean"]} for d in desc
    ]
    story.append(
        _make_vector_chart("Mean Independent Synthetic Impact Reduction by Algorithm", chart_data)
    )
    story.append(Spacer(1, 0.16 * inch))

    story.append(Paragraph("2. Descriptive Statistics & 95% Confidence Intervals", st_h2))
    if desc:
        hdrs = ["Algorithm", "n", "Mean", "Median", "SD", "IQR", "95% CI", "Runtime (ms)"]
        rows = [
            [Paragraph(h, st_hdr) for h in hdrs],
            *[
                [
                    Paragraph(_xml_escape(d["strategy"]), st_cell),
                    Paragraph(str(d["n"]), st_cell),
                    Paragraph(f"{d['mean']:.2f}", st_cell),
                    Paragraph(f"{d['median']:.2f}", st_cell),
                    Paragraph(f"{d['std']:.2f}", st_cell),
                    Paragraph(f"{d['iqr']:.2f}", st_cell),
                    Paragraph(f"[{d['ci95_low']:.2f}, {d['ci95_high']:.2f}]", st_cell),
                    Paragraph(f"{d['avg_runtime_ms']:.2f}", st_cell),
                ]
                for d in desc
            ],
        ]
        t = Table(
            rows,
            colWidths=[
                1.35 * inch,
                0.45 * inch,
                0.72 * inch,
                0.72 * inch,
                0.68 * inch,
                0.68 * inch,
                1.5 * inch,
                1.0 * inch,
            ],
        )
        t.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), COL_BURGUNDY),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, COL_IVORY]),
                    ("BOX", (0, 0), (-1, -1), 0.6, COL_BORDER),
                    ("INNERGRID", (0, 0), (-1, -1), 0.3, COL_BORDER),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(t)
        story.append(Spacer(1, 0.14 * inch))

    story.append(
        Paragraph("3. Paired Hypothesis Tests vs. Severity-First (Holm-Bonferroni)", st_h2)
    )
    if paired:
        phdrs = [
            "Algorithm",
            "Mean Diff",
            "Test Selected",
            "Raw p",
            "Holm Adj p",
            "Effect (dz / r)",
        ]
        prows = [
            [Paragraph(h, st_hdr) for h in phdrs],
            *[
                [
                    Paragraph(_xml_escape(c["strategy"]), st_cell),
                    Paragraph(f"{c['mean_difference']:+.2f}", st_cell),
                    Paragraph(_xml_escape(c["selected_test"][:26]), st_cell),
                    Paragraph(f"{c['raw_p_value']:.4f}", st_cell),
                    Paragraph(f"{c['p_adjusted_holm']:.4f}", st_cell),
                    Paragraph(f"dz={c['cohens_dz']} / r={c['rank_biserial_r']}", st_cell),
                ]
                for c in paired
            ],
        ]
        pt = Table(
            prows,
            colWidths=[1.2 * inch, 0.85 * inch, 1.9 * inch, 0.75 * inch, 0.85 * inch, 1.55 * inch],
        )
        pt.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), COL_PURPLE),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, COL_CARD]),
                    ("BOX", (0, 0), (-1, -1), 0.6, COL_BORDER),
                    ("INNERGRID", (0, 0), (-1, -1), 0.3, COL_BORDER),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(pt)
        story.append(Spacer(1, 0.14 * inch))

    story.append(Paragraph("4. Methodology, Uncertainty & Limitations", st_h2))
    impact_formula = _xml_escape(RESEARCH_METADATA["independent_impact_model"]["formula"])
    story.append(
        Paragraph(
            f"<b>Independent Impact Model:</b> {impact_formula}",
            st_body,
        )
    )
    story.append(
        Paragraph(
            f"<b>Uncertainty Note:</b> {_xml_escape(stats_block.get('uncertainty_note', ''))}",
            st_body,
        )
    )
    for lim in RESEARCH_METADATA["limitations"]:
        story.append(Paragraph(f"• {_xml_escape(lim)}", st_small))

    doc.build(
        story,
        canvasmaker=lambda *args, **kwargs: _NumberedCanvas(
            *args,
            report_title=title[:48],
            **kwargs,
        ),
    )
    return buf.getvalue()
