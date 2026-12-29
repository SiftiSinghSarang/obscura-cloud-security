# Changelog

All notable milestone deliveries for **OBSCURA v2.0 — Cloud Security, Risk Management & Disaster Recovery Simulation Platform**.

## [2.0.0] — Cloud Resilience, Disaster Recovery & Business Continuity Suite
### Phase 3 — Business Continuity, Financial Impact Analysis & Final Release Preparation
- Implemented **Business Impact Analysis (BIA)** classifying 8 fictional services across Tiers 1–4 (`Mission Critical` through `Non-Critical`) with an interactive criticality heatmap and transitive outage blast-radius cascade analyzer.
- Implemented **CAD Financial Loss Calculator** with explicit revenue-generating staff overlap deduplication to prevent double-counting, plus outage duration (`1h–48h`) and 6-strategy financial impact comparisons.
- Implemented **Quantitative Risk Calculator** (`SLE = AV × EF`, `ALE = SLE × ARO`, Net Annual Benefit, `ROSI`) with zero-cost control safe handling, missing-data disclosures, and `0.5×–2.0×` ARO sensitivity analysis.
- Implemented **Business Continuity Plan (BCP) Builder** with fictional response teams, 4-level escalation procedures, communication plans, alternative working fallbacks, interactive validation checklists, exercise cadence, and 1-click PDF export.
- Implemented **DR Strategy Optimizer** evaluating all 6 DR architectures against CAD monthly budget, max RTO, max RPO, criticality, and availability constraints, with explicit infeasibility diagnosis and relaxation guidance.
- Implemented **Executive Resilience Dashboard** (`/resilience/executive`) presenting Security Posture, Resilience Readiness, Business Continuity Readiness, and Financial ALE Exposure as mathematically distinct indices.
- Added **7 new downloadable ReportLab PDF & CSV reports** (total **15 reports**): Business Impact Analysis, Business Continuity Plan, Disaster Recovery Plan, Financial Risk Assessment, Backup and Restoration Readiness, Recovery Strategy Comparison, and Executive Cloud Resilience Summary.
- Verified **138/138 Pytest (`95%` coverage)**, **31/31 Vitest (`70.18%` overall / `98.07%` API client)**, **2/2 Playwright E2E across all 21 routes**, and single-service Render Docker production build (`58.9s`).

### Phase 2 — Interactive Disaster Recovery & Failover Simulation
- Built **Disaster Recovery Simulator** (`/resilience/dr-simulator`) supporting **9 predefined fictional disaster scenarios**, **6 recovery strategies**, Automatic vs. Manual failover, and animated 9-node topology transitions across 5 color-coded operational states (`Healthy`, `Degraded`, `Offline`, `Recovering`, `Restored`).
- Added interactive **7-stage chronological failover & controlled failback timeline** with Play/Pause/Step/Restart/Reset controls, service-by-service RTO/RPO verification, backup chain & immutability penalties, 6-strategy comparative dashboard, and **4 strictly virtual DR exercises** (Tabletop, Walkthrough, Parallel, Virtual Full Interruption).

### Phase 1 — Resource Management, Resilience Overview, Backup Governance & Recovery Planning
- Added 5 additive database tables via reversible Alembic migration `a4c9f218d102` preserving all v1.0 datasets and research results.
- Implemented **Resource Management** (`/resilience/resources`), **Resilience Overview** (`/resilience/overview`) with configurable 6-factor Resilience Readiness Score and Interactive Availability/$\beta$-Factor Calculator, **Backup Management** (`/resilience/backups`) with 3-2-1 assessment, separate Immutability/Restoration controls, and accurate backup chain dependency modeling, **Recovery Planning** (`/resilience/recovery-planning`) enforcing `RTO <= MTPD` and conservative `Unknown` evidence handling, and the **Infrastructure Map Resilience & SPOF Overlay**.

