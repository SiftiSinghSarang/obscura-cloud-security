#!/usr/bin/env python3
"""
OBSCURA Standalone Comparative SVG Chart Generator
--------------------------------------------------
Generates editorial-styled comparative SVG charts with 95% Student-t confidence
intervals directly from `summary.json` produced by `run_experiments.py`.
"""
from __future__ import annotations

import argparse
import json
import pathlib
from typing import Any

COLORS = {
    "severity_first": "#9F1D35",
    "context_aware": "#7B2465",
    "risk_per_effort": "#FFAB65",
    "knapsack_01": "#501B3D",
    "random_baseline": "#9A8594",
}

LABELS = {
    "severity_first": "Severity-First",
    "context_aware": "Context-Aware",
    "risk_per_effort": "Risk / Effort",
    "knapsack_01": "0/1 Knapsack",
    "random_baseline": "Random",
}

ALGO_ORDER = [
    "severity_first",
    "context_aware",
    "risk_per_effort",
    "knapsack_01",
    "random_baseline",
]


def _legend_svg(x: int, y: int) -> str:
    parts = []
    cx = x
    for alg in ALGO_ORDER:
        col = COLORS[alg]
        lbl = LABELS[alg]
        parts.append(
            f'<rect x="{cx}" y="{y}" width="11" height="11" rx="2.5" fill="{col}"/>'
            f'<text x="{cx + 16}" y="{y + 9.5}" font-family="sans-serif" font-size="11" fill="#350C28">{lbl}</text>'
        )
        cx += 132
    return "".join(parts)


def render_bar_svg(descriptive: list[dict[str, Any]], title: str, subtitle: str) -> str:
    w, h = 780, 380
    max_val = max((float(d["ci95_high"]) for d in descriptive), default=1.0) * 1.18
    if max_val <= 0:
        max_val = 1.0
    bars = []
    bar_w = 88
    gap = 42
    start_x = 88
    base_y = 300
    chart_h = 200

    for idx, d in enumerate(descriptive):
        strat = str(d["strategy"])
        mean_v = float(d["mean"])
        lo = float(d["ci95_low"])
        hi = float(d["ci95_high"])
        bh = (mean_v / max_val) * chart_h
        x = start_x + idx * (bar_w + gap)
        y = base_y - bh
        ci_y1 = base_y - (hi / max_val) * chart_h
        ci_y2 = base_y - (lo / max_val) * chart_h
        cx = x + bar_w / 2
        col = COLORS.get(strat, "#501B3D")
        label = LABELS.get(strat, strat)
        bars.append(
            f'<rect x="{x:.1f}" y="{y:.1f}" width="{bar_w}" height="{bh:.1f}" rx="6" fill="{col}" />'
            f'<line x1="{cx:.1f}" y1="{ci_y1:.1f}" x2="{cx:.1f}" y2="{ci_y2:.1f}" stroke="#350C28" stroke-width="2" />'
            f'<line x1="{cx - 8:.1f}" y1="{ci_y1:.1f}" x2="{cx + 8:.1f}" y2="{ci_y1:.1f}" stroke="#350C28" stroke-width="2" />'
            f'<line x1="{cx - 8:.1f}" y1="{ci_y2:.1f}" x2="{cx + 8:.1f}" y2="{ci_y2:.1f}" stroke="#350C28" stroke-width="2" />'
            f'<text x="{cx:.1f}" y="{ci_y1 - 8:.1f}" text-anchor="middle" font-family="monospace" font-size="11" fill="#350C28">{mean_v:.1f}</text>'
            f'<text x="{cx:.1f}" y="{base_y + 20}" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#350C28">{label}</text>'
            f'<text x="{cx:.1f}" y="{base_y + 34}" text-anchor="middle" font-family="monospace" font-size="9.5" fill="#795D70">[{lo:.1f}, {hi:.1f}]</text>'
        )

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
        f'<rect width="{w}" height="{h}" rx="16" fill="#FCF5EF" stroke="#E5CED7" stroke-width="1.5"/>'
        f'<text x="36" y="40" font-family="Georgia, serif" font-size="19" font-weight="bold" fill="#3D0C2E">{title}</text>'
        f'<text x="36" y="60" font-family="sans-serif" font-size="11.5" fill="#795D70">{subtitle}</text>'
        f'<line x1="64" y1="{base_y}" x2="{w - 36}" y2="{base_y}" stroke="#E5CED7" stroke-width="1.5"/>'
        + "".join(bars)
        + f'<text x="36" y="{h - 14}" font-family="monospace" font-size="9.5" fill="#795D70">OBSCURA Synthetic Research Suite — Seed-Clustered 95% Student-t CIs (n=30 independent seeds)</text>'
        "</svg>"
    )


