# Research Methodology

## Overview

OBSCURA uses a controlled, within-subjects (paired) simulation methodology operating exclusively on deterministically seeded synthetic multi-cloud environments. Every prioritization algorithm receives the exact same generated cloud resources, relationships, policy evaluation outcomes, disjoint per-resource remediation bundles, and budget cap.

## Preventing Circular Evaluation

A common methodological flaw in security scoring research is evaluating a proposed ranking formula exclusively by measuring improvement under that same formula. OBSCURA mitigates circularity through two controls:

1. **Orthogonal Primary Metric (ISIR):** The primary metric (`Independent Synthetic Impact Reduction`) is calculated from topology graph degree, logarithmic unprotected PII record volume, production tier status, and unweighted missing control layers — none of which use OBSCURA's 5-factor linear weights.
2. **Reproducible Random Baseline:** All four deterministic strategies are compared not only against Severity-First (industry status quo), but also against a seeded random selection baseline (`Random(seed + 99991)`) to verify improvement over chance.

## Preventing Double-Counting

Because OBSCURA's resource risk aggregation (`Dominant Finding + Bounded Residual`) is sub-additive across findings on the same asset, optimizing over individual findings would double-count risk reduction. Prior to ranking or optimization, all open findings on the same resource are grouped into a single **disjoint per-resource remediation bundle**, ensuring strict additivity across selected bundles.

## Experimental Workflow

1. **Pilot Calibration:** Execute a 3-seed pilot (`POST /api/v1/research/pilot`) to measure actual runtime (`ms/dataset`) and peak memory (`MB`) before launching the full 30-seed matrix.
2. **Paired Execution:** For each `(scenario, dataset_size, seed, budget)` cell, generate the synthetic dataset once, record its SHA-256 checksum, and execute all selected algorithms sequentially under identical constraints.
3. **Statistical Analysis:** Compute descriptive statistics, exact Student-$t$ 95% confidence intervals, Shapiro-Wilk normality diagnostics on paired differences, paired $t$-tests or Wilcoxon signed-rank tests, effect sizes, and Holm-Bonferroni corrections.
4. **Sensitivity Analysis:** Perturb the 5 risk weights, missing-data handling strategy, and aggregation model (`Dominant + Bounded Residual` vs. `Probabilistic Union`) to inspect ranking stability (Spearman $\rho$, Kendall's $\tau$) and remediation overlap (Jaccard similarity).
