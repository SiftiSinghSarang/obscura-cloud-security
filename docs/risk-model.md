# OBSCURA Explainable Risk Scoring Model

> **Methodology Disclaimer:** OBSCURA's scoring formula is a **proposed experimental weighted model** created for defensive cloud risk prioritization and academic evaluation. It is **not** an industry-certified risk standard or compliance certification metric.

---

## 1. Finding-Level Risk Calculation

Every open finding (`fail` or `unknown` policy evaluation) is scored on a normalized `0–100` scale using five explicit factors:

$$\text{Risk Score} = 0.30 \times \text{Severity} + 0.25 \times \text{Business Criticality} + 0.20 \times \text{Data Sensitivity} + 0.15 \times \text{Exposure} + 0.10 \times \text{Control Coverage Gap}$$

Weights are configurable by Administrators in Settings with strict validation ensuring every weight lies in $[0, 1]$ and $\sum w_i = 1.00$.

### Factor Normalization Scales (`0–100`)

| Factor | Levels & Normalized Values |
|---|---|
| **Finding Severity** (`0.30`) | `low = 25`, `medium = 50`, `high = 78`, `critical = 96` |
| **Business Criticality** (`0.25`) | `low = 20`, `medium = 48`, `high = 76`, `critical = 95` |
| **Data Sensitivity** (`0.20`) | `public = 15`, `internal = 42`, `confidential = 74`, `restricted = 95` |
| **Exposure Classification** (`0.15`) | `private = 15`, `internal = 38`, `partner = 68`, `public = 95` |
| **Control Coverage Gap** (`0.10`) | Percentage (`0–100`) of applicable policies on the resource currently failing or unknown |

### Risk Categories

- **0 – 24:** Low
- **25 – 49:** Medium
- **50 – 74:** High
- **75 – 100:** Critical

---

## 2. Handling Missing Telemetry (`unknown` Evaluations)

Synthetic environments intentionally include missing (`null`) control attributes to mirror real-world cloud telemetry blind spots. OBSCURA supports three configurable missing-data strategies:

1. **Conservative Midpoint (`50/100`) — Default:** Assigns a neutral midpoint (`50.0`) to any missing factor and attaches an explicit `unknown` telemetry badge to the finding breakdown.
   - *Limitations:* A fixed midpoint can understate severe unmonitored failures (e.g., an unencrypted public database with missing telemetry) or over-penalize benign telemetry lag on low-risk dev resources. Sensitivity to this assumption will be evaluated directly in Phase 7's Research Lab.
2. **Penalize Unknown (`75/100`):** Treats missing telemetry conservatively as elevated risk.
3. **Exclude & Flag:** Re-normalizes the remaining known factor weights to sum to `1.00` while surfacing `missing_data_applied = true`.

---

## 3. Deduplication & Resource-Level Aggregation

Findings are strictly deduplicated per `(scenario_id, resource_id, policy_id)` in both the Python risk engine (`deduplicate_findings`) and SQLite/PostgreSQL unique constraints so repeated scans or simulation passes can never inflate scores.

### Default Model: Dominant Finding + Bounded Residual
For a resource with deduplicated open finding scores sorted $r_1 \ge r_2 \ge \dots \ge r_k$:

$$R_{\text{resource}} = \min\!\left(100,\; r_1 + \alpha \sum_{i=2}^{k} r_i\right), \quad \alpha = 0.15 \text{ (configurable in } [0.05, 0.50]\text{)}$$

- **Strength:** Preserves the prominence of the single highest risk driver while adding bounded incremental pressure for compounding weaknesses.
- **Limitation:** Choice of residual factor $\alpha$ is a modeling hyperparameter subject to sensitivity analysis.

### Experimental Comparison Model: Probabilistic Union (Research Lab)

$$R_{\text{union}} = 100 \times \left(1 - \prod_{i=1}^{k}\left(1 - \frac{r_i}{100}\right)\right)$$

- **Independence Assumption & Limitation:** Treats normalized risk scores as independent failure probabilities. In real cloud architectures, misconfigurations are strongly correlated (e.g., an unhardened VPC template fails multiple policies simultaneously). Consequently, `probabilistic_union` saturates rapidly toward `100` even when a resource accumulates only low-severity findings (e.g., ten `22/100` findings yield `91.7/100`).

---

## 4. Overall Security Posture Score

The overall risk index is the business-criticality-weighted mean of resource-level risk scores (weights: `low = 0.75`, `medium = 1.00`, `high = 1.35`, `critical = 1.75`), and the Security Posture Score is:

$$\text{Posture Score} = \text{clamp}_{[0, 100]}\!\left(100 - \text{Overall Risk Index}\right)$$
