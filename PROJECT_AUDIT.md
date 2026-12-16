# OBSCURA — Final Project Audit (`PROJECT_AUDIT.md`)

**Audit Date:** 2026-12-15 (Pre-Publication Final Verification)  
**Project Owner:** Sifti Sarang  
**Repository:** Independent Git repository (`obscura-cloud-security`)  
**Version:** `0.8.0-phase8`

---

## 1. Verified Project Metrics (All Directly Measured)

| # | Metric | Measured Value |
|---|---|---|
| 1 | **Total source files** (`.py`, `.ts`, `.tsx`, `.css`, `.html`, `.yaml`, `.yml`, `.json`, excluding dependencies, lockfiles & generated experiment outputs) | **117 files** |
| 2 | **Total lines of source code** (excluding dependencies, lockfiles & generated experiment outputs) | **39,372 lines** (`19,040` Python · `16,749` TSX · `2,322` TS · `787` YAML · `241` JSON · `131` CI/Docker YML · `86` CSS · `16` HTML) |
| 3 | **Registered REST API endpoints** (`/api/v1/*`) | **62 endpoints** |
| 4 | **Schema-validated defensive security policies** | **28 policies** (11 security domains) |
| 5 | **Implemented prioritization algorithms** | **5 algorithms** (Severity-First, Context-Aware, Risk-per-Effort, Vectorized Exact 0/1 Knapsack DP, Reproducible Random Baseline) |
| 6 | **Total automated tests** | **140 tests** (`114` Pytest + `24` Vitest + `2` Playwright E2E/Responsive) |
| 7 | **Actual test pass rate** | **140 / 140 (100.0%)** |
| 8 | **Actual measured backend line coverage** | **94%** (`5,503` statements, `309` missed; core engines `94%–99%`) |
| 9 | **Actual measured frontend line coverage (`@vitest/coverage-v8`)** | **93.22%** core frontend business logic (`385 / 413` lines across `src/lib`, `src/context`, `src/components`); **70.47%** overall (`1,124 / 1,595` lines across all 30 source files, 0 untested files) |
| 10 | **Dependency security audit (`npm audit`)** | **0 vulnerabilities** (`0` critical, `0` high, `0` moderate, `0` low) |
| 11 | **Supported synthetic dataset sizes** | **100, 300, 380, 450, 500, 540, and 1,000 resources** (4 organization scenarios + configurable Research Lab scaling) |
| 12 | **Publishable repository size** | **15.68 MB** (`200` publishable files including 13 high-res screenshots and full 21,600-trial research artifacts; local `.venv`/`node_modules`/`.db` excluded via `.gitignore`) |
| 13 | **Dedicated local preview URLs** | Frontend: `http://localhost:5174` · Backend: `http://127.0.0.1:8001` (`http://127.0.0.1:8001/docs`) |

---

## 2. Feature Completeness & Pre-Publication Hardening Audit

### Fully Implemented Features
- **All 14 Frontend Modules:** Overview, Cloud Inventory, Infrastructure Map (React Flow), Security Findings, Identity & Access (+ Role-Permission Matrix & Zero-Trust Simulator), What-If Risk Simulator (+ 4-Strategy Budget Optimizer & Saved Scenarios), Compliance (+ 6-Framework Cross-Mapping Matrix), Privacy & Data Protection (+ Interactive Privacy Lab with $k$-Anonymity & Harvard OpenDP `0.16.0`), Security Analytics (7d/30d/90d), Remediation Centre (Kanban + Table + Mandatory Policy Re-Evaluation Gate), Activity Logs (Sanitized & Categorized), Reports (8 PDF & CSV reports + Preview), Research Lab (Pilot, Quick/Full Mode, 8 Downloadable Charts, Paired SciPy Stats, Sensitivity Analysis), and Settings.
- **Full 30-Seed Experimental Research Matrix (`full_research_matrix.yaml`):** Executed completely across all 4 scenarios × 4 dataset sizes (`100–1,000`) × 30 independent seeds (`1000–1029`) × 5 algorithms × 9 budget conditions (`12,000` Fixed CAD trials + `9,600` Normalized % trials = **`21,600` paired trials** in `60.23 s`). Includes seed-clustered independent paired inference (`n = 30` independent seed clusters) avoiding repeated-measurements pseudoreplication, stratified CSV summaries, and 6 editorial comparative SVG charts with 95% Student-$t$ CIs.
- **Defensive Application Security:** Argon2id password hashing, HttpOnly JWT, RBAC + Read-Only Demo Mode, **production-mode startup guard rejecting default dev JWT secrets, default demo passwords, and debug mode**, `OBSCURA_PUBLIC_DEMO_MODE` resource cap, OWASP CSV formula injection neutralization (`csv_safety.py`), recursive audit log redaction (`audit_helper.py`), security HTTP headers, rate limiting, and parameterized SQLAlchemy 2.0 queries.

### Remaining Pending Items (Intentional Prior to Public Release)
- **Open-Source License File (`LICENSE`):** Intentionally omitted until project owner selects a license (MIT or Apache-2.0 recommended).
- **Initial Git Commit & Remote Push:** Repository has 0 commits and no remote push pending project owner approval.

