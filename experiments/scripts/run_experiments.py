#!/usr/bin/env python3
"""
OBSCURA Reproducible Experimental Runner
----------------------------------------
Supports fixed CAD budgets, normalized percentage budgets, or both simultaneously
when a configuration defines both `budgets` and `normalized_budgets_pct`.

Computes seed-clustered independent paired statistics (n = num_seeds independent
random seeds) alongside stratified per-budget, per-scenario, and per-size analyses
to avoid pseudoreplication from repeated measurements across budgets/sizes/scenarios.

Usage (from repository root):
    backend/.venv/bin/python experiments/scripts/run_experiments.py \
        --config experiments/config/full_research_matrix.yaml
"""
from __future__ import annotations

import argparse
import csv
import json
import pathlib
import sys
import time
from collections import defaultdict
from datetime import UTC, datetime
from typing import Any

import numpy as np
import yaml

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.engines.policy_engine import load_policies  # noqa: E402
from app.engines.research_engine import (  # noqa: E402
    compute_summary_and_paired_statistics,
    evaluate_trial,
    get_runtime_environment_info,
    prepare_synthetic_dataset,
)
from app.engines.risk_engine import RiskModelSettings  # noqa: E402

NUMERIC_AGG_FIELDS = (
    "independent_impact_reduction",
    "total_risk_reduction",
    "remaining_critical_findings",
    "critical_findings_resolved",
    "business_critical_resources_improved",
    "resources_improved",
    "policy_coverage_improvement_pct",
    "budget_consumed_cad",
    "budget_utilization_pct",
    "remediation_efficiency",
    "risk_efficiency_per_1k_cad",
    "remaining_risk_index",
    "projected_posture_score",
    "baseline_posture_score",
    "engineering_hours_consumed",
    "execution_time_ms",
    "peak_memory_kb",
    "pii_exposure_reduced",
    "graph_centrality_risk_reduced",
)


def aggregate_trials_by_seed(
    trials: list[dict[str, Any]],
    *,
    stratum_label: str = "all",
) -> list[dict[str, Any]]:
    """
    Collapse repeated measurements across budgets, sizes, or scenarios within each
    independent random seed into one seed-level observation per (seed, strategy).

    Because synthetic environments with identical integer seeds share the same initial
    RNG state, and evaluating multiple budgets on one dataset produces repeated
    measurements, collapsing to one mean per (seed, strategy) restores strictly
    independent paired observations (n = number of seeds).
    """
    grouped: dict[tuple[int, str], list[dict[str, Any]]] = defaultdict(list)
    for t in trials:
        grouped[(int(t["seed"]), str(t["strategy"]))].append(t)

    collapsed: list[dict[str, Any]] = []
    for (seed, strategy), group in sorted(grouped.items()):
        rec: dict[str, Any] = {
            "scenario_slug": stratum_label,
            "dataset_size": 0,
            "seed": seed,
            "budget_label": stratum_label,
            "strategy": strategy,
            "n_collapsed_trials": len(group),
        }
        for field in NUMERIC_AGG_FIELDS:
            rec[field] = round(float(np.mean([float(r[field]) for r in group])), 4)
        collapsed.append(rec)
    return collapsed


def compute_clustered_suite(
    trials: list[dict[str, Any]],
    *,
    regime_label: str,
) -> dict[str, Any]:
    """Run seed-clustered inferential stats for both primary ISIR and secondary risk metrics."""
    clustered = aggregate_trials_by_seed(trials, stratum_label=regime_label)
    isir_stats = compute_summary_and_paired_statistics(
        clustered,
        metric="independent_impact_reduction",
    )
    risk_stats = compute_summary_and_paired_statistics(
        clustered,
        metric="total_risk_reduction",
    )
    return {
        "inference_unit": "independent_seed_cluster",
        "n_independent_seeds": len({int(r["seed"]) for r in clustered}),
        "raw_trials_collapsed": len(trials),
        "primary_isir": isir_stats,
        "secondary_weighted_risk": risk_stats,
    }


