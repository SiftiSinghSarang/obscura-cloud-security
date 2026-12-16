# Limitations & Threats to Validity

## Internal Validity
- **Synthetic Effort & Cost Model:** Engineering effort hours per policy and the `$145 CAD/hr` planning rate are deterministic synthetic approximations, not measured enterprise labor telemetry.
- **Disjoint Bundling Assumption:** Grouping findings per resource prevents within-resource double-counting, but ignores cross-resource economies of scale (e.g., applying one org-wide Terraform KMS module across 50 buckets).
- **Knapsack Discretization:** Discretizing effort into 0.5-hour capacity units makes exact DP fast, but introduces minor rounding if fractional costs outside 0.5h increments were introduced.

## Construct Validity
- **Proxy Impact Metric:** Although the Independent Synthetic Impact Reduction (ISIR) avoids OBSCURA's 5-factor linear weights, it remains a synthetic structural model rather than observed incident loss data.
- **Missing-Data Handling:** The default conservative midpoint (`50/100`) prevents silent zeroing of unknown states, but can compress variance when many attributes are unknown; sensitivity testing (`penalize_unknown`, `exclude_and_flag`) is required.

## External Validity
- **Synthetic Cloud Topologies:** Multi-cloud resources, IAM relationships, and PII inventories are synthetically generated and cannot be generalized directly to live production enterprises without empirical validation.
- **Educational Scope:** Compliance mappings and privacy transformations are educational simulations and do not constitute legal or audit certification.
