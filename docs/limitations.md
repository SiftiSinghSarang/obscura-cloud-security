# Known Limitations

OBSCURA is intentionally transparent about its scope and modeling boundaries:

1. **100% Synthetic Infrastructure:** All cloud resources, network relationships, fictional identities, PII inventories, and 90-day histories are deterministically generated synthetic records. OBSCURA does not connect to live AWS, Azure, or GCP accounts.
2. **Experimental Risk Scoring Formula:** The 5-factor linear finding model (`0.30*Severity + 0.25*Criticality + 0.20*Sensitivity + 0.15*Exposure + 0.10*Gap`) and Dominant + Bounded Residual aggregation ($\alpha = 0.15$) are proposed experimental models, not industry-certified risk formulas.
3. **Educational Compliance Mapping:** Coverage across NIST CSF 2.0, CIS Controls v8, ISO 27001:2022, SOC 2, GDPR, and Canadian PIPEDA reflects mapped technical policy checks only — never legal attestation or formal compliance certification.
4. **Simulated Effort & Cost Rates:** Engineering hours per control and `$145 CAD/hr` cost estimates are planning approximations and do not capture cross-resource shared automation economies of scale.
5. **Privacy Technique Boundaries:** Masking, HMAC-SHA256 pseudonymization, and tokenization do not guarantee mathematical anonymity; $k$-anonymity remains vulnerable to homogeneity and background-knowledge attacks; Differential Privacy budget tracking in the interactive lab is session-scoped.
6. **Public Demo Scope:** When `OBSCURA_PUBLIC_DEMO_MODE=true` is enabled for shared hosting, heavy 30-seed / 1,000-resource research matrices should be executed locally via CLI (`experiments/scripts/run_experiments.py`).