def compute_stratified_analyses(
    trials: list[dict[str, Any]],
    *,
    regime_label: str,
) -> dict[str, Any]:
    """
    Compute independent seed-level paired statistics (n = num_seeds) stratified by:
      1. Budget condition (each budget level separately)
      2. Organization scenario (each scenario separately)
      3. Dataset size (each N separately)
    """
    by_budget: dict[str, Any] = {}
    budget_labels = sorted(
        {str(t["budget_label"]) for t in trials},
        key=lambda lbl: float(lbl.replace("$", "").replace(",", "").replace("%", "")),
    )
    for b_lbl in budget_labels:
        subset = [t for t in trials if str(t["budget_label"]) == b_lbl]
        by_budget[b_lbl] = compute_clustered_suite(subset, regime_label=f"{regime_label}:{b_lbl}")

    by_scenario: dict[str, Any] = {}
    for sc in sorted({str(t["scenario_slug"]) for t in trials}):
        subset = [t for t in trials if str(t["scenario_slug"]) == sc]
        by_scenario[sc] = compute_clustered_suite(subset, regime_label=f"{regime_label}:{sc}")

    by_size: dict[str, Any] = {}
    for sz in sorted({int(t["dataset_size"]) for t in trials}):
        subset = [t for t in trials if int(t["dataset_size"]) == sz]
        by_size[str(sz)] = compute_clustered_suite(subset, regime_label=f"{regime_label}:N={sz}")

    return {
        "by_budget": by_budget,
        "by_scenario": by_scenario,
        "by_dataset_size": by_size,
    }


