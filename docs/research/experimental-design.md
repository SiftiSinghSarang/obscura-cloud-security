# Experimental Design

## Factorial Matrix

- **Organization Scenarios (4):** Small Startup (`startup`), Growing E-commerce (`ecommerce`), Regulated Financial (`financial`), Enterprise Multi-Cloud (`enterprise`).
- **Dataset Sizes (4):** `100`, `300`, `500`, and `1,000` synthetic multi-cloud resources.
- **Independent Random Seeds:** Minimum **30 independent seeds** (`1000..1029`) in Full Research Mode; `5` seeds in interactive Quick Mode.
- **Budget Conditions:**
  - **Fixed Hypothetical CAD Budgets:** `$1,000`, `$2,500`, `$5,000`, `$10,000`, `$25,000` CAD (at simulated `$145 CAD/hr`).
  - **Normalized Budgets:** `10%`, `25%`, `50%`, and `75%` of each dataset's total simulated remediation cost, controlling for dataset scale.
- **Algorithms (5):** Severity-First, Context-Aware, Risk-Reduction-per-Effort, 0/1 Knapsack, and Random Baseline.

## Pairing & Isolation Controls

1. Each `(scenario, dataset_size, seed)` environment is generated once in memory and hashed with SHA-256 (`dataset_checksum`) before evaluating algorithms.
2. No algorithm mutates shared dataset structures; every strategy evaluates on identical starting bundles and budget limits.
3. All background experiment executions run in isolated worker threads with pause/resume/cancel guards and persist immutable run configurations, checksums, and trial records to SQLite/PostgreSQL.
