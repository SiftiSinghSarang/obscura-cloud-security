from __future__ import annotations

import itertools
import time
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np

from app.engines.risk_engine import (
    RiskModelSettings,
    aggregate_resource_risk,
    calculate_posture_score,
)
from app.engines.simulator_engine import SIMULATED_CAD_PER_HOUR

StrategyKey = Literal[
    "severity_first",
    "context_aware",
    "risk_per_effort",
    "knapsack_01",
]

SEVERITY_RANK: dict[str, int] = {"critical": 4, "high": 3, "medium": 2, "low": 1}


@dataclass(frozen=True)
class RemediationCandidate:
    """Atomic open finding remediation candidate with deterministic cost and risk impact."""

    finding_id: int
    finding_uid: str
    resource_uid: str
    resource_name: str
    provider: str
    environment: str
    business_criticality: str
    policy_code: str
    title: str
    category: str
    severity: str
    finding_risk_score: float
    effort_hours: float
    cost_cad: float
    marginal_risk_reduction: float


@dataclass(frozen=True)
class SelectedRecommendation:
    finding_uid: str
    resource_uid: str
    resource_name: str
    provider: str
    policy_code: str
    title: str
    category: str
    severity: str
    effort_hours: float
    cost_cad: float
    finding_risk_score: float
    marginal_risk_reduction: float
    why_selected: str


@dataclass(frozen=True)
class StrategyOutcome:
    strategy: StrategyKey
    name: str
    description: str
    time_complexity: str
    space_complexity: str
    assumptions: list[str]
    limitations: list[str]
    baseline_posture_score: float
    projected_posture_score: float
    total_risk_reduction: float
    posture_gain: float
    remaining_critical_findings: int
    critical_findings_resolved: int
    total_findings_resolved: int
    resources_improved: int
    budget_consumed_cad: float
    remaining_budget_cad: float
    engineering_hours_used: float
    remaining_hours: float
    efficiency_per_1k_cad: float
    efficiency_per_hour: float
    execution_time_ms: float
    budget_by_category: dict[str, float]
    selected_actions: list[SelectedRecommendation]


@dataclass(frozen=True)
class InvestmentCurvePoint:
    budget_pct: int
    budget_cad: float
    severity_first: float
    context_aware: float
    risk_per_effort: float
    knapsack_01: float


@dataclass(frozen=True)
class OptimizationComparisonResult:
    scenario_slug: str
    seed: int
    budget_cad: float
    max_hours: float
    hourly_rate_cad: float
    baseline_posture_score: float
    baseline_open_findings: int
    baseline_critical_findings: int
    strategies: list[StrategyOutcome]
    investment_curve: list[InvestmentCurvePoint]
    neutral_analysis: dict[str, Any]
    simulated_disclaimer: str


def build_candidates_from_findings(
    *,
    open_findings: list[dict[str, Any]],
    resource_crit_by_uid: dict[str, str],
    risk_cfg: RiskModelSettings,
    hourly_rate_cad: float = SIMULATED_CAD_PER_HOUR,
) -> tuple[list[RemediationCandidate], dict[str, list[tuple[str, float]]]]:
    """
    Build deduplicated atomic remediation candidates and compute each candidate's
    exact marginal resource-level risk reduction (avoiding double-counting).
    """
    # Deduplicate by (resource_uid, policy_code)
    deduped: dict[tuple[str, str], dict[str, Any]] = {}
    for f in open_findings:
        key = (str(f["resource_uid"]), str(f["policy_code"]))
        if key not in deduped or float(f["risk_score"]) > float(deduped[key]["risk_score"]):
            deduped[key] = f

    findings_by_res: dict[str, list[tuple[str, float]]] = {
        uid: [] for uid in resource_crit_by_uid
    }
    for f in deduped.values():
        findings_by_res.setdefault(str(f["resource_uid"]), []).append(
            (str(f["policy_code"]), float(f["risk_score"]))
        )

    baseline_res_risk = {
        uid: aggregate_resource_risk(
            [score for _, score in pairs],
            method=risk_cfg.aggregation_method,
            alpha=risk_cfg.residual_alpha,
        )
        for uid, pairs in findings_by_res.items()
    }

    candidates: list[RemediationCandidate] = []
    for f in deduped.values():
        uid = str(f["resource_uid"])
        p_code = str(f["policy_code"])
        remaining_scores = [s for code, s in findings_by_res[uid] if code != p_code]
        after_risk = aggregate_resource_risk(
            remaining_scores,
            method=risk_cfg.aggregation_method,
            alpha=risk_cfg.residual_alpha,
        )
        marginal = round(max(0.0, baseline_res_risk[uid] - after_risk), 2)
        effort = max(0.5, float(f.get("effort_hours", 2.0)))
        cost = round(effort * hourly_rate_cad, 2)

        candidates.append(
            RemediationCandidate(
                finding_id=int(f["id"]),
                finding_uid=f"FND-{int(f['id']):05d}",
                resource_uid=uid,
                resource_name=str(f["resource_name"]),
                provider=str(f["provider"]),
                environment=str(f["environment"]),
                business_criticality=resource_crit_by_uid.get(uid, "medium"),
                policy_code=p_code,
                title=str(f["title"]),
                category=str(f["category"]),
                severity=str(f["severity"]),
                finding_risk_score=round(float(f["risk_score"]), 2),
                effort_hours=effort,
                cost_cad=cost,
                marginal_risk_reduction=marginal,
            )
        )

    return candidates, findings_by_res


