# Prioritization Algorithms & Complexity

OBSCURA implements five reproducible prioritization strategies over **disjoint per-resource remediation bundles** (preventing double-counting under sub-additive risk aggregation). See [docs/research/algorithms.md](research/algorithms.md) for full pseudocode and [docs/research/mathematical-model.md](research/mathematical-model.md) for equations.

| Strategy | Ranking / Objective | Time Complexity | Space Complexity | Core Trade-Off |
|---|---|---|---|---|
| **Algorithm A: Severity-First** | Descending `(max_severity, critical_count)` | $O(n \log n)$ | $O(n)$ | Clears headline Critical alerts fastest; ignores context & effort cost |
| **Algorithm B: Context-Aware Weighted Risk** | Descending OBSCURA 5-factor risk reduction | $O(n \log n)$ | $O(n)$ | Protects crown-jewel production & PII assets; ignores effort cost |
| **Algorithm C: Risk-Reduction-per-Effort** | Descending efficiency $\Delta R_i / h_i$ | $O(n \log n)$ | $O(n)$ | High impact per CAD spent; greedy packing can leave small budget gaps |
| **Algorithm D: 0/1 Knapsack DP** | Exact DP maximizing $\sum x_i \Delta R_i$ s.t. $\sum x_i w_i \le C$ | $O(n \cdot C)$ | $O(n \cdot C)$ | Provably globally optimal for modeled risk (verified against $O(2^n)$ enumeration) |
| **Baseline E: Reproducible Random** | Seeded permutation `Random(seed + 99991)` | $O(n)$ | $O(n)$ | Controlled scientific lower-bound baseline |
