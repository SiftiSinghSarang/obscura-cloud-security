# Statistical Analysis Protocol

## 1. Descriptive Statistics
For each prioritization strategy and metric across paired trials ($n \ge 30$ in Full Research Mode), OBSCURA computes:
- Mean, Median, Sample Standard Deviation ($s$, $ddof=1$), Minimum, Maximum, $Q_1$, $Q_3$, and Interquartile Range ($\text{IQR} = Q_3 - Q_1$).
- **Exact Student-$t$ 95% Confidence Intervals:** $\bar{x} \pm t_{0.975,\, n-1} \cdot \frac{s}{\sqrt{n}}$ via `scipy.stats.t.ppf`.

## 2. Paired Hypothesis Testing & Assumption Checking
Because all five algorithms are evaluated on identical `(scenario, size, seed, budget)` datasets, observations are strictly **paired** ($d_i = X_i - Y_i$):

1. **Normality Diagnostic:** Run the **Shapiro-Wilk test** (Shapiro & Wilk, 1965) on the paired differences $d_i$.
2. **Test Selection:**
   - If normality is not rejected ($p_{\text{Shapiro}} \ge 0.05$): report the **Paired $t$-test** with **Cohen's $d_z = \bar{d} / s_d$** (Cohen, 1988).
   - If normality is rejected ($p_{\text{Shapiro}} < 0.05$) or sample size is small: report the non-parametric **Wilcoxon signed-rank test** (Wilcoxon, 1945) with **Rank-Biserial Correlation ($r$)**.
   - Both statistics are stored transparently in raw CSV/JSON exports.
3. **Multiple-Comparison Correction:** Adjust the family of pairwise $p$-values using the **Holm-Bonferroni step-down procedure** (Holm, 1979) to control the Family-Wise Error Rate (FWER) at $\alpha = 0.05$.
4. **Percentage Improvements:** Computed strictly when the baseline mean exceeds zero; omitted (`N/A`) otherwise to prevent undefined or misleading ratios.
5. **Uncertainty Reporting:** Small sample runs (Quick Mode, $n < 30$) carry low statistical power and wide confidence intervals; p-values must always be interpreted jointly with effect sizes and 95% CIs.

## 3. Statistical Independence & Repeated Measurements
Evaluating multiple budget levels on the same `(scenario, dataset_size, seed)` environment creates **repeated measurements**, and reusing integer seeds `1000..1029` across scenarios and dataset sizes induces shared initial RNG streams across those strata. Treating all pooled rows (`12,000` fixed-CAD trials or `9,600` normalized-budget trials) as independent samples would cause **pseudoreplication** and artificially narrow confidence intervals and $p$-values.

To preserve statistical validity, `experiments/scripts/run_experiments.py` and `experiments/scripts/analyze_results.py` collapse repeated measurements within each independent random seed `s ∈ {1000..1029}` into a single seed-level mean per `(seed, strategy)` (**`n = 30` strictly independent paired seed clusters**) before running paired $t$ / Wilcoxon tests, Student-$t$ 95% CIs, and Holm-Bonferroni corrections. Stratified independent-seed analyses (`n = 30` per budget condition, per scenario, and per dataset size) are additionally exported in `stratified_summary.csv`.
