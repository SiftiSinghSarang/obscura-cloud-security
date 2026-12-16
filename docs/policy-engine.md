# OBSCURA Security Policy Engine

## Overview

OBSCURA evaluates synthetic multi-cloud configurations using a declarative, explainable policy engine ([policy_engine.py](../backend/app/engines/policy_engine.py)). All 28 policies live in human-readable YAML ([defensive_policies.yaml](../policies/defensive_policies.yaml)) and are strictly validated at load time against a JSON Schema ([policy.schema.json](../policies/policy.schema.json)).

## Policy Domains (28 Policies across 11 Domains)

| Domain | Count | Policy Codes |
|---|---:|---|
| Encryption Coverage | 4 | `OBS-ENC-001` – `OBS-ENC-004` |
| Multi-Factor Authentication | 2 | `OBS-MFA-001` – `OBS-MFA-002` |
| Backup Coverage | 3 | `OBS-BKP-001` – `OBS-BKP-003` |
| Data Classification | 2 | `OBS-CLS-001` – `OBS-CLS-002` |
| Logging Coverage | 3 | `OBS-LOG-001` – `OBS-LOG-003` |
| Access Review Requirements | 2 | `OBS-REV-001` – `OBS-REV-002` |
| Least-Privilege Principles | 3 | `OBS-LP-001` – `OBS-LP-003` |
| Resource Ownership | 2 | `OBS-OWN-001` – `OBS-OWN-002` |
| Retention Requirements | 2 | `OBS-RET-001` – `OBS-RET-002` |
| Environment Separation | 2 | `OBS-SEP-001` – `OBS-SEP-002` |
| Security Governance | 3 | `OBS-GOV-001` – `OBS-GOV-003` |

## Evaluation Outcomes

Every `(resource, policy)` pair resolves deterministically to one of four outcomes:

- **`pass`**: Applicability criteria matched and the synthetic attribute satisfies the expected operator (`equals`, `not_equals`, `gte`, `lte`, `not_empty`, `in`, `not_in`).
- **`fail`**: Applicability criteria matched and the attribute violates the expected state.
- **`not_applicable`**: The resource's type, environment, provider, or data sensitivity falls outside the policy's declared `applicability` scope.
- **`unknown`**: The policy applies, but the target synthetic attribute is `null` (missing telemetry). Unknown evaluations are surfaced explicitly in the UI and handled transparently by the Risk Scoring Engine.

## Runtime Policy Toggling & Deduplication

Analysts and Admins can enable or disable individual policies via `PATCH /api/v1/policies/{policy_code}` or the Settings page. Every toggle re-evaluates the active scenario and recalculates resource risk and posture scores while preserving composite uniqueness on `(scenario_id, resource_id, policy_id)`.
