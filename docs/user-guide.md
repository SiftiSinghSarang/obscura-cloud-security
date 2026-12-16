# OBSCURA User Guide & 5-Minute Live Demonstration Script

Welcome to **OBSCURA — Cloud Security Posture Management & Risk Simulation Platform** (*"Visibility into the unseen."*).

## 5-Minute Portfolio & Academic Demo Walkthrough

Follow this exact sequence at `http://localhost:5174` to showcase every flagship capability smoothly in 5 minutes:

### Minute 1 — Executive Posture & Scenario Switching (`/`)
1. Open `http://localhost:5174`. Highlight the editorial security posture gauge (`61.1/100` on Enterprise 540 assets), 90-day apricot trend curve, open findings severity bar, and provider comparison cards (AWS, Azure, GCP).
2. Switch the top-right **Organization Scenario** dropdown from `Enterprise Multi-Cloud (540)` to `Small Startup (300)` and back — pointing out that every KPI, chart, and table recalculates dynamically from the database.
3. Click any critical finding or chart segment to drill directly into filtered **Security Findings** (`/findings`), expand a row, and click **"Why this score?"** to show the plain-language 5-factor breakdown.

### Minute 2 — Infrastructure Topology & IAM Zero Trust (`/infrastructure-map`, `/identity-access`)
1. Open **More -> Infrastructure Map** (`/infrastructure-map`): zoom/pan the React Flow multi-cloud topology, expand a cloud cluster, and click a resource node to open the Resource Explorer side panel.
2. Open **More -> Identity & Access** (`/identity-access`): preview the **Role-Permission Matrix**, then click **Zero-Trust Policy Simulator** and evaluate an unmanaged-device production request to demonstrate an explainable **Deny** decision.

### Minute 3 — What-If Risk Simulator & 0/1 Knapsack Budget Optimizer (`/risk-simulator`)
1. Click **Simulator** in the top navigation. Click the **Balanced Security** preset and watch the deep plum Projected Posture gauge animate (`61.1 -> 78.4`, `-49` critical findings) using full policy & risk re-evaluation without mutating the database.
2. Switch to **Budget Optimizer & Strategy Comparison** (`$15,000 CAD / 120h`): compare **Severity-First**, **Context-Aware**, **Risk-per-Effort**, and **0/1 Knapsack Optimization**, inspect the Risk Reduction vs. Investment curve, and highlight the neutral **"Why This Recommendation?"** trade-off analysis.

### Minute 4 — Compliance, Privacy Lab (OpenDP) & Remediation (`/compliance`, `/privacy`, `/remediation`)
1. Open **More -> Compliance** (`/compliance`): click **Cross-Framework Matrix** to show how fixing encryption or logging lifts NIST CSF 2.0, CIS v8, ISO 27001, SOC 2, GDPR, and Canadian PIPEDA simultaneously.
2. Open **More -> Privacy & Data Protection -> Interactive Privacy Lab** (`/privacy`): demonstrate **k-Anonymity** equivalence classes, then click **Differential Privacy** (Harvard OpenDP `0.16.0`) twice to show noisy vs. exact aggregates and the live **Cumulative Privacy Budget ($\varepsilon$)** meter incrementing.
3. Open **More -> Remediation Centre** (`/remediation`): open a critical Kanban card, click **Apply Fix & Verify Policy PASS**, watch the live posture rise (`61.1 -> 61.4`), then click **Restore Baseline**.

### Minute 5 — Research Lab & PDF Reporting (`/research-lab`, `/reports`)
1. Click **Research Lab** (`/research-lab`): run a 3-seed **Pilot Estimate**, inspect the **8 Comparative Charts** (box plots, 95% CI forest plot, budget heatmap — downloadable as PNG/SVG), review **Statistical Analysis** (Shapiro-Wilk, Wilcoxon, Holm-Bonferroni), and test **Sensitivity Analysis**.
2. Open **More -> Reports** (`/reports`): preview any of the **8 report types** and click **Download PDF Report** to open a print-friendly OBSCURA executive PDF with cover page, vector chart, and page numbers.
