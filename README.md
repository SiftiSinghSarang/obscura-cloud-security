<p align="left">
  <img src="docs/obscura-logo.svg" alt="OBSCURA — Visibility into the unseen." width="260" />
</p>

# OBSCURA — Cloud Security Posture Management & Risk Simulation Platform

**Tagline:** *Visibility into the unseen.*  
**Project Owner:** Sifti Sarang

<p align="left">
  <a href="https://obscura-cloud-security.onrender.com" target="_blank" rel="noopener noreferrer">
    <img src="https://img.shields.io/badge/LIVE_DEMO-Launch_OBSCURA-501B3D?style=for-the-badge&logo=render&logoColor=FCF5EF" alt="Launch OBSCURA Live Demo" />
  </a>
</p>

**Live Public Demo:** https://obscura-cloud-security.onrender.com *(No installation or account required — read-only synthetic demo mode. Note: because the demo runs on Render's free hosting tier, the first load after 15 minutes of inactivity may require a brief ~30–50 second startup period while the container wakes up.)*

![Python 3.12](https://img.shields.io/badge/Python-3.12-501B3D?style=flat-square)
![React 18 + TypeScript](https://img.shields.io/badge/React_18-TypeScript-7B2465?style=flat-square)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-3D0C2E?style=flat-square)
![Backend Tests](https://img.shields.io/badge/Pytest-116%2F116_Passed-216944?style=flat-square)
![Backend Coverage](https://img.shields.io/badge/Backend_Coverage-94%25-216944?style=flat-square)
![Frontend Core Coverage](https://img.shields.io/badge/Frontend_Core_Coverage-93.2%25-216944?style=flat-square)
![Frontend Tests](https://img.shields.io/badge/Vitest_%2B_Playwright-26%2F26_Passed-216944?style=flat-square)
![npm Audit](https://img.shields.io/badge/npm_audit-0_Vulnerabilities-216944?style=flat-square)

> **Simulated Synthetic Environment Notice:** OBSCURA operates exclusively on deterministically generated synthetic multi-cloud environments (AWS, Azure, GCP) and fictional identities/datasets. It never connects to live cloud accounts, requests real credentials, scans external infrastructure, or performs offensive exploitation.

---

## Project Overview

**OBSCURA** is an enterprise-style defensive Cloud Security Posture Management (CSPM), privacy engineering, and experimental cybersecurity research platform. Across **14 functional modules**, it enables security engineers, cloud architects, and researchers to explore simulated multi-cloud topologies, evaluate **28 schema-validated defensive security policies**, trace explainable 5-factor risk scores, execute non-mutating What-If posture simulations, optimize remediation under constrained budgets, experiment with $k$-anonymity and Harvard OpenDP differential privacy, and conduct reproducible multi-seed prioritization experiments.

### Problem Statement
Multi-cloud organizations regularly manage hundreds to thousands of concurrent misconfiguration findings under finite engineering capacity and remediation budgets. Traditional severity-only triage (`Critical > High > Medium > Low`) ignores asset business criticality, data sensitivity, blast radius, and remediation effort. OBSCURA provides a transparent, reproducible testbed to model, simulate, and empirically benchmark context-aware and budget-optimized defensive prioritization strategies.

### Research Question
> *How effectively does context-aware cloud security risk prioritization perform compared with traditional severity-based prioritization under constrained remediation budgets?*

---

## Key Technical Features (All 14 Modules Functional)

- **Security Overview Dashboard:** Dynamic posture score gauge, 90-day trend curve, severity distribution, AWS/Azure/GCP breakdown, clickable drill-downs, and 4 switchable synthetic organization scenarios (`Small Startup 300`, `E-commerce 380`, `Financial 450`, `Enterprise 540`).
- **Cloud Inventory & Security Findings:** Multi-facet filtering, sorting, pagination, CSV export with OWASP formula-injection neutralization, Expected vs. Actual configuration diffs, and **"Why this score?"** plain-language risk factor explanations.
- **Interactive Infrastructure Map:** React Flow multi-cloud topology with collapsible resource clusters, relationship highlighting, Resource Explorer side panel, full-screen visualization, and PNG export.
- **Identity & Access Governance + Zero-Trust Simulator:** Fictional IAM directory, 6×6 Role-Permission Matrix, 7-rule educational Zero-Trust access simulator (`Allow` / `Require Additional Verification` / `Deny`), and reversible IAM improvement simulations.
- **What-If Risk Simulator & Budget Optimizer:** Non-mutating 9-control simulator with animated posture gauges, presets, Saved Scenarios CRUD, CSV/JSON export, and neutral comparison of **Severity-First**, **Context-Aware**, **Risk-Reduction-per-Effort**, and exact **0/1 Knapsack Optimization** (verified against $O(2^n)$ exhaustive enumeration).
- **Compliance Assessment & Cross-Framework Matrix:** Educational control coverage mapped across **NIST CSF 2.0**, **CIS Controls v8**, **ISO/IEC 27001:2022**, **SOC 2**, **GDPR**, and **Canadian PIPEDA** (explicitly distinguished from formal certification).
- **Privacy & Data Protection + Interactive Privacy Lab:** Synthetic PII residency inventory plus interactive **Masking**, **HMAC-SHA256 Pseudonymization**, **Tokenization**, **Generalization**, **k-Anonymity**, and vetted **OpenDP `0.16.0` Differential Privacy** with cumulative $\varepsilon$ budget tracking and separate Privacy vs. Utility sweeps.
- **Security Analytics, Remediation Centre, Activity Logs & Reports:** 7d/30d/90d historical analytics, 5-status Kanban/table remediation enforcing mandatory live policy re-evaluation before closure, sanitized audit logs, and **8 print-friendly ReportLab PDF & CSV reports** with live preview.
- **Research Lab:** Quick & Full Research Modes (30+ independent seeds), 3-seed pilot runtime estimator, Pause/Resume/Cancel controls, non-circular Independent Synthetic Impact Reduction (ISIR) primary metric, **SciPy** paired statistical tests with Holm-Bonferroni correction, 8 downloadable PNG/SVG charts, and 5-weight Sensitivity Analysis.
- **Defensive Application Security:** Argon2id password hashing, HttpOnly JWT sessions, RBAC with read-only demo mode, `OBSCURA_PUBLIC_DEMO_MODE` resource cap, production startup validation rejecting default secrets/passwords, OWASP CSV formula neutralization, recursive audit log redaction, security HTTP headers, rate limiting, and parameterized SQLAlchemy 2.0 queries.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, TypeScript 5, Vite 6 (code-split lazy routes), React Router 7, Tailwind CSS, Lucide React, Recharts, React Flow (`@xyflow/react`), Framer Motion, TanStack Query |
| **Backend** | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, Argon2id (`argon2-cffi`), PyJWT, ReportLab 4.2.5, NumPy 2.2.1, SciPy 1.18.1, OpenDP 0.16.0 |
| **Database** | SQLite 3 (zero-config local development) · PostgreSQL 16 (Docker Compose & production) |
| **QA & DevOps** | Pytest + Coverage, Vitest 4 + `@vitest/coverage-v8` + Testing Library, Playwright E2E, Ruff, ESLint, Docker & Docker Compose, GitHub Actions CI |

---

## System Architecture

```mermaid
flowchart LR
    SPA["React 18 + TS SPA (:5174)"] -->|REST / JSON| API["FastAPI + Security Middleware (:8001)"]
    API --> Engines["Synthetic Gen · 28-Policy YAML · Risk · Simulator · Exact Knapsack DP · Compliance · OpenDP Privacy · SciPy Research · ReportLab PDF"]
    API --> DB[("SQLite 3 / PostgreSQL 16")]
```

```mermaid
flowchart TD
    S["Deterministic Seed + Scenario Profile"] --> G["Synthetic Multi-Cloud Generator"]
    G --> P["28-Policy YAML Engine (Pass/Fail/Unknown/N/A)"]
    P --> R["5-Factor Explainable Risk Engine"]
    R --> SIM["Non-Mutating What-If Simulator"]
    R --> OPT["4 Prioritization Algorithms + Random Baseline"]
    OPT --> LAB["30-Seed Research Runner + Seed-Clustered SciPy Stats"]
```

Additional Mermaid diagrams (API sequence, 16-table ER schema, policy, risk, simulation, research, and privacy workflows) are documented in [docs/architecture.md](docs/architecture.md) and [docs/database-schema.md](docs/database-schema.md).

---

## Interface Screenshots

| Security Overview | Interactive Infrastructure Map |
|---|---|
| ![Security Overview](docs/screenshots/01-overview-dashboard.png) | ![Infrastructure Map](docs/screenshots/03-infrastructure-map.png) |

| What-If Risk Simulator | Budget Optimizer (4 Strategies) |
|---|---|
| ![Risk Simulator](docs/screenshots/07-risk-simulation-comparison.png) | ![Budget Optimization](docs/screenshots/08-budget-optimization.png) |

| Interactive Privacy Lab (OpenDP & k-Anonymity) | Research Lab — Experimental Charts |
|---|---|
| ![Privacy Lab](docs/screenshots/10-privacy-lab.png) | ![Research Lab Charts](docs/screenshots/12-experimental-comparison-charts.png) |

All 13 captured screenshots (including Cloud Inventory, Security Findings, IAM Dashboard, Zero-Trust Simulator, Compliance Dashboard, Research Runner, and PDF Report Preview) are stored in [docs/screenshots/](docs/screenshots/).

---

## Installation & Quick Start

### Option A — Docker Compose (PostgreSQL 16)
```bash
git clone <repository-url> obscura-cloud-security
cd obscura-cloud-security
cp .env.example .env
docker compose up --build -d
```
- **Web Application:** `http://localhost:5174`
- **Backend OpenAPI Docs:** `http://localhost:8001/docs`

### Option B — Local Development (Without Docker — SQLite)
Requires **Python 3.12+** and **Node.js 20/22+**:
```bash
# Terminal 1 — Backend API (:8001)
cd backend
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8001

# Terminal 2 — Frontend SPA (:5174)
cd frontend
npm ci
npm run dev
```

For single-service free deployment on **Render** (using [`Dockerfile`](Dockerfile) and [`render.yaml`](render.yaml) with `OBSCURA_ENV=production` and read-only `OBSCURA_PUBLIC_DEMO_MODE=true`), see [docs/deployment.md](docs/deployment.md).

---

## Mathematical Risk Model & Prioritization Algorithms

OBSCURA uses an explicitly experimental, explainable 5-factor model normalized to `0–100`:

$$\text{Risk}(f) = 0.30\,\text{Severity} + 0.25\,\text{Criticality} + 0.20\,\text{Sensitivity} + 0.15\,\text{Exposure} + 0.10\,\text{ControlGap}$$

Deduplicated findings per resource aggregate via **Dominant Finding + Bounded Residual** ($\min(100,\, r_{(1)} + 0.15 \sum_{j \ge 2} r_{(j)})$), with **Probabilistic Union** and alternative missing-data strategies (`conservative_midpoint` 50/100 default, `penalize_unknown`, `exclude_and_flag`) available for sensitivity analysis. Full mathematical definitions and pseudocode are in [docs/risk-model.md](docs/risk-model.md) and [docs/algorithms.md](docs/algorithms.md).

---

## Experimental Methodology & Verified Full 30-Seed Results

### Experimental Design & Trial Count Breakdown
The full matrix defined in [`experiments/config/full_research_matrix.yaml`](experiments/config/full_research_matrix.yaml) was executed across:
- **4 Synthetic Organization Scenarios:** `startup`, `ecommerce`, `financial`, `enterprise`
- **4 Dataset Sizes:** `100`, `300`, `500`, `1,000` resources
- **30 Independent Random Seeds:** `1000..1029` (**480 unique prepared synthetic environments** with SHA-256 dataset checksums)
- **5 Algorithms:** Severity-First (A), Context-Aware (B), Risk-per-Effort (C), Exact 0/1 Knapsack DP (D), and Reproducible Random Baseline (E)
- **9 Budget Conditions per Environment:**
  - **5 Fixed CAD Budgets** (`$1,000`, `$2,500`, `$5,000`, `$10,000`, `$25,000`): $4 \times 4 \times 30 \times 5 \times 5 = \mathbf{12,000}$ **paired trials**
  - **4 Normalized Budgets** (`10%`, `25%`, `50%`, `75%` of total remediation cost): $4 \times 4 \times 30 \times 4 \times 5 = \mathbf{9,600}$ **paired trials**
- **Total Executed Trials:** **21,600 paired algorithm evaluations** (completed in `60.23 s` on Apple Silicon macOS, Python `3.12.16`, NumPy `2.2.1`, SciPy `1.18.1`).

### Primary Non-Circular Metric & Statistical Independence Handling
To avoid circular evaluation, primary comparisons use **Independent Synthetic Impact Reduction (ISIR)** — an orthogonal synthetic blast-radius and PII-volume model that does not reuse the 5-factor ranking formula.

Because multiple budgets evaluated on the same `(scenario, size, seed)` dataset are **repeated measurements** — and identical integer seeds initialize correlated RNG streams across scenarios/sizes — pooling all raw rows into a naive hypothesis test would cause **pseudoreplication**. Accordingly, all inferential tests below collapse repeated measurements within each independent seed `s ∈ {1000..1029}` into a single seed-level mean per strategy (**`n = 30` strictly independent paired seed clusters**), evaluated via Shapiro-Wilk normality checks, paired $t$-test / Wilcoxon signed-rank tests, Student-$t$ 95% confidence intervals, Cohen's $d_z$, rank-biserial $r$, and Holm-Bonferroni step-down adjustment. Full stratified analyses (`n = 30` per budget, per scenario, and per dataset size) are saved in [`experiments/results/full_30seed/stratified_summary.csv`](experiments/results/full_30seed/stratified_summary.csv).

### Regime 1 — Fixed CAD Budgets (`$1,000–$25,000`, 12,000 trials → `n = 30` independent seed clusters)

| Algorithm | Mean ISIR | 95% Student-$t$ CI | Diff vs. Severity-First | Holm Adj. $p$ | Effect ($d_z$ / $r$) | Avg Weighted Risk Drop | Avg Rem. Critical | Mean Runtime |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| **Severity-First (A)** | `76.67` | `[75.43, 77.90]` | Baseline | — | — | `674.12` | `80.53` | `0.48 ms` |
| **Context-Aware (B)** | `85.52` | `[83.93, 87.11]` | `+8.85 (+11.55%)` | `< 0.0001` | `2.652 / 1.000` | `713.47` | `84.17` | `0.56 ms` |
| **Risk-per-Effort (C)** | `117.81` | `[116.83, 118.79]` | `+41.14 (+53.66%)` | `< 0.0001` | `9.360 / 1.000` | `1,871.21` | `89.61` | `0.58 ms` |
| **0/1 Knapsack DP (D)** | `118.09` | `[117.09, 119.09]` | `+41.42 (+54.03%)` | `< 0.0001` | `9.530 / 1.000` | `1,878.97` | `89.58` | `4.94 ms` |
| **Random Baseline (E)** | `80.07` | `[79.32, 80.81]` | `+3.40 (+4.43%)` | `0.000023` | `0.919 / 0.824` | `1,000.26` | `86.92` | `0.25 ms` |

### Regime 2 — Normalized Budgets (`10%–75%` of total cost, 9,600 trials → `n = 30` independent seed clusters)

| Algorithm | Mean ISIR | 95% Student-$t$ CI | Diff vs. Severity-First | Holm Adj. $p$ | Effect ($d_z$ / $r$) | Avg Weighted Risk Drop | Avg Rem. Critical | Mean Runtime |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| **Severity-First (A)** | `683.52` | `[676.78, 690.25]` | Baseline | — | — | `7,125.85` | `26.22` | `0.69 ms` |
| **Context-Aware (B)** | `690.74` | `[683.75, 697.73]` | `+7.22 (+1.06%)` | `< 0.0001` | `2.281 / 1.000` | `7,363.96` | `41.39` | `0.76 ms` |
| **Risk-per-Effort (C)** | `801.05` | `[796.03, 806.07]` | `+117.53 (+17.20%)` | `< 0.0001` | `8.801 / 1.000` | `11,287.64` | `65.68` | `0.90 ms` |
| **0/1 Knapsack DP (D)** | `801.60` | `[796.53, 806.66]` | `+118.08 (+17.28%)` | `< 0.0001` | `8.813 / 1.000` | `11,297.34` | `65.57` | `7.01 ms` |
| **Random Baseline (E)** | `697.37` | `[692.16, 702.57]` | `+13.85 (+2.03%)` | `< 0.0001` | `1.278 / 0.910` | `8,527.60` | `54.68` | `0.28 ms` |

| ISIR vs. Fixed CAD Budget (95% CIs) | ISIR vs. Normalized Budget % (95% CIs) |
|---|---|
| ![Fixed CAD Budget Curve](experiments/results/full_30seed/charts/isir_by_budget_fixed_cad.svg) | ![Normalized Budget Curve](experiments/results/full_30seed/charts/isir_by_budget_normalized_pct.svg) |

### Key Empirical Trade-Offs & Statistical Limitations
- **Efficiency vs. Critical-Count Trade-Off:** Effort-aware strategies (`risk_per_effort` and exact `knapsack_01`) achieved the largest ISIR gains (`+53.66%` / `+54.03%` under tight fixed CAD budgets; `+17.20%` / `+17.28%` under normalized budgets), whereas `severity_first` consistently left the fewest remaining Critical findings (`26.22` normalized; `0.00` remaining Criticals at `75%` budget vs. `32.33` for `knapsack_01`).
- **Context-Aware Nuances Across Strata:** In the `financial` scenario (higher baseline maturity) and at `25%` normalized budget, `context_aware` alone did not consistently outperform `severity_first` (`+1.13%`, $p=0.327$ in fixed `financial`; `-2.61%` at `25%` normalized). Even `random_baseline` modestly exceeded `severity_first` on ISIR because `severity_first` concentrates budget on higher-cost multi-finding bundles.
- **Validity Boundaries:** All measurements derive from synthetic cloud models and simulated effort estimates. Results demonstrate properties of prioritization formulations under OBSCURA's documented assumptions rather than empirical production breach probabilities. Final academic interpretation and conclusions belong to the project author.

### Reproduce Full Experiments from Clean Install
```bash
backend/.venv/bin/python experiments/scripts/run_experiments.py \
  --config experiments/config/full_research_matrix.yaml

backend/.venv/bin/python experiments/scripts/analyze_results.py \
  --input experiments/results/full_30seed/raw_trials.csv \
  --budget-mode fixed_cad

backend/.venv/bin/python experiments/scripts/generate_charts.py \
  --summary experiments/results/full_30seed/summary.json \
  --output-dir experiments/results/full_30seed/charts
```

---

## Testing & Measured Coverage

| Suite | Result | Coverage / Verification Details |
|---|---|---|
| **Backend Pytest** | **116 / 116 passed** | **94% line coverage** (`5,503+` stmts; core engines `94%–99%`), including $O(2^n)$ Knapsack optimality, production secret guard, public demo DB immutability, & SPA routing |
| **Frontend Vitest** | **24 / 24 passed** | **93.22% core business logic line coverage** (`src/lib`, `src/context`, `src/components`); **70.47% overall line coverage** across all 30 source files (0 files untested) |
| **Playwright E2E** | **2 / 2 passed** | All 14 routes (0 console / 0 HTTP errors) + 6 responsive viewports (`1920px–375px`, 0px horizontal overflow) + keyboard focus |
| **Linters, Types & Audit** | **0 errors / 0 warnings** | Ruff, ESLint (`--max-warnings=0`), `tsc --noEmit`, `npm audit` (`0` vulnerabilities) |

See [TESTING.md](TESTING.md) and [PROJECT_AUDIT.md](PROJECT_AUDIT.md) for commands, per-module breakdowns, and benchmarks.

---

## Documentation Index

- [Architecture & Mermaid Diagrams](docs/architecture.md) · [Database Schema](docs/database-schema.md) · [API Reference](docs/api-reference.md)
- [Risk Model](docs/risk-model.md) · [Policy Engine](docs/policy-engine.md) · [Prioritization Algorithms](docs/algorithms.md)
- [Privacy Engineering](docs/privacy-engineering.md) · [Research Methodology](docs/research-methodology.md) · [Research Dossier](docs/research/)
- [Threat Model](docs/threat-model.md) · [Deployment Guide](docs/deployment.md) · [User Guide & 5-Min Demo](docs/user-guide.md) · [Limitations](docs/limitations.md)

---

## Known Limitations & Future Improvements

- **Scope Boundaries:** Synthetic multi-cloud assets, simulated remediation hours/CAD rates, and educational control mappings (never formal compliance certification). Full boundaries are documented in [docs/limitations.md](docs/limitations.md).
- **Future Improvements:**
  - Multi-objective Pareto optimization jointly balancing ISIR efficiency against hard Critical-severity SLA deadlines.
  - Shared-remediation cost modeling (e.g., single Infrastructure-as-Code module updates remediating multiple resources with sub-additive effort).
  - Server-side caching for `/api/v1/compliance/overview` and optional Recharts v3 migration.
  - Validation against anonymized real-world cloud posture telemetry schemas under controlled read-only governance.

---

## References

1. NIST. (2024). *The NIST Cybersecurity Framework (CSF) 2.0* (CSWP 29). https://www.nist.gov/cyberframework
2. CIS. (2021). *CIS Critical Security Controls v8*. https://www.cisecurity.org/controls/v8
3. ISO/IEC 27001:2022 — *Information Security Management Systems*. https://www.iso.org/standard/27001
4. General Data Protection Regulation (EU 2016/679). https://gdpr-info.eu/
5. Office of the Privacy Commissioner of Canada — *PIPEDA Fair Information Principles*. https://www.priv.gc.ca/
6. Martello, S., & Toth, P. (1990). *Knapsack Problems: Algorithms and Computer Implementations*. Wiley.
7. Kellerer, H., Pferschy, U., & Pisinger, D. (2004). *Knapsack Problems*. Springer.
8. Dwork, C., & Roth, A. (2014). *The Algorithmic Foundations of Differential Privacy*. Now Publishers.
9. OpenDP Project (Harvard Privacy Tools Project). https://opendp.org/
10. Shapiro, S. S., & Wilk, M. B. (1965); Wilcoxon, F. (1945); Holm, S. (1979); Cohen, J. (1988).

---

## Development Tools & Contributions

- **Project Owner & Lead Developer:** Sifti Sarang — project conception, security domain architecture, visual design direction, methodological design decisions (missing-data strategy, risk aggregation model, research question, statistical validity review), manual verification, and final academic interpretation.
- **Core Engineering Stack & Open-Source Libraries:** FastAPI, SQLAlchemy 2.0, Pydantic v2, React 18, TypeScript, Vite, Tailwind CSS, React Flow, Recharts, ReportLab, NumPy, SciPy, Harvard OpenDP, Pytest, Vitest, and Playwright.
- **AI Coding Assistance Disclosure:** AI-assisted software engineering tools (Google Antigravity) were used iteratively across Phases 1–8 to scaffold full-stack components, write automated test suites, refine documentation, and run reproducible verification benchmarks under the project owner's explicit architectural direction, phase-by-phase review, and approval. All experimental outputs, test coverage figures, and benchmark measurements were produced by executing the actual codebase rather than generated text.
- **License:** Open-source license selection is pending project owner confirmation prior to public release.
