# Security Policy — OBSCURA

## Scope & Defensive Posture

**OBSCURA** (*Cloud Security Posture Management & Risk Simulation Platform*) is a purely defensive, educational, and research-oriented software platform operating exclusively on **synthetic multi-cloud environments and fictional datasets**.

OBSCURA explicitly does **not**:
- Connect to live AWS, Azure, or GCP cloud accounts
- Request or store live cloud provider credentials
- Scan, probe, or exploit external networks or infrastructure
- Reproduce proprietary compliance standards or issue compliance certifications

## Application Security Controls

OBSCURA implements defensive secure-by-default engineering controls:
- **Authentication:** Argon2id password hashing (`argon2-cffi`) and signed JWT session tokens stored in `HttpOnly`, `SameSite=Lax` cookies (with Bearer token support for API clients).
- **Authorization:** Role-Based Access Control (`viewer`, `analyst`, `admin`) with zero-login read-only Demo Mode (`viewer`) and strict RBAC enforcement on all mutating endpoints.
- **Database Security:** Parameterized SQLAlchemy 2.0 ORM queries preventing SQL injection.
- **Transport & Browser Defenses:** Strict CORS allowlist, Content Security Policy (CSP), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Permissions-Policy`.
- **Abuse Mitigation:** Configurable per-client rate limiting and structured audit logging of state-changing actions.
- **Secrets Hygiene:** No secrets committed to source control; environment-driven configuration via `.env.example`.

## Reporting a Vulnerability

If you discover a security vulnerability in OBSCURA:
1. Do **not** open a public issue containing exploit details.
2. Contact the project maintainer privately with reproduction steps, affected files, and impact assessment.
3. Allow reasonable time for remediation before public disclosure.
