# Mathematical Model

## 1. Explainable Five-Factor Finding Risk Model (Experimental)

For a failed or unknown policy evaluation $f$ on synthetic resource $r$, each factor is normalized to $[0, 100]$:

$$R(f) = w_s S(f) + w_c C(r) + w_d D(r) + w_e E(r) + w_g G(r)$$

with default experimental weights $(w_s, w_c, w_d, w_e, w_g) = (0.30, 0.25, 0.20, 0.15, 0.10)$ summing to $1.00$. Missing telemetry defaults to the conservative midpoint ($50/100$), with sensitivity alternatives `penalize_unknown` ($85/100$) and `exclude_and_flag` (weight re-normalization).

## 2. Deduplicated Resource-Level Risk Aggregation

Given deduplicated open finding scores $r_{(1)} \ge r_{(2)} \ge \dots \ge r_{(m)}$ on resource $r$:

- **Default — Dominant Finding + Bounded Residual ($\alpha = 0.15$):**
  $$R_{\text{res}}(r) = \min\!\left(100,\; r_{(1)} + \alpha \sum_{j=2}^{m} r_{(j)}\right)$$
- **Alternative Experimental Model — Probabilistic Union:**
  $$R_{\text{prob}}(r) = 100 \cdot \left(1 - \prod_{j=1}^{m} \left(1 - \frac{r_{(j)}}{100}\right)\right)$$
  *Assumption note:* Probabilistic union assumes statistical independence of finding exploit/failure events, which rarely holds strictly in coupled cloud architectures; it is included specifically for sensitivity comparison.

## 3. Portfolio Posture Score

Let $u_r$ denote the business-criticality weight of resource $r$. Portfolio risk and posture are:

$$\bar{R} = \frac{\sum_r u_r R_{\text{res}}(r)}{\sum_r u_r}, \qquad \text{Posture} = 100 - \bar{R} \in [0, 100].$$

## 4. Independent Synthetic Impact Model (Non-Circular Primary Metric)

To prevent circular evaluation, each asset $r$ with open findings receives an orthogonal structural impact score:

$$\text{Impact}(r) = T_{\text{prod}}(r) \cdot \big(1 + \ln(1 + \deg(r))\big) \cdot \big(1 + 0.35 \log_{10}(1 + P_{\text{exp}}(r))\big) \cdot \big(1 + 0.50 L_{\text{miss}}(r)\big)$$

where $\deg(r)$ is the asset's degree in the synthetic infrastructure graph, $P_{\text{exp}}(r)$ is unprotected synthetic PII record volume, $T_{\text{prod}}(r) \in \{1.0, 2.0\}$ denotes core production tier status, and $L_{\text{miss}}(r) \in \{0,\dots,5\}$ counts missing foundational control layers. The primary metric for a selected bundle set $S$ is $\text{ISIR}(S) = \sum_{r \in S} \text{Impact}(r)$.