def evaluate_selected_portfolio(
    *,
    selected: list[RemediationCandidate],
    all_candidates: list[RemediationCandidate],
    findings_by_res: dict[str, list[tuple[str, float]]],
    resource_crit_by_uid: dict[str, str],
    risk_cfg: RiskModelSettings,
) -> tuple[float, float, float, int, int]:
    """
    Re-evaluate exact portfolio risk reduction after removing selected findings,
    eliminating double-counting when multiple findings on the same resource are fixed.

    Returns (baseline_posture, projected_posture, total_resource_risk_reduction,
             remaining_critical, resources_improved).
    """
    selected_keys = {(c.resource_uid, c.policy_code) for c in selected}

    base_res_risk: dict[str, float] = {}
    proj_res_risk: dict[str, float] = {}
    for uid, pairs in findings_by_res.items():
        base_res_risk[uid] = aggregate_resource_risk(
            [s for _, s in pairs],
            method=risk_cfg.aggregation_method,
            alpha=risk_cfg.residual_alpha,
        )
        rem_scores = [s for code, s in pairs if (uid, code) not in selected_keys]
        proj_res_risk[uid] = aggregate_resource_risk(
            rem_scores,
            method=risk_cfg.aggregation_method,
            alpha=risk_cfg.residual_alpha,
        )

    base_posture, _ = calculate_posture_score(base_res_risk, resource_crit_by_uid)
    proj_posture, _ = calculate_posture_score(proj_res_risk, resource_crit_by_uid)

    total_risk_reduction = round(
        sum(max(0.0, base_res_risk[uid] - proj_res_risk[uid]) for uid in base_res_risk),
        2,
    )
    resources_improved = sum(
        1 for uid in base_res_risk if proj_res_risk[uid] < base_res_risk[uid] - 1e-6
    )
    remaining_critical = sum(
        1
        for c in all_candidates
        if c.severity == "critical" and (c.resource_uid, c.policy_code) not in selected_keys
    )
    return base_posture, proj_posture, total_risk_reduction, remaining_critical, resources_improved


def solve_knapsack_01(
    items: list[tuple[str, int, float]],
    capacity: int,
) -> list[str]:
    """
    Exact 0/1 Knapsack Dynamic Programming solver for non-negative integer weights.
    Each item is (item_id, weight_units, value). Returns selected item_ids maximizing total value.
    Complexity: O(n * capacity) time and O(n * capacity) backtrack space via vectorized NumPy.
    """
    if capacity <= 0 or not items:
        return []

    total_w = sum(max(0, w) for _, w, _ in items)
    if total_w <= capacity:
        return [item_id for item_id, _, v in items if v > 1e-9]

    eff_cap = min(capacity, total_w)
    n = len(items)
    dp = np.zeros(eff_cap + 1, dtype=np.float64)
    take = np.zeros((n, eff_cap + 1), dtype=np.bool_)

    for i, (_, w, v) in enumerate(items):
        if w <= 0 or w > eff_cap or v <= 0.0:
            continue
        cand = dp[:-w] + v
        better = cand > dp[w:] + 1e-9
        if np.any(better):
            take[i, w:] = better
            dp[w:] = np.where(better, cand, dp[w:])

    chosen: list[str] = []
    cap = eff_cap
    for i in range(n - 1, -1, -1):
        if take[i, cap]:
            item_id, w, _ = items[i]
            chosen.append(item_id)
            cap -= w
    chosen.reverse()
    return chosen


