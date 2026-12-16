# Research Question & Hypotheses

## Primary Research Question

> **How effectively does context-aware cloud security risk prioritization perform compared with traditional severity-based prioritization under constrained remediation budgets?**

## Research Objectives

1. Quantify non-circular security impact reduction across five prioritization strategies (**Severity-First**, **Context-Aware Weighted Risk**, **Risk-Reduction-per-Effort**, **0/1 Knapsack Optimization**, and a **Reproducible Random Baseline**) under identical synthetic multi-cloud starting states and constrained engineering budgets.
2. Evaluate paired performance differences across at least **30 independent random seeds** per configuration using assumption-checked statistical tests and multiple-comparison corrections.
3. Measure computational scaling (execution time and peak Python memory allocation) across synthetic environments ranging from **100 to 1,000 cloud resources**.
4. Test the sensitivity of algorithm rankings and remediation selections to alternative risk weights, missing-data strategies, and risk aggregation formulas.

## Pre-Registered Primary Evaluation Metric

- **Independent Synthetic Impact Reduction (ISIR):** Defined prior to running experiments using orthogonal asset signals (topology graph centrality, unprotected synthetic PII record volume, production tier multiplier, and unweighted missing defense-in-depth layers) so no proposed ranking algorithm is evaluated solely on its own objective function.

## Hypotheses

- **Null Hypothesis ($H_0$):** Under identical constrained remediation budgets, there is no statistically significant paired difference in Independent Synthetic Impact Reduction (ISIR) between context-aware or budget-optimized prioritization strategies and traditional severity-first prioritization across independently seeded synthetic multi-cloud environments.
- **Alternative Hypothesis ($H_1$):** Under identical constrained remediation budgets, context-aware and/or effort-aware optimization strategies produce a statistically significant paired difference in Independent Synthetic Impact Reduction (ISIR) compared with traditional severity-first prioritization.

## Experimental Variables

- **Independent Variables:** Prioritization algorithm (5 levels), dataset size (`100`, `300`, `500`, `1000`), organization scenario (`startup`, `ecommerce`, `financial`, `enterprise`), remediation budget (fixed CAD `1,000`–`25,000` and normalized `10%`–`75%`), risk-model weights, missing-data policy, and aggregation formula.
- **Dependent Variables:** Independent Synthetic Impact Reduction (primary), OBSCURA weighted risk reduction, remaining critical findings, business-critical resources improved, policy coverage improvement (%), budget utilization (%), remediation efficiency, remaining risk index, engineering hours consumed, algorithm runtime (ms), and peak memory (KB).
- **Controlled Variables:** Identical generated synthetic cloud environment per `(scenario, size, seed)` tuple, identical 28-policy defensive YAML catalog, identical disjoint per-resource bundle set, and identical simulated engineering rate (`$145 CAD/hr`).