def render_grouped_curve_svg(
    buckets: dict[str, dict[str, Any]],
    bucket_keys: list[str],
    title: str,
    subtitle: str,
    x_label: str,
    *,
    metric_key: str = "mean",
    y_suffix: str = "",
) -> str:
    w, h = 840, 420
    left, right, top, bottom = 74, 40, 96, 336
    plot_w = w - left - right
    plot_h = bottom - top

    all_vals: list[float] = []
    lookup: dict[str, dict[str, dict[str, Any]]] = {}
    for bk in bucket_keys:
        desc = buckets[bk]["primary_isir"]["descriptive"]
        lookup[bk] = {str(d["strategy"]): d for d in desc}
        for d in desc:
            hi = float(d["ci95_high"]) if metric_key == "mean" else float(d[metric_key])
            all_vals.append(hi)

    max_y = max(all_vals, default=1.0) * 1.15
    if max_y <= 0:
        max_y = 1.0

    # Horizontal gridlines
    grid = []
    for i in range(5):
        frac = i / 4
        gy = bottom - frac * plot_h
        gv = frac * max_y
        grid.append(
            f'<line x1="{left}" y1="{gy:.1f}" x2="{w - right}" y2="{gy:.1f}" stroke="#E5CED7" stroke-dasharray="3 3" />'
            f'<text x="{left - 10}" y="{gy + 4:.1f}" text-anchor="end" font-family="monospace" font-size="10" fill="#795D70">{gv:.1f}{y_suffix}</text>'
        )

    # X-axis positions
    n_x = max(1, len(bucket_keys))
    xs = [
        left + (plot_w * (i / max(1, n_x - 1))) if n_x > 1 else left + plot_w / 2
        for i in range(n_x)
    ]
    x_ticks = [
        f'<text x="{xs[i]:.1f}" y="{bottom + 20}" text-anchor="middle" font-family="monospace" font-size="11" fill="#350C28">{bucket_keys[i]}</text>'
        for i in range(n_x)
    ]

    lines_and_pts = []
    for alg in ALGO_ORDER:
        col = COLORS[alg]
        pts = []
        for i, bk in enumerate(bucket_keys):
            d = lookup[bk].get(alg)
            if not d:
                continue
            val = float(d[metric_key])
            px = xs[i]
            py = bottom - (val / max_y) * plot_h
            pts.append((px, py, d))
        if len(pts) > 1:
            path_d = "M " + " L ".join(f"{px:.1f} {py:.1f}" for px, py, _ in pts)
            lines_and_pts.append(
                f'<path d="{path_d}" fill="none" stroke="{col}" stroke-width="2.6" stroke-linejoin="round" />'
            )
        for px, py, d in pts:
            if metric_key == "mean":
                lo_y = bottom - (float(d["ci95_low"]) / max_y) * plot_h
                hi_y = bottom - (float(d["ci95_high"]) / max_y) * plot_h
                lines_and_pts.append(
                    f'<line x1="{px:.1f}" y1="{hi_y:.1f}" x2="{px:.1f}" y2="{lo_y:.1f}" stroke="{col}" stroke-width="1.5" opacity="0.65" />'
                )
            lines_and_pts.append(
                f'<circle cx="{px:.1f}" cy="{py:.1f}" r="4.2" fill="{col}" stroke="#FCF5EF" stroke-width="1.4" />'
            )

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
        f'<rect width="{w}" height="{h}" rx="16" fill="#FCF5EF" stroke="#E5CED7" stroke-width="1.5"/>'
        f'<text x="36" y="38" font-family="Georgia, serif" font-size="19" font-weight="bold" fill="#3D0C2E">{title}</text>'
        f'<text x="36" y="57" font-family="sans-serif" font-size="11.5" fill="#795D70">{subtitle}</text>'
        + _legend_svg(36, 70)
        + "".join(grid)
        + f'<line x1="{left}" y1="{bottom}" x2="{w - right}" y2="{bottom}" stroke="#350C28" stroke-width="1.2"/>'
        + "".join(x_ticks)
        + "".join(lines_and_pts)
        + f'<text x="{w / 2:.1f}" y="{bottom + 42}" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#795D70">{x_label}</text>'
        + f'<text x="36" y="{h - 14}" font-family="monospace" font-size="9.5" fill="#795D70">OBSCURA Full 30-Seed Synthetic Study — Vertical whiskers denote 95% Student-t CIs (n=30 independent seeds)</text>'
        "</svg>"
    )