## [0.8.0] — Phase 8: Final QA, Hardening, Optimization & Deployment Readiness
- Added OWASP CSV formula injection sanitization (`backend/app/core/csv_safety.py`) across all 6 CSV export endpoints.
- Implemented route-level `React.lazy` code-splitting and Vite manual vendor chunking, reducing the initial app shell chunk from `1,344.57 kB` (`366.76 kB` gzip) to `105.25 kB` (`30.79 kB` gzip) with zero bundle size warnings.
- Removed unused placeholder component (`ModuleReadinessPage.tsx`).
- Added `OBSCURA_PUBLIC_DEMO_MODE` resource protection guard for hosted public demos.
- Fixed tablet-landscape (`1024px`) and small mobile (`375px`) horizontal overflow; verified all 6 breakpoints (`1920px` to `375px`) via Playwright E2E tests.
- Captured 13 high-resolution 2× Retina screenshots in `docs/screenshots/`.
- Completed full architecture Mermaid diagrams, `TESTING.md`, `PROJECT_AUDIT.md`, `docs/deployment.md`, `docs/user-guide.md`, and verified Docker Compose + GitHub Actions CI.

## [0.7.0] — Phase 7: Research Lab & Reproducible Experimental Evaluation
- Implemented Research Lab (`/research-lab`) with 5 algorithms (Severity-First, Context-Aware, Risk-per-Effort, 0/1 Knapsack DP, Reproducible Random Baseline) and a non-circular Independent Synthetic Impact Reduction (ISIR) primary metric.
- Added 3-seed Pilot estimator, Quick & Full Research Modes (30+ seeds), background Pause/Resume/Cancel controls, SciPy paired statistical tests (Shapiro-Wilk, Paired $t$-test / Wilcoxon, Cohen's $d_z$, rank-biserial $r$, Holm-Bonferroni), 8 downloadable PNG/SVG charts, Sensitivity Analysis, CLI `/experiments/` suite, and 10 academic research documents.

## [0.6.0] — Phase 6: Compliance, Privacy Engineering Lab, Analytics, Remediation & Reports
- Implemented 6-framework Compliance Dashboard & Cross-Framework Matrix (NIST CSF 2.0, CIS v8, ISO 27001:2022, SOC 2, GDPR, Canadian PIPEDA).
- Implemented Privacy Engineering dashboard & Interactive Data Privacy Lab (Masking, HMAC Pseudonymization, Tokenization, Generalization, $k$-Anonymity, Harvard OpenDP `0.16.0` Differential Privacy with cumulative $\varepsilon$ budget tracking, and Privacy vs. Utility sweeps).
- Implemented 7d/30d/90d Security Analytics, 5-status Kanban/Table Remediation Centre with mandatory policy re-evaluation gate, sanitized Activity & Audit Logs, and 8 print-friendly ReportLab PDF & CSV reports with live in-app preview.

## [0.5.0] — Phase 5: What-If Risk Simulator & Security Budget Optimizer
- Built non-mutating 9-control What-If Risk Simulator with animated posture gauges, 3 presets, Saved Scenarios CRUD, and CSV/JSON exports.
- Implemented Security Budget Optimizer comparing 4 strategies including exact 0/1 Knapsack DP verified against $O(2^n)$ exhaustive enumeration.

## [0.4.0] — Phase 4: Interactive Infrastructure Map & IAM Governance
- Built React Flow multi-cloud topology map with collapsible clusters, filters, Resource Explorer, and PNG export.
- Built IAM Governance Dashboard, 6×6 Role-Permission Matrix, 7-rule Zero-Trust Policy Simulator, and reversible IAM improvement simulations.

## [0.3.0] — Phase 3: Cloud Inventory, Security Findings & Explainable Risk UI
- Implemented full Cloud Inventory, Security Findings with Expected vs. Actual diffs and "Why this score?" explainability, Global Search (`⌘K`), and Organization Scenario Switcher.

## [0.2.0] — Phase 2: Synthetic Multi-Cloud Generator, 28-Policy Engine & Risk Scoring
- Built deterministic multi-cloud generator across 4 scenarios (300–540 assets), 28 schema-validated YAML policies, and configurable 5-factor explainable risk scoring engine.

## [0.1.0] — Phase 1: Foundation, Database Schema & Editorial Design System
- Initialized independent repository, 16-table SQLAlchemy 2.0 + Alembic schema, FastAPI security middleware (Argon2id, JWT, RBAC, rate limiting), and warm ivory, burgundy, deep plum, and lavender editorial UI.