def solve_exhaustive_optimal(
    items: list[tuple[str, int, float]],
    capacity: int,
) -> tuple[float, list[str]]:
    """
    Exhaustive O(2^n) reference solver used exclusively in small unit tests (n <= 15)
    to verify 0/1 Knapsack DP global optimality.
    """
    if len(items) > 16:
        raise ValueError("Exhaustive enumeration is restricted to n <= 16 test fixtures.")
    best_val = 0.0
    best_ids: list[str] = []
    for r in range(1, len(items) + 1):
        for combo in itertools.combinations(items, r):
            w_sum = sum(x[1] for x in combo)
            if w_sum <= capacity:
                v_sum = sum(x[2] for x in combo)
                if v_sum > best_val + 1e-9:
                    best_val = v_sum
                    best_ids = [x[0] for x in combo]
    return round(best_val, 4), best_ids


def _select_greedy(
    ordered: list[RemediationCandidate],
    budget_cad: float,
    max_hours: float,
) -> list[RemediationCandidate]:
    if budget_cad <= 0.0 or max_hours <= 0.0:
        return []
    selected: list[RemediationCandidate] = []
    rem_budget = budget_cad
    rem_hours = max_hours
    for cand in ordered:
        if cand.cost_cad <= rem_budget + 1e-6 and cand.effort_hours <= rem_hours + 1e-6:
            selected.append(cand)
            rem_budget -= cand.cost_cad
            rem_hours -= cand.effort_hours
    return selected


def _run_knapsack_on_disjoint_resources(
    *,
    candidates: list[RemediationCandidate],
    findings_by_res: dict[str, list[tuple[str, float]]],
    risk_cfg: RiskModelSettings,
    budget_cad: float,
    max_hours: float,
    hourly_rate_cad: float,
) -> list[RemediationCandidate]:
    """
    Apply 0/1 Knapsack over disjoint resource-level bundles (eliminating intra-resource
    overlapping nonlinearity so additive independence holds strictly across bundles!).

    For each resource with open findings, picks its single highest-efficiency atomic
    remediation OR its full-resource remediation bundle (whichever fits), ensuring at most
    one disjoint item per resource enters the 0/1 Knapsack capacity table.
    """
    if budget_cad <= 0.0 or max_hours <= 0.0 or not candidates:
        return []

    effective_max_hours = min(max_hours, budget_cad / max(1.0, hourly_rate_cad))
    # Discretize capacity into 0.5-hour units (capped at 600 units = 300 hours for fast DP)
    unit_hours = 0.5 if effective_max_hours <= 250.0 else max(0.5, effective_max_hours / 500.0)
    capacity_units = int(effective_max_hours / unit_hours)
    if capacity_units <= 0:
        return []

    # Build one disjoint bundle per resource: best single-finding fix on that resource
    # (guarantees exact additive risk reduction across resources — zero overlap!)
    by_res: dict[str, list[RemediationCandidate]] = {}
    for c in candidates:
        by_res.setdefault(c.resource_uid, []).append(c)

    bundle_map: dict[str, list[RemediationCandidate]] = {}
    dp_items: list[tuple[str, int, float]] = []

    for uid in sorted(by_res.keys()):
        res_cands = by_res[uid]
        # Candidate option 1: highest marginal risk reduction per hour single fix
        best_single = max(
            res_cands,
            key=lambda c: (
                c.marginal_risk_reduction / max(0.5, c.effort_hours),
                c.finding_risk_score,
            ),
        )
        # Candidate option 2: remediate all findings on the resource if affordable & better ratio
        full_hours = sum(c.effort_hours for c in res_cands)
        full_risk = aggregate_resource_risk(
            [s for _, s in findings_by_res.get(uid, [])],
            method=risk_cfg.aggregation_method,
            alpha=risk_cfg.residual_alpha,
        )
        single_ratio = best_single.marginal_risk_reduction / max(0.5, best_single.effort_hours)
        full_ratio = full_risk / max(0.5, full_hours)

        if len(res_cands) > 1 and full_hours <= effective_max_hours and full_ratio >= single_ratio:
            chosen_bundle = res_cands
            bundle_hours = full_hours
            bundle_val = full_risk
        else:
            chosen_bundle = [best_single]
            bundle_hours = best_single.effort_hours
            bundle_val = best_single.marginal_risk_reduction

        w_units = max(1, int(round(bundle_hours / unit_hours)))
        if w_units <= capacity_units and bundle_val > 0.0:
            bundle_map[uid] = chosen_bundle
            dp_items.append((uid, w_units, bundle_val))

    selected_uids = solve_knapsack_01(dp_items, capacity_units)
    selected: list[RemediationCandidate] = []
    spent_budget = 0.0
    spent_hours = 0.0
    for uid in selected_uids:
        for cand in bundle_map[uid]:
            if (
                spent_budget + cand.cost_cad <= budget_cad + 1e-6
                and spent_hours + cand.effort_hours <= max_hours + 1e-6
            ):
                selected.append(cand)
                spent_budget += cand.cost_cad
                spent_hours += cand.effort_hours
    return selected