def generate_suite_charts(summary_path: pathlib.Path, out_dir: pathlib.Path) -> list[pathlib.Path]:
    data = json.loads(summary_path.read_text(encoding="utf-8"))
    out_dir.mkdir(parents=True, exist_ok=True)
    written: list[pathlib.Path] = []

    fixed_c = data.get("statistics_fixed_cad_seed_clustered")
    norm_c = data.get("statistics_normalized_pct_seed_clustered")
    fixed_s = data.get("statistics_fixed_cad_stratified")
    norm_s = data.get("statistics_normalized_pct_stratified")

    if fixed_c:
        p = out_dir / "isir_overall_fixed_cad.svg"
        p.write_text(
            render_bar_svg(
                fixed_c["primary_isir"]["descriptive"],
                "Overall ISIR — Fixed CAD Budgets ($1k–$25k)",
                "Seed-clustered mean Independent Synthetic Impact Reduction across 4 scenarios x 4 sizes (n=30 seeds)",
            ),
            encoding="utf-8",
        )
        written.append(p)

    if norm_c:
        p = out_dir / "isir_overall_normalized_pct.svg"
        p.write_text(
            render_bar_svg(
                norm_c["primary_isir"]["descriptive"],
                "Overall ISIR — Normalized Budgets (10%–75% of Remediation Cost)",
                "Seed-clustered mean Independent Synthetic Impact Reduction across 4 scenarios x 4 sizes (n=30 seeds)",
            ),
            encoding="utf-8",
        )
        written.append(p)

    if fixed_s:
        b_keys = list(fixed_s["by_budget"].keys())
        p = out_dir / "isir_by_budget_fixed_cad.svg"
        p.write_text(
            render_grouped_curve_svg(
                fixed_s["by_budget"],
                b_keys,
                "ISIR vs. Fixed Remediation Budget (CAD)",
                "Mean ISIR across 4 scenarios and 4 dataset sizes with 95% seed-clustered CIs",
                "Hypothetical Remediation Budget (CAD)",
            ),
            encoding="utf-8",
        )
        written.append(p)

        sc_keys = ["startup", "ecommerce", "financial", "enterprise"]
        sc_present = [k for k in sc_keys if k in fixed_s["by_scenario"]]
        if sc_present:
            p = out_dir / "isir_by_scenario_fixed_cad.svg"
            p.write_text(
                render_grouped_curve_svg(
                    fixed_s["by_scenario"],
                    sc_present,
                    "ISIR by Organization Scenario (Fixed CAD Budgets)",
                    "Seed-clustered mean ISIR per scenario across dataset sizes 100–1,000",
                    "Synthetic Organization Scenario",
                ),
                encoding="utf-8",
            )
            written.append(p)

        sz_keys = sorted(fixed_s["by_dataset_size"].keys(), key=int)
        if sz_keys:
            p = out_dir / "runtime_by_dataset_size.svg"
            p.write_text(
                render_grouped_curve_svg(
                    fixed_s["by_dataset_size"],
                    sz_keys,
                    "Algorithm Mean Execution Time vs. Dataset Size",
                    "Mean solver runtime (ms) across 4 scenarios and 5 fixed budgets (n=30 seeds)",
                    "Synthetic Resource Count (N)",
                    metric_key="avg_runtime_ms",
                    y_suffix="ms",
                ),
                encoding="utf-8",
            )
            written.append(p)

    if norm_s:
        nb_keys = list(norm_s["by_budget"].keys())
        p = out_dir / "isir_by_budget_normalized_pct.svg"
        p.write_text(
            render_grouped_curve_svg(
                norm_s["by_budget"],
                nb_keys,
                "ISIR vs. Normalized Remediation Budget (% of Total Cost)",
                "Scale-invariant comparison across 10%, 25%, 50%, and 75% cost caps (n=30 seeds)",
                "Normalized Remediation Budget (% of Total Remediation Cost)",
            ),
            encoding="utf-8",
        )
        written.append(p)

    return written


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate SVG research charts from summary.json.")
    parser.add_argument("--summary", type=pathlib.Path, required=True)
    parser.add_argument("--output", type=pathlib.Path, default=None, help="Single SVG path (legacy)")
    parser.add_argument("--output-dir", type=pathlib.Path, default=None, help="Directory for full chart suite")
    args = parser.parse_args()

    if args.output_dir is not None:
        paths = generate_suite_charts(args.summary, args.output_dir)
        print(f"Generated {len(paths)} comparative SVG charts in {args.output_dir}")
    else:
        data = json.loads(args.summary.read_text(encoding="utf-8"))
        desc = data["statistics_primary_isir"]["descriptive"]
        svg = render_bar_svg(
            desc,
            data.get("name", "OBSCURA Experiment"),
            "Mean Independent Synthetic Impact Reduction with 95% Student-t CIs",
        )
        out = args.output or (args.summary.parent / "isir_comparison.svg")
        out.write_text(svg, encoding="utf-8")
        print(f"Wrote SVG chart to {out}")


if __name__ == "__main__":
    main()
