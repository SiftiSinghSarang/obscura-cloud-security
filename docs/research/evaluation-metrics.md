# Evaluation Metrics

## Pre-Registered Primary Metric (Non-Circular)

1. **Independent Synthetic Impact Reduction (ISIR):** Sum of orthogonal asset impact scores retired by selected remediation bundles. Defined before experimentation so no ranking strategy is evaluated solely by its own scoring formula.

## Secondary Security & Operational Metrics

2. **Total Weighted Risk Reduction:** Sum of OBSCURA resource risk points retired across selected disjoint bundles.
3. **Remaining Critical Findings:** Count of open `critical` severity findings remaining after spending the budget.
4. **Business-Critical Resources Improved:** Count of `critical` or `high` business-criticality assets fully remediated.
5. **Policy Coverage Improvement (%):** Percentage-point increase in passing applicable policy evaluations.
6. **Budget Utilization (%):** Percentage of available CAD budget effectively allocated.
7. **Remediation Efficiency:** Independent impact reduction per `$1,000 CAD` spent (and modeled risk reduction per `$1,000 CAD`).
8. **Remaining Risk Index:** Criticality-weighted residual portfolio risk (`0–100`, lower is better).
9. **Engineering Hours Consumed:** Total simulated engineering hours required for selected bundles.
10. **Computational Performance:** Measured wall-clock **execution time (ms)** via `time.perf_counter()` and **peak memory (KB)** via `tracemalloc`.
