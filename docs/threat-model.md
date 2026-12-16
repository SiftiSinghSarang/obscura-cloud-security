# Threat Model & Defensive Application Security

OBSCURA is engineered defensively even though it operates exclusively on synthetic data.

## Scope & Trust Boundaries
- **No Live Cloud Credentials:** OBSCURA never requests, stores, or transmits AWS/Azure/GCP API keys, OAuth cloud tokens, or customer PII.
- **No Active Network Scanning or Exploitation:** All policy checks evaluate local synthetic JSON/ORM attributes in memory or local database storage.

## Application-Layer Threats & Mitigations

| Threat (STRIDE) | Control Implemented in OBSCURA | Source |
|---|---|---|
| **Spoofing / Credential Theft** | Argon2id password hashing (`argon2-cffi`), JWT HS256 in `HttpOnly; SameSite=Lax` cookies, configurable `JWT_SECRET_KEY` via `.env` | `backend/app/core/security.py` |
| **Tampering / Injection (SQLi, CSV Injection)** | Parameterized SQLAlchemy 2.0 ORM queries; OWASP CSV formula injection neutralization (`sanitize_csv_row`) across all 6 CSV exporters | `backend/app/core/csv_safety.py` |
| **Information Disclosure** | Safe global exception handler (no stack traces leaked); recursive `sanitize_audit_details` redacting secret/token/password/email keys before audit log persistence; strict security headers (`X-Content-Type-Options`, `X-Frame-Options: DENY`, `CSP`, `Referrer-Policy`) | `backend/app/core/middleware.py`, `backend/app/core/audit_helper.py` |
| **Denial of Service (DoS)** | Per-IP sliding-window rate limiter (`RateLimitMiddleware`); 0/1 Knapsack DP capacity cap; `OBSCURA_PUBLIC_DEMO_MODE=true` cap limiting public research jobs to $\le 10$ seeds and $\le 300$ resources | `backend/app/core/middleware.py`, `backend/app/api/v1/research.py` |
| **Elevation of Privilege** | Role-Based Access Control (`viewer`, `analyst`, `admin`) with explicit Read-Only Demo Mode (`DEMO_READ_ONLY_ENABLED=true`) protecting administrative settings & policy writes | `backend/app/core/security.py` |
| **False Remediation Closure** | Remediation Centre enforces mandatory live `evaluate_policy()` re-evaluation before allowing a finding to transition to `resolved` | `backend/app/api/v1/remediation.py` |
