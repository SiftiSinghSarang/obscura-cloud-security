# Research Methodology Overview

OBSCURA embeds a reproducible graduate-level experimental evaluation harness designed to answer:

> **How effectively does context-aware cloud security risk prioritization perform compared with traditional severity-based prioritization under constrained remediation budgets?**

For complete academic specifications, see the dedicated research dossier in `docs/research/`:
- [Research Question & Hypotheses](research/research-question.md)
- [Methodology & Non-Circular Evaluation](research/methodology.md)
- [Prioritization Algorithms](research/algorithms.md)
- [Mathematical Model](research/mathematical-model.md)
- [Experimental Design](research/experimental-design.md)
- [Evaluation Metrics](research/evaluation-metrics.md)
- [Statistical Analysis Protocol](research/statistical-analysis.md)
- [Limitations & Threats to Validity](research/limitations.md)
- [Reproducibility Guide](research/reproducibility.md)
- [Research Paper Template](research/research-paper-template.md)

## Status of Executed Experiments (Honest Classification)

| Study | Configuration | Trials | Status | Output Location |
|---|---|---|---|---|
| **Quick Interactive Pilot** | `enterprise`, `N=[100, 300]`, 5 seeds, 3 budgets, 5 algorithms | 150 trials (`0.38s`) | **Executed** | `experiments/results/quick_pilot/` |
| **30-Seed Enterprise Study** | `enterprise`, `N=[100, 300]`, 30 seeds (`1000..1029`), 5 fixed CAD budgets (`$1k–$25k`), 5 algorithms | 1,500 trials (`5.06s`) | **Executed** | `experiments/results/study_30seed_enterprise/` |
| **Full 4-Scenario × 4-Size Matrix** | All 4 scenarios × `N=[100, 300, 500, 1000]` × 30 seeds × 5 fixed budgets (plus 4 normalized budgets) | 12,000 fixed trials (~2.5 min est., ~18 MB peak RAM) | **Configured & Ready (Not Yet Executed)** | `experiments/config/full_research_matrix.yaml` |

All experimental statistics in OBSCURA are computed dynamically via **SciPy `1.18.1`** (Shapiro-Wilk normality check, Paired $t$-test / Wilcoxon signed-rank, Student-$t$ 95% CIs, Cohen's $d_z$, rank-biserial $r$, and Holm-Bonferroni correction). Interpretation of findings and final academic conclusions are left to the project author.
