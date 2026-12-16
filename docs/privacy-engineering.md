# Privacy Engineering & Interactive PETs Lab

OBSCURA's Privacy & Data Protection module operates exclusively on **100% synthetic personal information** and fictional Canadian customer datasets.

## 1. Synthetic PII Inventory & Residency
Tracks synthetic data stores across AWS, Azure, and GCP regions (mapped to geographic jurisdictions such as Canada Central, Canada Montréal, US East, EU Ireland/Frankfurt) alongside encryption at rest/in transit, retention policy compliance (`actual_retention_days <= retention_policy_days`), data minimization, ownership, and Privacy Impact Assessment (PIA) status.

## 2. Distinction Between Privacy Techniques

| Technique | Reversible? | Preserves Joinability? | Guarantees Mathematical Anonymity? | Notes |
|---|---|---|---|---|
| **Data Masking** | No (destructive display) | Partial | **No** | Obscures direct identifiers for UI/testing; quasi-identifiers still allow record linkage |
| **Pseudonymization (HMAC-SHA256)** | With secret key | Yes | **No** | Remains personal data under GDPR Art. 4(5) & Canadian PIPEDA |
| **Tokenization** | Via isolated vault | Yes | **No** | Reduces downstream blast radius; reversible by authorized vault holders |
| **Data Generalization** | No | Reduced | **No** | Coarsens attributes (age bands, postal FSA) without checking outlier uniqueness |
| **k-Anonymity** | No | Reduced | **Partial (Identity only)** | Guarantees every retained row shares quasi-identifiers with $\ge k-1$ others; vulnerable to homogeneity & background-knowledge attacks |
| **Differential Privacy (OpenDP 0.16.0)** | N/A (Aggregate) | N/A | **Formal $(\varepsilon)$-DP on Aggregates** | Adds calibrated Rust-backed Laplace noise ($b = \Delta f / \varepsilon$) verified via `mechanism.map(sensitivity)` with sequential privacy budget ($\varepsilon$) tracking |

## 3. Methodological Separation in Privacy vs. Utility Sweeps
Because $k$-anonymity (syntactic microdata equivalence classes) and $\varepsilon$-differential privacy (probabilistic output-perturbation guarantees) model fundamentally different adversaries, OBSCURA plots them on **separate experimental axes** rather than falsely equating $k$ and $\varepsilon$.
