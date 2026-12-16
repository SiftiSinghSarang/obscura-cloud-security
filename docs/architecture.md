# OBSCURA System Architecture

**OBSCURA — Cloud Security Posture Management & Risk Simulation Platform** (*"Visibility into the unseen."*) is a defensive multi-cloud security posture, privacy engineering, and experimental research platform operating exclusively on deterministic synthetic cloud infrastructure.

---

## 1. Overall System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend SPA (React 18 + TypeScript + Vite + Tailwind)"]
        UI["14 Editorial Modules (Code-Split Lazy Routes)"]
        RQ["TanStack Query Cache"]
        Viz["Recharts · React Flow · SVG Charts"]
    end

    subgraph API["Backend API (FastAPI + Pydantic v2 + Security Middleware)"]
        MW["CORS · Security Headers · Rate Limiter · JWT/RBAC"]
        Routes["62 REST Endpoints (/api/v1/*)"]
    end

    subgraph Engines["Pure-Python Security & Research Engines"]
        Gen["Synthetic Multi-Cloud Generator"]
        Pol["28-Policy YAML Engine"]
        Risk["Explainable 5-Factor Risk Engine"]
        Sim["What-If Simulator & 0/1 Knapsack Optimizer"]
        Comp["6-Framework Compliance Engine"]
        Priv["Privacy Lab (k-Anonymity + OpenDP 0.16)"]
        Res["Research Lab (SciPy Paired Stats + Runner)"]
        Rep["ReportLab PDF & CSV-Safe Export Engine"]
    end

    subgraph Storage["Persistence Layer (SQLAlchemy 2.0 + Alembic)"]
        SQLite["SQLite 3 (Local Zero-Config)"]
        PG["PostgreSQL 16 (Docker Compose)"]
    end

    UI --> RQ --> MW --> Routes
    Routes --> Gen & Pol & Risk & Sim & Comp & Priv & Res & Rep
    Routes --> SQLite
    Routes --> PG
```

---

## 2. Frontend & Backend Communication Sequence

```mermaid
sequenceDiagram
    participant User as Analyst / Demo Visitor
    participant SPA as React SPA (:5174)
    participant API as FastAPI Backend (:8001)
    participant Engine as Policy / Risk / Simulator Engine
    participant DB as SQLite / PostgreSQL

    User->>SPA: Select Scenario / Adjust What-If Sliders
    SPA->>API: POST /api/v1/simulator/run (JSON payload)
    API->>API: Validate Pydantic schema & rate limit
    API->>DB: Read immutable synthetic resources & policies
    API->>Engine: Clone in-memory state & re-evaluate 28 policies
    Engine-->>API: Current vs. Simulated metrics + deltas
    API-->>SPA: Typed JSON response + security headers
    SPA-->>User: Animated Posture Gauge & Comparison Charts
```

---

## 3. Policy Evaluation Workflow

```mermaid
flowchart LR
    YAML["defensive_policies.yaml (28 Policies)"] --> Schema["JSON Schema Validation"]
    Schema --> AppCheck{"Resource Type & Env Applicable?"}
    AppCheck -- No --> NA["Outcome: not_applicable"]
    AppCheck -- Yes --> AttrRead["Inspect Synthetic Attribute"]
    AttrRead --> Missing{"Attribute Missing / Null?"}
    Missing -- Yes --> Unk["Outcome: unknown (Midpoint 50/100)"]
    Missing -- No --> Eval{"Matches Expected State?"}
    Eval -- Yes --> Pass["Outcome: pass"]
    Eval -- No --> Fail["Outcome: fail -> Deduplicated Finding"]
```

---

## 4. Explainable Risk Scoring Pipeline

```mermaid
flowchart LR
    F["Open Finding (Fail/Unknown)"] --> Norm["Normalize 5 Factors (0-100)"]
    Norm --> Formula["0.30*Sev + 0.25*Crit + 0.20*Sens + 0.15*Exp + 0.10*Gap"]
    Formula --> Dedup["Deduplicate by (scenario, resource, policy)"]
    Dedup --> Agg{"Aggregation Mode"}
    Agg -- Default --> DBR["Dominant + 0.15 * Residual (capped 100)"]
    Agg -- Experimental --> Prob["Probabilistic Union: 100*(1 - prod(1 - r/100))"]
    DBR & Prob --> Posture["Criticality-Weighted Posture = 100 - AvgRisk"]
```

---

## 5. What-If Simulation & Budget Optimization Workflow

```mermaid
flowchart TD
    Base["Immutable DB Baseline"] --> Clone["Deep In-Memory Clone"]
    Clone --> Controls["Apply 9 Sliders/Toggles (Deterministic Highest-Risk First)"]
    Controls --> Conflict["Detect & Deduplicate Overlapping Controls"]
    Conflict --> ReEval["Full Policy + Risk Engine Recalculation"]
    ReEval --> Compare["Side-by-Side Current vs. Projected State"]

    Base --> Bundles["Group Open Findings into Disjoint Resource Bundles"]
    Bundles --> Algos["Run Severity-First · Context-Aware · Risk/Effort · 0/1 Knapsack"]
    Algos --> Neutral["Neutral Trade-Off Analysis & Investment Curve"]
```

---

## 6. Research Experiment Execution Workflow

```mermaid
flowchart LR
    Cfg["Config (Seeds >= 30, Sizes 100-1000, Budgets)"] --> Pilot["3-Seed Pilot Estimator"]
    Pilot --> Worker["Background Thread (Pause / Resume / Cancel)"]
    Worker --> SeedGen["Deterministic Synthetic Env + SHA-256 Checksum"]
    SeedGen --> FiveAlgs["Evaluate 5 Algorithms + tracemalloc + perf_counter"]
    FiveAlgs --> ISIR["Compute Non-Circular Primary Metric (ISIR)"]
    ISIR --> Stats["SciPy Shapiro-Wilk -> Paired t / Wilcoxon + Holm-Bonferroni"]
    Stats --> Artifacts["8 PNG/SVG Charts · Raw CSV · Summary CSV · PDF Report"]
```

---

## 7. Privacy Processing Workflow

```mermaid
flowchart LR
    Synth["Fictional Canadian Customer Dataset (N=50..500)"] --> Mode{"Selected PET"}
    Mode --> Mask["Masking / HMAC Pseudonymization / Tokenization (Non-Anonymous Warning)"]
    Mode --> KA["k-Anonymity Lattice Generalization + Bounded Suppression"]
    Mode --> DP["OpenDP 0.16.0 Clamped Laplace Mechanism + Budget Tracker"]
    KA --> EvalKA["Verify min class size >= k & NCP Info Loss"]
    DP --> EvalDP["Verify epsilon via mechanism.map(sensitivity)"]
    EvalKA & EvalDP --> Utility["Separate Privacy vs. Utility Experimental Sweeps"]
```
