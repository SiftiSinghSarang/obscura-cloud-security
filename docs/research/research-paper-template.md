# [Author Draft] Context-Aware Cloud Security Risk Prioritization Under Constrained Remediation Budgets: An Experimental Evaluation Using Synthetic Multi-Cloud Environments

> **Author Note:** This structured academic manuscript template is prepared by OBSCURA to support reproducible graduate cybersecurity research. All measured numerical results must be inserted directly from exported `summary.json` / `raw_trials.csv` artifacts. Interpretation of findings and original academic conclusions are intentionally left for the project author to complete.

---

## Abstract
*[Author to complete after reviewing full 30-seed experimental outputs: summarize problem motivation, synthetic multi-cloud evaluation setup, independent impact metric, key statistical observations with 95% CIs, and primary limitations.]*

## 1. Introduction
Modern multi-cloud environments generate hundreds to thousands of concurrent misconfiguration alerts across compute, storage, database, network, and identity planes. Traditional Cloud Security Posture Management (CSPM) triage relies heavily on static severity labels (`Critical`, `High`, `Medium`, `Low`), which omit asset business criticality, data sensitivity, network exposure, and engineering remediation effort. Under finite security engineering budgets, static severity triage may misallocate effort. This work presents an experimental evaluation framework (**OBSCURA**) comparing five prioritization strategies across reproducibly seeded synthetic multi-cloud environments.

## 2. Related Work
- **Cybersecurity Governance & Cloud Benchmarks:** NIST Cybersecurity Framework (CSF) 2.0 (NIST, 2024) and CIS Critical Security Controls v8 (CIS, 2021) establish foundational defensive posture controls across asset management, identity, data security, logging, and recovery.
- **Combinatorial Budget Optimization:** Budget-constrained remediation selection maps naturally to the classical 0/1 Knapsack problem when candidate actions are disjoint and additive (Martello & Toth, 1990; Kellerer, Pferschy, & Pisinger, 2004).
- **Privacy Engineering & Statistical Evaluation:** Rigorous privacy-preserving analytics rely on formal Differential Privacy guarantees (Dwork & Roth, 2014), while paired algorithmic benchmarks require assumption-checked tests (Shapiro & Wilk, 1965; Wilcoxon, 1945), effect sizes (Cohen, 1988), and multiple-comparison control (Holm, 1979).

## 3. Research Question & Hypotheses
- **RQ:** How effectively does context-aware cloud security risk prioritization perform compared with traditional severity-based prioritization under constrained remediation budgets?
- **$H_0$:** No statistically significant paired difference in Independent Synthetic Impact Reduction (ISIR) under constrained budgets.
- **$H_1$:** Statistically significant paired difference in ISIR under constrained budgets.

## 4. Proposed Methodology
*(Reference `docs/research/methodology.md` and `docs/research/algorithms.md` for the five compared strategies, disjoint per-resource anti-double-counting bundles, and paired experimental design.)*

## 5. Mathematical Model
*(Reference `docs/research/mathematical-model.md` for the 5-factor experimental finding risk score, Dominant-Finding + Bounded-Residual aggregation vs. Probabilistic Union, and the orthogonal Independent Synthetic Impact Model.)*

## 6. Experimental Setup
- **Synthetic Datasets:** 4 organization profiles (`startup`, `ecommerce`, `financial`, `enterprise`), 4 scales (`100`, `300`, `500`, `1,000` resources), $\ge 30$ independent seeds, SHA-256 dataset checksums.
- **Budget Conditions:** Fixed CAD (`$1,000`–`$25,000`) and Normalized (`10%`–`75%` of total dataset remediation cost).
- **Hardware & Software Environment:** *[Paste directly from `experiments/ENVIRONMENT.json`.]*

## 7. Results
*[Author to populate directly from exported `summary_csv` and `raw_trials.csv` tables and high-resolution SVG/PNG charts generated in OBSCURA Research Lab:]*
- **Table 1:** Descriptive Statistics & 95% CIs (Primary Metric: ISIR)
- **Table 2:** Paired Hypothesis Tests vs. Severity-First (Shapiro-Wilk, Paired $t$ / Wilcoxon, Holm-Bonferroni Adjusted $p$, Effect Sizes)
- **Figure 1:** Independent Impact Reduction vs. Budget Curves
- **Figure 2:** Algorithm Runtime & Memory Scaling ($N = 100 \dots 1000$)
- **Table 3:** Weight, Missing-Data & Aggregation Sensitivity Analysis ($\rho$, $\tau$, Jaccard Overlap)

## 8. Discussion
*[Author to write original analysis comparing trade-offs between headline critical alert reduction (Severity-First), contextual asset impact (Context-Aware), and effort-aware combinatorial optimization (Risk-per-Effort & 0/1 Knapsack).]*

## 9. Threats to Validity
*(See `docs/research/limitations.md` — address internal, construct, and external validity transparently.)*

## 10. Limitations
*(Document synthetic effort rates, per-resource bundling assumption, discretization granularity, and absence of live enterprise incident telemetry.)*

## 11. Future Work
*[Author to complete — e.g., cross-resource shared-control economies of scale, multi-objective Pareto optimization jointly balancing ISIR and Critical alert SLAs, and empirical validation against anonymized real-world telemetry.]*

## 12. Conclusion
*[Author to write original conclusions grounded strictly in measured experimental evidence.]*

## References
1. Center for Internet Security (CIS). (2021). *CIS Critical Security Controls Version 8*. https://www.cisecurity.org/controls/v8
2. Cohen, J. (1988). *Statistical Power Analysis for the Behavioral Sciences* (2nd ed.). Lawrence Erlbaum Associates.
3. Dwork, C., & Roth, A. (2014). The Algorithmic Foundations of Differential Privacy. *Foundations and Trends in Theoretical Computer Science*, 9(3–4), 211–407. https://doi.org/10.1561/0400000042
4. Holm, S. (1979). A Simple Sequentially Rejective Multiple Test Procedure. *Scandinavian Journal of Statistics*, 6(2), 65–70.
5. Kellerer, H., Pferschy, U., & Pisinger, D. (2004). *Knapsack Problems*. Springer. https://doi.org/10.1007/978-3-540-24777-7
6. Martello, S., & Toth, P. (1990). *Knapsack Problems: Algorithms and Computer Implementations*. John Wiley & Sons.
7. National Institute of Standards and Technology (NIST). (2024). *The NIST Cybersecurity Framework (CSF) 2.0* (NIST CSWP 29). https://doi.org/10.6028/NIST.CSWP.29
8. Shapiro, S. S., & Wilk, M. B. (1965). An Analysis of Variance Test for Normality (Complete Samples). *Biometrika*, 52(3–4), 591–611. https://doi.org/10.1093/biomet/52.3-4.591
9. Wilcoxon, F. (1945). Individual Comparisons by Ranking Methods. *Biometrics Bulletin*, 1(6), 80–83. https://doi.org/10.2307/3001968
