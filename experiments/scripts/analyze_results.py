#!/usr/bin/env python3
"""
OBSCURA Statistical Analysis Script
-----------------------------------
Recomputes descriptive statistics, 95% Student-t CIs, Shapiro-Wilk normality checks,
paired t-tests / Wilcoxon signed-rank tests, effect sizes, and Holm-Bonferroni
corrections directly from any raw_trials.csv produced by run_experiments.py.

By default, collapses repeated measurements across budgets/sizes/scenarios into
independent seed-level clusters (n = num_seeds) to prevent pseudoreplication.
Pass `--no-cluster` only for unclustered descriptive inspection.
"""
from __future__ import annotations

import argparse
import csv
import json
import pathlib
import sys
from collections import defaultdict
from typing import Any

import numpy as np

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.engines.research_engine import compute_summary_and_paired_statistics  # noqa: E402

FLOAT_COLS = {
    "budget_cad",
    "budget_hours",
    "independent_impact_reduction",
    "total_risk_reduction",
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
}
INT_COLS = {
    "dataset_size",
    "seed",
    "remaining_critical_findings",
    "critical_findings_resolved",
    "business_critical_resources_improved",
    "resources_improved",
}
AGG_COLS = tuple(
    sorted((FLOAT_COLS | INT_COLS) - {"dataset_size", "seed", "budget_cad", "budget_hours"})
)


def load_raw_csv(csv_path: pathlib.Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with csv_path.open("r", encoding="utf-8") as fh:
        for rec in csv.DictReader(fh):
            parsed: dict[str, Any] = {}
            for k, v in rec.items():
                if k in FLOAT_COLS:
                    parsed[k] = float(v)
                elif k in INT_COLS:
                    parsed[k] = int(v)
                else:
                    parsed[k] = v
            rows.append(parsed)
    return rows


def cluster_by_seed(rows: list[dict[str, Any]], label: str = "seed_cluster") -> list[dict[str, Any]]:
    grouped: dict[tuple[int, str], list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        grouped[(int(r["seed"]), str(r["strategy"]))].append(r)
    out: list[dict[str, Any]] = []
    for (seed, strategy), grp in sorted(grouped.items()):
        rec: dict[str, Any] = {
            "scenario_slug": label,
            "dataset_size": 0,
            "seed": seed,
            "budget_label": label,
            "strategy": strategy,
        }
        for col in AGG_COLS:
            rec[col] = round(float(np.mean([float(x[col]) for x in grp])), 4)
        out.append(rec)
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description="Analyze raw OBSCURA research CSV results.")
    parser.add_argument("--input", type=pathlib.Path, required=True)
    parser.add_argument("--metric", type=str, default="independent_impact_reduction")
    parser.add_argument(
        "--budget-mode",
        type=str,
        default="all",
        choices=["all", "fixed_cad", "normalized_pct"],
        help="Filter rows by budget_mode column if present.",
    )
    parser.add_argument(
        "--no-cluster",
        action="store_true",
        help="Disable seed-level clustering (descriptive pooled view only).",
    )
    parser.add_argument("--output", type=pathlib.Path, default=None)
    args = parser.parse_args()

    trials = load_raw_csv(args.input)
    if args.budget_mode != "all" and trials and "budget_mode" in trials[0]:
        trials = [t for t in trials if str(t.get("budget_mode")) == args.budget_mode]

    analyzed = trials if args.no_cluster else cluster_by_seed(trials, label=args.budget_mode)
    report = compute_summary_and_paired_statistics(analyzed, metric=args.metric)
    report["clustered_by_seed"] = not args.no_cluster
    report["budget_mode_filter"] = args.budget_mode
    text = json.dumps(report, indent=2)
    if args.output:
        args.output.write_text(text, encoding="utf-8")
        print(f"Wrote statistical analysis to {args.output}")
    else:
        print(text)


if __name__ == "__main__":
    main()