def write_csv(path: pathlib.Path, rows: list[dict[str, Any]]) -> None:
    if not rows:
        return
    fieldnames = list(rows[0].keys())
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def run_from_config(config_path: pathlib.Path, *, max_seeds_override: int | None = None) -> dict[str, Any]:
    cfg = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    num_seeds = int(max_seeds_override or cfg["num_seeds"])
    seed_start = int(cfg["seed_start"])
    scenarios = list(cfg["scenarios"])
    sizes = [int(s) for s in cfg["dataset_sizes"]]
    budget_mode = str(cfg.get("budget_mode", "fixed_cad"))
    fixed_budgets = [float(b) for b in cfg.get("budgets", [])]
    norm_budgets = [float(b) for b in cfg.get("normalized_budgets_pct", [])]
    algorithms = list(cfg["algorithms"])
    rate = float(cfg.get("hourly_rate_cad", 145.0))

    # Build explicit list of (mode, raw_value) budget specifications
    budget_specs: list[tuple[str, float]] = []
    if budget_mode == "normalized_pct":
        budget_specs.extend(("normalized_pct", b) for b in (norm_budgets or fixed_budgets))
    else:
        budget_specs.extend(("fixed_cad", b) for b in fixed_budgets)
        if norm_budgets:
            budget_specs.extend(("normalized_pct", b) for b in norm_budgets)

    n_datasets = len(scenarios) * len(sizes) * num_seeds
    n_fixed_expected = n_datasets * sum(1 for m, _ in budget_specs if m == "fixed_cad") * len(algorithms)
    n_norm_expected = n_datasets * sum(1 for m, _ in budget_specs if m == "normalized_pct") * len(algorithms)
    n_total_expected = n_fixed_expected + n_norm_expected

    print(
        f"Plan for {cfg.get('experiment_id', 'obscura-exp')}: "
        f"{len(scenarios)} scenarios x {len(sizes)} sizes x {num_seeds} seeds = {n_datasets} datasets | "
        f"Fixed CAD trials: {n_fixed_expected:,} | Normalized % trials: {n_norm_expected:,} | "
        f"Total expected trials: {n_total_expected:,}",
        flush=True,
    )

    out_dir = REPO_ROOT / str(cfg.get("output_dir", "experiments/results/latest"))
    out_dir.mkdir(parents=True, exist_ok=True)

    pols = [p for p in load_policies() if p.enabled]
    risk_cfg = RiskModelSettings(
        aggregation_method=cfg.get("aggregation_method", "dominant_bounded_residual"),
        missing_data_strategy=cfg.get("missing_data_strategy", "conservative_midpoint"),
    )

    t0 = time.perf_counter()
    trials: list[dict[str, Any]] = []
    checksums: dict[str, str] = {}
    completed_datasets = 0

    for sc in scenarios:
        for sz in sizes:
            for offset in range(num_seeds):
                seed = seed_start + offset
                prep = prepare_synthetic_dataset(
                    scenario_slug=sc,
                    dataset_size=sz,
                    seed=seed,
                    policies=pols,
                    risk_cfg=risk_cfg,
                    hourly_rate_cad=rate,
                )
                checksums[f"{sc}:{sz}:{seed}"] = prep.checksum
                for b_mode, b_val in budget_specs:
                    if b_mode == "normalized_pct":
                        b_cad = round(prep.total_remediation_cost_cad * (b_val / 100.0), 2)
                        b_lbl = f"{int(b_val)}%"
                    else:
                        b_cad = b_val
                        b_lbl = f"${int(b_cad):,}"
                    for alg in algorithms:
                        tr = evaluate_trial(
                            prep,
                            algorithm=alg,
                            budget_cad=b_cad,
                            budget_label=b_lbl,
                            hourly_rate_cad=rate,
                            measure_memory=True,
                        )
                        tr.pop("selected_resource_uids", None)
                        tr["budget_mode"] = b_mode
                        trials.append(tr)
                completed_datasets += 1
                if completed_datasets % 60 == 0 or completed_datasets == n_datasets:
                    elapsed_so_far = round(time.perf_counter() - t0, 1)
                    print(
                        f"  Progress: {completed_datasets}/{n_datasets} datasets "
                        f"({len(trials):,}/{n_total_expected:,} trials) in {elapsed_so_far}s",
                        flush=True,
                    )

    elapsed = round(time.perf_counter() - t0, 2)
    fixed_trials = [t for t in trials if t["budget_mode"] == "fixed_cad"]
    norm_trials = [t for t in trials if t["budget_mode"] == "normalized_pct"]

    fixed_clustered = (
        compute_clustered_suite(fixed_trials, regime_label="fixed_cad") if fixed_trials else None
    )
    norm_clustered = (
        compute_clustered_suite(norm_trials, regime_label="normalized_pct") if norm_trials else None
    )
    fixed_stratified = (
        compute_stratified_analyses(fixed_trials, regime_label="fixed_cad") if fixed_trials else None
    )
    norm_stratified = (
        compute_stratified_analyses(norm_trials, regime_label="normalized_pct") if norm_trials else None
    )

    # Save raw CSV files
    write_csv(out_dir / "raw_trials.csv", trials)
    if fixed_trials:
        write_csv(out_dir / "raw_trials_fixed_cad.csv", fixed_trials)
    if norm_trials:
        write_csv(out_dir / "raw_trials_normalized_pct.csv", norm_trials)

    # Save clean seed-clustered statistical summary CSV
    summary_csv_rows: list[dict[str, Any]] = []
    for regime_name, suite in (
        ("fixed_cad", fixed_clustered),
        ("normalized_pct", norm_clustered),
    ):
        if not suite:
            continue
        paired_by_strat = {
            p["strategy"]: p for p in suite["primary_isir"]["paired_comparisons"]
        }
        for d in suite["primary_isir"]["descriptive"]:
            strat = d["strategy"]
            p = paired_by_strat.get(strat, {})
            summary_csv_rows.append(
                {
                    "budget_regime": regime_name,
                    "inference_unit": "independent_seed_cluster",
                    "n_independent_seeds": d["n"],
                    "strategy": strat,
                    "mean_isir": d["mean"],
                    "median_isir": d["median"],
                    "std_isir": d["std"],
                    "ci95_low": d["ci95_low"],
                    "ci95_high": d["ci95_high"],
                    "paired_diff_vs_severity": p.get("mean_difference", 0.0),
                    "pct_improvement_vs_severity": p.get("pct_improvement", 0.0),
                    "selected_test": p.get("selected_test", "baseline"),
                    "holm_adjusted_p": p.get("p_adjusted_holm", ""),
                    "cohens_dz": p.get("cohens_dz", ""),
                    "rank_biserial_r": p.get("rank_biserial_r", ""),
                    "avg_weighted_risk_reduction": d["avg_risk_reduction"],
                    "avg_remaining_critical": d["avg_remaining_critical"],
                    "avg_biz_crit_improved": d["avg_biz_crit_improved"],
                    "avg_policy_cov_delta_pct": d["avg_policy_cov_delta"],
                    "avg_budget_util_pct": d["avg_budget_util_pct"],
                    "avg_runtime_ms": d["avg_runtime_ms"],
                    "avg_memory_kb": d["avg_memory_kb"],
                }
            )
    write_csv(out_dir / "seed_clustered_summary.csv", summary_csv_rows)

    # Save stratified summary CSV (by budget, scenario, dataset size)
    strat_csv_rows: list[dict[str, Any]] = []
    for regime_name, strat_dict in (
        ("fixed_cad", fixed_stratified),
        ("normalized_pct", norm_stratified),
    ):
        if not strat_dict:
            continue
        for axis_name, bucket_map in strat_dict.items():
            for bucket_key, suite in bucket_map.items():
                paired_map = {
                    p["strategy"]: p for p in suite["primary_isir"]["paired_comparisons"]
                }
                for d in suite["primary_isir"]["descriptive"]:
                    p = paired_map.get(d["strategy"], {})
                    strat_csv_rows.append(
                        {
                            "budget_regime": regime_name,
                            "stratum_axis": axis_name,
                            "stratum_value": bucket_key,
                            "n_independent_seeds": d["n"],
                            "strategy": d["strategy"],
                            "mean_isir": d["mean"],
                            "ci95_low": d["ci95_low"],
                            "ci95_high": d["ci95_high"],
                            "pct_vs_severity": p.get("pct_improvement", 0.0),
                            "holm_adjusted_p": p.get("p_adjusted_holm", ""),
                            "cohens_dz": p.get("cohens_dz", ""),
                            "avg_remaining_critical": d["avg_remaining_critical"],
                            "avg_runtime_ms": d["avg_runtime_ms"],
                        }
                    )
    write_csv(out_dir / "stratified_summary.csv", strat_csv_rows)

    primary_compat = (
        fixed_clustered["primary_isir"]
        if fixed_clustered
        else (norm_clustered["primary_isir"] if norm_clustered else {})
    )
    weighted_compat = (
        fixed_clustered["secondary_weighted_risk"]
        if fixed_clustered
        else (norm_clustered["secondary_weighted_risk"] if norm_clustered else {})
    )

    manifest = {
        "experiment_id": cfg.get("experiment_id", "obscura-exp"),
        "name": cfg.get("name", "OBSCURA Experiment"),
        "generated_at_utc": datetime.now(UTC).isoformat(),
        "elapsed_seconds": elapsed,
        "total_trials": len(trials),
        "trial_count_breakdown": {
            "scenarios": len(scenarios),
            "dataset_sizes": len(sizes),
            "independent_seeds": num_seeds,
            "prepared_datasets": n_datasets,
            "algorithms": len(algorithms),
            "fixed_cad_budgets": len(fixed_budgets) if budget_mode != "normalized_pct" else 0,
            "normalized_pct_budgets": len(norm_budgets),
            "fixed_cad_trials": len(fixed_trials),
            "normalized_pct_trials": len(norm_trials),
            "total_trials": len(trials),
        },
        "independence_methodology": {
            "primary_unit_of_inference": (
                f"Independent random seed cluster (n={num_seeds}, seeds {seed_start}..{seed_start + num_seeds - 1})"
            ),
            "repeated_measurements_handling": (
                "Multiple budgets evaluated on the same (scenario, size, seed) dataset are repeated "
                "measurements, and identical integer seeds share initial RNG streams across scenarios/sizes. "
                "To avoid pseudoreplication, inferential paired tests (Shapiro-Wilk, paired t / Wilcoxon "
                "signed-rank, Holm-Bonferroni) and 95% Student-t CIs are computed after collapsing repeated "
                "measurements to one seed-level mean per (seed, strategy), both globally per budget regime "
                "and stratified individually by budget level, scenario, and dataset size."
            ),
        },
        "config": {**cfg, "num_seeds": num_seeds},
        "environment": get_runtime_environment_info(),
        "dataset_checksums": checksums,
        "statistics_primary_isir": primary_compat,
        "statistics_weighted_risk": weighted_compat,
        "statistics_fixed_cad_seed_clustered": fixed_clustered,
        "statistics_normalized_pct_seed_clustered": norm_clustered,
        "statistics_fixed_cad_stratified": fixed_stratified,
        "statistics_normalized_pct_stratified": norm_stratified,
    }
    (out_dir / "summary.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    (REPO_ROOT / "experiments" / "ENVIRONMENT.json").write_text(
        json.dumps(get_runtime_environment_info(), indent=2),
        encoding="utf-8",
    )
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description="Run reproducible OBSCURA prioritization experiments.")
    parser.add_argument(
        "--config",
        type=pathlib.Path,
        default=REPO_ROOT / "experiments/config/quick_experiment.yaml",
    )
    parser.add_argument("--seeds", type=int, default=None, help="Optional seed count override")
    args = parser.parse_args()
    res = run_from_config(args.config, max_seeds_override=args.seeds)
    print(
        f"Completed {res['experiment_id']}: {res['total_trials']:,} trials in "
        f"{res['elapsed_seconds']}s."
    )


if __name__ == "__main__":
    main()