def _format_selection_reason(strategy: StrategyKey, c: RemediationCandidate) -> str:
    if strategy == "severity_first":
        return (
            f"Ranked by categorical severity ({c.severity.upper()}) "
            "under severity-first triage."
        )
    if strategy == "context_aware":
        return (
            f"Selected for high context-weighted risk ({c.finding_risk_score:.1f}/100) "
            f"on a {c.business_criticality}-criticality {c.environment} asset."
        )
    if strategy == "risk_per_effort":
        ratio = c.marginal_risk_reduction / max(0.5, c.effort_hours)
        return (
            f"High efficiency ratio ({ratio:.1f} risk pts/hr) removing "
            f"{c.marginal_risk_reduction:.1f} pts in {c.effort_hours:.1f}h."
        )
    return (
        "Chosen by 0/1 Knapsack DP as part of the budget-optimal resource bundle "
        f"({c.marginal_risk_reduction:.1f} risk pts for ${c.cost_cad:,.0f} CAD)."
    )


def run_strategy(
    *,
    strategy: StrategyKey,
    candidates: list[RemediationCandidate],
    findings_by_res: dict[str, list[tuple[str, float]]],
    resource_crit_by_uid: dict[str, str],
    risk_cfg: RiskModelSettings,
    budget_cad: float,
    max_hours: float,
    hourly_rate_cad: float = SIMULATED_CAD_PER_HOUR,
) -> StrategyOutcome:
    t0 = time.perf_counter()

    if strategy == "severity_first":
        ordered = sorted(
            candidates,
            key=lambda c: (-SEVERITY_RANK.get(c.severity, 0), c.policy_code, c.resource_uid),
        )
        selected = _select_greedy(ordered, budget_cad, max_hours)
        meta = (
            "Severity-First Prioritization",
            (
                "Traditional triage ranking findings strictly by policy severity "
                "(Critical -> High -> Medium -> Low)."
            ),
            "O(n log n)",
            "O(n)",
            [
                "Treats findings of the same severity as equally urgent regardless of context."
            ],
            ["Ignores business criticality, data sensitivity, exposure, and engineering effort."],
        )
    elif strategy == "context_aware":
        ordered = sorted(
            candidates,
            key=lambda c: (-c.finding_risk_score, c.effort_hours, c.resource_uid),
        )
        selected = _select_greedy(ordered, budget_cad, max_hours)
        meta = (
            "Context-Aware Weighted Risk",
            (
                "Ranks findings by OBSCURA's 5-factor weighted risk score incorporating "
                "criticality, sensitivity, and exposure."
            ),
            "O(n log n)",
            "O(n)",
            ["Relies on the configured experimental weights (default 30/25/20/15/10)."],
            [
                "Does not account for remediation effort; high-effort fixes can exhaust "
                "tight budgets early."
            ],
        )
    elif strategy == "risk_per_effort":
        ordered = sorted(
            candidates,
            key=lambda c: (
                -(c.marginal_risk_reduction / max(0.5, c.effort_hours)),
                -c.finding_risk_score,
                c.resource_uid,
            ),
        )
        selected = _select_greedy(ordered, budget_cad, max_hours)
        meta = (
            "Risk-Reduction-per-Effort",
            (
                "Greedy efficiency ranking maximizing marginal resource risk reduction "
                "per simulated engineering hour."
            ),
            "O(n log n)",
            "O(n)",
            [
                "Approximates fractional knapsack efficiency using marginal per-finding "
                "risk reduction."
            ],
            [
                "May defer large high-severity fixes if smaller quick wins exhibit higher "
                "risk-per-hour ratios."
            ],
        )
    else:
        selected = _run_knapsack_on_disjoint_resources(
            candidates=candidates,
            findings_by_res=findings_by_res,
            risk_cfg=risk_cfg,
            budget_cad=budget_cad,
            max_hours=max_hours,
            hourly_rate_cad=hourly_rate_cad,
        )
        meta = (
            "0/1 Knapsack Optimization",
            (
                "Exact dynamic programming over disjoint per-resource remediation bundles "
                "maximizing total risk reduction within budget."
            ),
            "O(n · C)",
            "O(n · C)",
            [
                "Operates on disjoint per-resource bundles so cross-resource risk reductions "
                "are strictly additive.",
                "Effort and CAD cost are discretized into 0.5-hour capacity units.",
            ],
            [
                "Pseudo-polynomial runtime scales with discretized capacity C.",
                "Optimizes the modeled risk reduction objective; operational sequencing "
                "dependencies are abstracted.",
            ],
        )

    base_posture, proj_posture, total_red, rem_crit, res_improved = evaluate_selected_portfolio(
        selected=selected,
        all_candidates=candidates,
        findings_by_res=findings_by_res,
        resource_crit_by_uid=resource_crit_by_uid,
        risk_cfg=risk_cfg,
    )

    budget_spent = round(sum(c.cost_cad for c in selected), 2)
    hours_spent = round(sum(c.effort_hours for c in selected), 1)
    rem_budget = round(max(0.0, budget_cad - budget_spent), 2)
    rem_hours = round(max(0.0, max_hours - hours_spent), 1)
    eff_per_1k = round(total_red / (budget_spent / 1000.0), 2) if budget_spent > 0 else 0.0
    eff_per_hr = round(total_red / hours_spent, 2) if hours_spent > 0 else 0.0

    cat_budget: dict[str, float] = {}
    for c in selected:
        cat_budget[c.category] = round(cat_budget.get(c.category, 0.0) + c.cost_cad, 2)

    crit_resolved = sum(1 for c in selected if c.severity == "critical")
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    recs = [
        SelectedRecommendation(
            finding_uid=c.finding_uid,
            resource_uid=c.resource_uid,
            resource_name=c.resource_name,
            provider=c.provider,
            policy_code=c.policy_code,
            title=c.title,
            category=c.category,
            severity=c.severity,
            effort_hours=c.effort_hours,
            cost_cad=c.cost_cad,
            finding_risk_score=c.finding_risk_score,
            marginal_risk_reduction=c.marginal_risk_reduction,
            why_selected=_format_selection_reason(strategy, c),
        )
        for c in selected[:25]
    ]

    return StrategyOutcome(
        strategy=strategy,
        name=meta[0],
        description=meta[1],
        time_complexity=meta[2],
        space_complexity=meta[3],
        assumptions=meta[4],
        limitations=meta[5],
        baseline_posture_score=base_posture,
        projected_posture_score=proj_posture,
        total_risk_reduction=total_red,
        posture_gain=round(proj_posture - base_posture, 1),
        remaining_critical_findings=rem_crit,
        critical_findings_resolved=crit_resolved,
        total_findings_resolved=len(selected),
        resources_improved=res_improved,
        budget_consumed_cad=budget_spent,
        remaining_budget_cad=rem_budget,
        engineering_hours_used=hours_spent,
        remaining_hours=rem_hours,
        efficiency_per_1k_cad=eff_per_1k,
        efficiency_per_hour=eff_per_hr,
        execution_time_ms=elapsed_ms,
        budget_by_category=cat_budget,
        selected_actions=recs,
    )