### Missing Features
- None of the planned 14 modules or Phase 1–8 requirements are missing.

---

## 3. Full 30-Seed Research Matrix Summary (`n = 30` Independent Seed Clusters)

All inferential comparisons collapse repeated budget/size/scenario measurements within each seed `s ∈ {1000..1029}` to one seed-level mean per strategy (`n = 30` independent paired clusters). Primary metric: non-circular **Independent Synthetic Impact Reduction (ISIR)**.

### Fixed CAD Budgets (`$1,000–$25,000 CAD`, 12,000 raw trials → `n = 30` seeds)
| Strategy | Mean ISIR | 95% CI | vs. Severity-First | Holm Adj. $p$ | Cohen's $d_z$ | Avg Rem. Critical | Mean Runtime |
|---|---:|---|---:|---:|---:|---:|---:|
| `severity_first` | `76.67` | `[75.43, 77.90]` | Baseline | — | — | `80.53` | `0.48 ms` |
| `context_aware` | `85.52` | `[83.93, 87.11]` | `+11.55%` | `< 0.0001` | `2.652` | `84.17` | `0.56 ms` |
| `risk_per_effort` | `117.81` | `[116.83, 118.79]` | `+53.66%` | `< 0.0001` | `9.360` | `89.61` | `0.58 ms` |
| `knapsack_01` | `118.09` | `[117.09, 119.09]` | `+54.03%` | `< 0.0001` | `9.530` | `89.58` | `4.94 ms` |
| `random_baseline` | `80.07` | `[79.32, 80.81]` | `+4.43%` | `0.000023` | `0.919` | `86.92` | `0.25 ms` |

### Normalized Budgets (`10%–75%` of total cost, 9,600 raw trials → `n = 30` seeds)
| Strategy | Mean ISIR | 95% CI | vs. Severity-First | Holm Adj. $p$ | Cohen's $d_z$ | Avg Rem. Critical | Mean Runtime |
|---|---:|---|---:|---:|---:|---:|---:|
| `severity_first` | `683.52` | `[676.78, 690.25]` | Baseline | — | — | `26.22` | `0.69 ms` |
| `context_aware` | `690.74` | `[683.75, 697.73]` | `+1.06%` | `< 0.0001` | `2.281` | `41.39` | `0.76 ms` |
| `risk_per_effort` | `801.05` | `[796.03, 806.07]` | `+17.20%` | `< 0.0001` | `8.801` | `65.68` | `0.90 ms` |
| `knapsack_01` | `801.60` | `[796.53, 806.66]` | `+17.28%` | `< 0.0001` | `8.813` | `65.57` | `7.01 ms` |
| `random_baseline` | `697.37` | `[692.16, 702.57]` | `+2.03%` | `< 0.0001` | `1.278` | `54.68` | `0.28 ms` |

---

## 4. Performance Benchmarks (Apple Silicon macOS, Python 3.12.16)

### Live API Latencies (`enterprise`, 540 resources, SQLite)
- `GET /api/v1/health`: `2.08 ms` · `GET /api/v1/privacy/overview`: `29.40 ms` · `GET /api/v1/iam/overview`: `35.77 ms` · `GET /api/v1/inventory`: `36.82 ms` · `GET /api/v1/infrastructure/graph`: `40.40 ms` · `GET /api/v1/remediation/board`: `56.23 ms` · `GET /api/v1/findings`: `194.67 ms` · `GET /api/v1/analytics/overview?days=90`: `202.53 ms` · `GET /api/v1/overview`: `242.86 ms` · `GET /api/v1/compliance/overview`: `626.24 ms`

### Frontend Bundle Optimization
- Initial app shell: `105.23 kB` (`30.77 kB` gzipped, down 92.2% from `1,344.57 kB`); lazy page chunks `5.87–44.18 kB`; clean vendor splits (`vendor-react` 60 kB gz, `vendor-motion` 46 kB gz, `vendor-flow` 61 kB gz, `vendor-charts` 113 kB gz); **0 Vite chunk warnings**.

---

## 5. Responsive, Accessibility & Remaining Issues

- **Responsive & Accessibility:** Verified `0px` horizontal overflow across `1920px`, `1440px`, `1024px`, `768px`, `390px`, and `375px` viewports, keyboard `Tab` focus traversal, ARIA roles, and `useReducedMotion()` support.
- **Known Functional Bugs:** `0` failing tests (`140 / 140`), `0` browser console errors, `0` HTTP 4xx/5xx errors across all 14 routes, `0` npm audit vulnerabilities.
- **Minor Non-Blocking Items:**
  - Two upstream third-party library deprecation warnings during Pytest (`starlette`/`anyio.abc.BlockingPortal` and `reportlab` `ast.NameConstant` on Python 3.12).
  - `GET /api/v1/compliance/overview` (`626 ms` on SQLite at 540 resources) is a candidate for optional server-side caching in future work.
  - Some React JSX event-handler branches in large page components (`ResearchLabPage`, `RiskSimulatorPage`) remain uncovered by jsdom unit tests (covered functionally by Playwright E2E; overall frontend line coverage `70.47%`, core business logic `93.22%`).
