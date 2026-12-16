# OBSCURA REST API Reference

Interactive OpenAPI documentation is served live at `http://127.0.0.1:8001/docs` (Swagger UI) and `http://127.0.0.1:8001/redoc`. OBSCURA exposes **62 versioned endpoints** under `/api/v1`.

## Endpoint Summary by Domain

| Domain | Prefix | Key Endpoints |
|---|---|---|
| **Health** | `/api/v1/health` | `GET /health` |
| **Authentication & RBAC** | `/api/v1/auth` | `GET /me`, `POST /login`, `POST /logout` |
| **Overview Dashboard** | `/api/v1/overview` | `GET /overview`, `POST /overview/quick-simulation` |
| **Cloud Inventory** | `/api/v1/inventory` | `GET /inventory`, `GET /inventory/export.csv`, `GET /inventory/{resource_uid}` |
| **Infrastructure Map** | `/api/v1/infrastructure` | `GET /infrastructure/graph`, `GET /infrastructure/resource/{resource_uid}` |
| **Security Findings** | `/api/v1/findings` | `GET /findings` |
| **Policies & Scenarios** | `/api/v1/policies`, `/api/v1/scenarios` | `GET /policies`, `PATCH /policies/{code}`, `GET /scenarios`, `POST /scenarios/{slug}/activate`, `POST /scenarios/{slug}/reseed` |
| **IAM & Zero Trust** | `/api/v1/iam` | `GET /iam/overview`, `GET /iam/matrix`, `POST /iam/zero-trust/evaluate`, `POST /iam/simulate-improvements` |
| **What-If Simulator & Optimizer** | `/api/v1/simulator` | `POST /simulator/run`, `GET /simulator/presets`, `POST /simulator/optimize`, `GET/POST/DELETE /simulator/scenarios`, `POST /simulator/scenarios/{id}/duplicate`, `GET /simulator/scenarios/{id}/export` |
| **Compliance** | `/api/v1/compliance` | `GET /compliance/overview`, `GET /compliance/matrix`, `GET /compliance/export` |
| **Privacy Engineering & Lab** | `/api/v1/privacy` | `GET /privacy/overview`, `POST /privacy/lab/transform`, `POST /privacy/lab/utility-sweep` |
| **Security Analytics** | `/api/v1/analytics` | `GET /analytics/overview?days=7\|30\|90` |
| **Remediation Centre** | `/api/v1/remediation` | `GET /remediation/board`, `GET /remediation/findings/{id}/history`, `PATCH /remediation/findings/{id}`, `POST /remediation/findings/{id}/apply-fix`, `POST /remediation/reset` |
| **Activity & Audit Logs** | `/api/v1/audit-logs` | `GET /audit-logs`, `GET /audit-logs/export` |
| **Reports Engine** | `/api/v1/reports` | `GET /reports/catalog`, `GET /reports/preview`, `GET /reports/download?format=pdf\|csv` |
| **Research Lab** | `/api/v1/research` | `GET /research/metadata`, `POST /research/pilot`, `GET/POST /research/runs`, `GET /research/runs/{id}`, `POST /pause\|/resume\|/cancel\|/repeat`, `GET /research/compare`, `POST /research/sensitivity`, `GET /research/runs/{id}/export` |
| **Global Search & Settings** | `/api/v1/search`, `/api/v1/settings` | `GET /search`, `GET/PUT /settings/risk-model` |

## Security Controls Applied to All Routes
- Strict Pydantic v2 input validation on query strings and JSON bodies.
- Parameterized SQLAlchemy 2.0 ORM queries (no string-concatenated SQL).
- Per-IP sliding-window rate limiting (`RATE_LIMIT_REQUESTS_PER_MINUTE`).
- Secure HTTP headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`).
- OWASP CSV formula injection neutralization (`sanitize_csv_row`) on every CSV download.