def compare_prioritization_strategies(
    *,
    scenario_slug: str,
    seed: int,
    open_findings: list[dict[str, Any]],
    resource_crit_by_uid: dict[str, str],
    risk_cfg: RiskModelSettings,
    budget_cad: float,
    max_hours: float,
    hourly_rate_cad: float = SIMULATED_CAD_PER_HOUR,
) -> OptimizationComparisonResult:
    """
    Compare all 4 prioritization strategies under identical starting conditions,
    producing an investment curve and neutral trade-off analysis.
    """
    candidates, findings_by_res = build_candidates_from_findings(
        open_findings=open_findings,
        resource_crit_by_uid=resource_crit_by_uid,
        risk_cfg=risk_cfg,
        hourly_rate_cad=hourly_rate_cad,
    )

    strategy_keys: tuple[StrategyKey, ...] = (
        "severity_first",
        "context_aware",
        "risk_per_effort",
        "knapsack_01",
    )
    outcomes = [
        run_strategy(
            strategy=sk,
            candidates=candidates,
            findings_by_res=findings_by_res,
            resource_crit_by_uid=resource_crit_by_uid,
            risk_cfg=risk_cfg,
            budget_cad=budget_cad,
            max_hours=max_hours,
            hourly_rate_cad=hourly_rate_cad,
        )
        for sk in strategy_keys
    ]

    # Build 6-point Risk Reduction vs Investment Curve (0% .. 100% of budget & hours)
    curve: list[InvestmentCurvePoint] = []
    for pct in (0, 20, 40, 60, 80, 100):
        step_budget = round(budget_cad * (pct / 100.0), 2)
        step_hours = round(max_hours * (pct / 100.0), 1)
        if pct == 100:
            vals = {o.strategy: o.total_risk_reduction for o in outcomes}
        else:
            vals = {
                sk: run_strategy(
                    strategy=sk,
                    candidates=candidates,
                    findings_by_res=findings_by_res,
                    resource_crit_by_uid=resource_crit_by_uid,
                    risk_cfg=risk_cfg,
                    budget_cad=step_budget,
                    max_hours=step_hours,
                    hourly_rate_cad=hourly_rate_cad,
                ).total_risk_reduction
                for sk in strategy_keys
            }
        curve.append(
            InvestmentCurvePoint(
                budget_pct=pct,
                budget_cad=step_budget,
                severity_first=vals["severity_first"],
                context_aware=vals["context_aware"],
                risk_per_effort=vals["risk_per_effort"],
                knapsack_01=vals["knapsack_01"],
            )
        )

    best_reduction = max(outcomes, key=lambda o: o.total_risk_reduction)
    best_efficiency = max(outcomes, key=lambda o: o.efficiency_per_1k_cad)
    fewest_critical = min(outcomes, key=lambda o: o.remaining_critical_findings)

    neutral_analysis = {
        "highest_total_risk_reduction": {
            "strategy": best_reduction.name,
            "value": best_reduction.total_risk_reduction,
        },
        "highest_budget_efficiency": {
            "strategy": best_efficiency.name,
            "value": best_efficiency.efficiency_per_1k_cad,
        },
        "fewest_remaining_critical": {
            "strategy": fewest_critical.name,
            "value": fewest_critical.remaining_critical_findings,
        },
        "trade_offs": (
            "Each prioritization strategy optimizes a different operational objective: "
            "Severity-First targets raw critical policy counts, Context-Aware Weighted Risk "
            "prioritizes mission-critical sensitive assets, Risk-per-Effort maximizes quick wins "
            "under tight engineering hours, and 0/1 Knapsack maximizes total additive risk "
            "reduction across disjoint resources."
        ),
        "remaining_uncertainty": (
            "All projected risk reductions depend on synthetic effort estimates "
            f"(${hourly_rate_cad:.0f} CAD/hr), experimental risk weights, and conservative "
            "midpoint (50/100) handling of missing telemetry. Independent multi-seed evaluation "
            "is provided in Phase 7's Research Lab."
        ),
    }

    base_posture = outcomes[0].baseline_posture_score if outcomes else 100.0
    base_crit = sum(1 for c in candidates if c.severity == "critical")

    return OptimizationComparisonResult(
        scenario_slug=scenario_slug,
        seed=seed,
        budget_cad=budget_cad,
        max_hours=max_hours,
        hourly_rate_cad=hourly_rate_cad,
        baseline_posture_score=base_posture,
        baseline_open_findings=len(candidates),
        baseline_critical_findings=base_crit,
        strategies=outcomes,
        investment_curve=curve,
        neutral_analysis=neutral_analysis,
        simulated_disclaimer=(
            "Comparative prioritization analysis executed on synthetic cloud infrastructure. "
            "Projected risk reductions, effort hours, and CAD costs are simulated estimates."
        ),
    )
