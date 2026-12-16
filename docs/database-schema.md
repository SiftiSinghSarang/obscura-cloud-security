# Database Schema & Entity Relationships

OBSCURA uses **SQLAlchemy 2.0** ORM models managed via **Alembic** migrations, supporting **SQLite 3** for zero-config local development and **PostgreSQL 16** via Docker Compose.

## Entity Relationship Diagram (16 Tables)

```mermaid
erDiagram
    users ||--o{ audit_logs : "records"
    scenarios ||--o{ cloud_resources : "contains"
    scenarios ||--o{ resource_relationships : "links"
    scenarios ||--o{ iam_identities : "has"
    scenarios ||--o{ policy_evaluations : "evaluates"
    scenarios ||--o{ findings : "tracks"
    scenarios ||--o{ simulation_scenarios : "saves"
    scenarios ||--o{ posture_history : "snapshots"
    scenarios ||--o{ privacy_assets : "inventories"

    cloud_resources ||--o{ policy_evaluations : "evaluated_by"
    cloud_resources ||--o{ findings : "affected_by"
    cloud_resources ||--o{ privacy_assets : "stores"
    cloud_resources ||--o{ iam_identities : "linked_to"

    policies ||--o{ policy_evaluations : "produces"
    policies ||--o{ findings : "triggers"

    policy_evaluations ||--o| findings : "materializes"
    findings ||--o{ remediation_events : "audits"

    experiment_runs ||--o{ experiment_trials : "records"

    scenarios {
        int id PK
        string slug UK
        string name
        int seed
        int target_resource_count
        bool is_active
        bool is_seeded
    }
    cloud_resources {
        int id PK
        int scenario_id FK
        string resource_uid
        string provider
        string resource_type
        string environment
        float risk_score
    }
    policies {
        int id PK
        string policy_code UK
        string category
        string severity
        bool enabled
    }
    findings {
        int id PK
        int scenario_id FK
        int resource_id FK
        int policy_id FK
        string status
        float risk_score
        string assignee
    }
    experiment_runs {
        int id PK
        string name
        int seed_start
        int num_seeds
        string status
        json summary_json
    }
    experiment_trials {
        int id PK
        int run_id FK
        int seed
        int dataset_size
        string strategy
        float total_risk_reduction
        float runtime_ms
    }
```

## Key Integrity Constraints
- **Deduplication Guarantee:** `policy_evaluations` enforces a unique constraint on `(scenario_id, resource_id, policy_id)` so duplicate findings can never artificially inflate resource or portfolio risk scores.
- **Cascade Cleanup:** Scenario resets (`force_reseed=True`) cleanly rebuild synthetic tables deterministically from `scenario.seed`.
- **Migrations:** Verified cleanly via `alembic upgrade head` in automated tests and GitHub Actions CI.
