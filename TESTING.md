# OBSCURA Testing & Verification Guide

OBSCURA uses a multi-layered automated testing pyramid covering backend business logic, REST APIs, database migrations, security controls, frontend React components, and live Playwright browser E2E + responsive layouts.

---

## 1. Test Suites & Execution Commands

### Backend Unit, Integration, Migration & Security Tests (Pytest)
```bash
cd backend
.venv/bin/ruff check app ../tests
.venv/bin/pytest ../tests -v --cov=app --cov-report=term-missing
```

### Frontend Lint, TypeScript, Unit & Production Build (Vitest)
```bash
cd frontend
npm run lint
npm run typecheck
npm run test:coverage
npm run build
```

### End-to-End Browser & 6-Viewport Responsive Suite (Playwright)
With OBSCURA running locally on ports `5174` (frontend) and `8001` (backend):
```bash
cd frontend
npm run test:e2e
```

---

## 2. Automated Test Coverage Inventory

| Test Module | Scope Verified |
|---|---|
| `tests/test_phase1_foundation.py` | Health endpoint, security headers, Argon2id hashing, RBAC / demo read-only mode, evaluation deduplication constraint, quick simulation isolation |
| `tests/test_policy_engine.py` | Schema validation of 28 YAML policies across all 11 domains; `pass`, `fail`, `not_applicable`, and `unknown` outcomes for every single policy |
| `tests/test_risk_engine.py` | 5-factor formula, weight sum validation, missing-data strategies (`conservative_midpoint`, `penalize_unknown`, `exclude_and_flag`), deduplication, Dominant + Residual vs. Probabilistic Union |
| `tests/test_synthetic_generator_and_pipeline.py` | Strict seed determinism, all 4 scenarios (`300`, `380`, `450`, `540`), 90-day posture history, policy toggles & scenario switching |
| `tests/test_phase3_inventory_findings_search.py` | Multi-facet filtering, sorting, pagination, CSV export, resource detail, findings explainability, global search |
| `tests/test_phase4_map_and_iam.py` | React Flow topology relationships, 540-resource performance, IAM matrix, Zero-Trust Allow / Step-Up / Deny decisions, reversible IAM simulations |
| `tests/test_phase5_simulator_and_optimizer.py` | What-If determinism/isolation/conflicts, **0/1 Knapsack optimality proven against $O(2^n)$ exhaustive enumeration** across 5 capacities, zero-budget handling, presets, saved scenarios CRUD + CSV/JSON exports |
| `tests/test_phase6_governance_privacy_reports.py` | 6-framework compliance coverage & matrix, $k$-anonymity equivalence classes ($k=3,5,10$), vetted OpenDP `0.16.0` differential privacy + budget accounting, 7d/30d/90d analytics consistency, remediation mandatory policy re-evaluation gate, audit redaction, all 8 PDF & CSV report exports |
| `tests/test_phase7_research_lab.py` | SHA-256 dataset checksums, 5-algorithm budget enforcement & determinism, paired SciPy stats + Holm-Bonferroni correction, weight/aggregation sensitivity analysis, pilot estimator, safe cancellation, all 4 research exports |
| `tests/test_phase8_security_and_hardening.py` | OWASP CSV formula injection neutralization, `OBSCURA_PUBLIC_DEMO_MODE` cap enforcement, production-mode default secret/password/debug rejection, clean `alembic upgrade head` migration, multi-category remediation fixes, secret/PEM hygiene scan |
| `frontend/src/App.test.tsx` + `frontend/src/test/*.test.tsx` | 24 Vitest component & workflow tests across 5 test files covering API client, AppContext auth/state, AppShell navigation/search, Map custom nodes, Research charts, Overview, Inventory, Findings, Infrastructure Map, IAM, Zero-Trust, Risk Simulator, Optimizer, Compliance, Privacy Lab, Analytics, Remediation, Activity Logs, Reports, Research Lab, and Settings |
| `frontend/e2e/obscura.spec.ts` | Playwright Chromium E2E across all 14 routes (0 console / 0 HTTP errors), 13 high-resolution screenshots, 6 responsive viewports (`1920px` to `375px` with 0 horizontal overflow), and keyboard focus |

---

## 3. Actual Measured Results

- **Backend Pytest:** **114 / 114 passed (100%)**
- **Backend Measured Line Coverage:** **94%** across **5,503** statements (`309` missed; exceeding the 85% target):
  - `prioritizer_engine.py`: 99% · `privacy_engine.py`: 99% · `config.py`: 98% · `report_engine.py`: 98% · `simulator_engine.py`: 98% · `research_engine.py`: 97% · `risk_engine.py`: 97% · `synthetic_generator.py`: 97% · `pipeline.py`: 97% · `csv_safety.py`: 96% · `compliance_engine.py`: 95% · `policy_engine.py`: 94%
- **Frontend Vitest:** **24 / 24 passed (100%)** across 5 test files
- **Frontend Measured Line Coverage (`@vitest/coverage-v8`):**
  - **Core frontend business logic** (`src/lib/**`, `src/context/**`, `src/components/**`): **93.22%** (`385 / 413` lines) — exceeding the 85% target with zero artificial source exclusions
  - **Overall frontend** (all 30 source files including all 14 pages): **70.47% lines** (`1,124 / 1,595`), **0 untested files**
- **Frontend Playwright E2E + Responsive:** **2 / 2 passed (100%)** across all 14 routes and 6 viewports (`1920`, `1440`, `1024`, `768`, `390`, `375`)
- **Static & Security Checks:** Ruff `0 errors`, ESLint `0 warnings`, TypeScript `0 errors`, `npm audit` **`0 vulnerabilities`**
