# OBSCURA Deployment & Single-Service Render Guide

**Live Public Demo:** https://obscura-cloud-security.onrender.com  
**Health Check Endpoint:** https://obscura-cloud-security.onrender.com/api/v1/health  
*(Hosted on Render's free tier in read-only Public Demo Mode; initial requests after 15 minutes of inactivity may take ~30–50 seconds while the container wakes up.)*

OBSCURA supports three deployment modes:
1. **Recommended Free Public Live Demo — Single-Service Render Web Service (Docker):** One publicly accessible HTTPS URL where FastAPI serves **both** the compiled React frontend (`/app/static`) and the `/api/v1/*` REST API — zero Vercel/second host required and zero credit card required.
2. **Local Docker Compose (PostgreSQL 16):** Multi-container local setup (`backend/Dockerfile` + `frontend/Dockerfile` + `postgres:16-alpine`) on dedicated ports (`5174` / `8001` / `5433`).
3. **Local Zero-Config Development (SQLite 3):** Direct Python + Node.js setup without Docker.

---

## 1. Single-Service Render Architecture (Recommended Free Demo)

Using the root multi-stage [`Dockerfile`](../Dockerfile) and [`render.yaml`](../render.yaml):
- **Build Stage 1 (`node:22-alpine`):** Installs `frontend/` dependencies via `npm ci` and compiles the React + TypeScript + Vite SPA with `VITE_API_BASE_URL=/api/v1` (same-origin).
- **Runtime Stage 2 (`python:3.12-slim`):** Installs FastAPI and Python engines, bakes `policies/` and `synthetic-data/` into `/app`, copies the compiled React bundle to `/app/static`, runs as non-root user `obscura`, executes `alembic upgrade head`, and starts `uvicorn` on Render's dynamic `${PORT:-8000}`.
- **Direct Route Refresh Support:** FastAPI mounts `/assets` for hashed Vite bundles and serves `index.html` for all 14 client-side React Router paths (`/`, `/inventory`, `/infrastructure-map`, `/findings`, `/identity-access`, `/risk-simulator`, `/compliance`, `/privacy`, `/analytics`, `/remediation`, `/activity-logs`, `/reports`, `/research-lab`, `/settings`), while preserving JSON `404` responses for unknown `/api/*` paths and strict path-traversal containment.
- **Same-Origin Benefits:** One URL eliminates cross-origin CORS complexity, supports `SameSite=lax` cookies natively, and allows CSV/PDF/SVG downloads directly from `/api/v1/*`.

---

## 2. Database Persistence & Render Free-Tier Limitations

- **Database Strategy (Container-Local SQLite):** Render's free managed PostgreSQL expires after 30 days. Because OBSCURA's public demo operates exclusively on deterministic synthetic environments in read-only Public Demo Mode, [`render.yaml`](../render.yaml) configures `DATABASE_URL=sqlite:///./data/obscura.db`. Every container startup runs Alembic migrations and deterministically seeds all 4 synthetic scenarios (`Startup 300`, `E-commerce 380`, `Financial 450`, `Enterprise 540`) in ~2 seconds with **no expiring external database**.
  - *If you ever need persistent multi-session database storage,* simply point `DATABASE_URL` to a managed PostgreSQL 16 instance (e.g., Render PostgreSQL or Neon) — Alembic migrations and SQLAlchemy 2.0 are already PostgreSQL-verified.
- **Ephemeral Filesystem:** Render Free containers reset local disk on restart or redeploy. For a shared public demo, this automatically guarantees a fresh, unmodified baseline.
- **Cold-Start Spin-Down (~30–50 s):** Render Free Web Services sleep after **15 minutes of inactivity**. The first visitor request after idle wakes the container and seeds the synthetic baseline; subsequent navigation across all 14 pages is fast. The frontend's React Query client automatically retries during wake-up.
- **Free Compute Limits (512 MB RAM / 0.1 Shared CPU):** Runs with `--workers 1`, and `OBSCURA_PUBLIC_DEMO_MODE=true` caps interactive Research Lab runs to `<= 10` seeds and `<= 300` resources to keep memory well within 512 MB.
- **Monthly Free Allowance:** Render Free provides `750` free instance hours/month.

---

## 3. Public Demo Mode Security & Shared-DB Isolation

[`render.yaml`](../render.yaml) enables hardened production defaults automatically:
- `OBSCURA_ENV=production` — rejects default dev JWT secrets, default demo passwords, and `OBSCURA_DEBUG=true` at startup.
- `JWT_SECRET_KEY: generateValue: true` — Render generates a unique cryptographic secret automatically.
- `SEED_DEMO_ACCOUNTS=false` + `DEMO_READ_ONLY_ENABLED=true` — visitors explore the full platform without creating an account, and no default admin/analyst accounts exist in production.
- `OBSCURA_PUBLIC_DEMO_MODE=true`:
  - All interactive simulations (What-If Risk Simulator, 4-Strategy Budget Optimizer, Zero-Trust Simulator, IAM Simulation, Privacy Lab with k-Anonymity & OpenDP, PDF/CSV Reports, and Quick Research Lab) work live.
  - Remediation **Apply Fix & Verify Policy PASS** and workflow updates execute full policy re-evaluation and posture calculation in memory and roll back the DB transaction (`simulated_only: true`), keeping the shared database immutable.
  - Persistent scenario save/duplicate/delete endpoints return `403 Forbidden`.
  - Heavy Research Lab jobs (`>10` seeds or `>300` resources) are blocked (`403`).
- `RATE_LIMIT_REQUESTS_PER_MINUTE=60` — protects API routes (while exempting `/assets/*` static bundles and honoring Render's `X-Forwarded-For` client IP header).

---

## 4. Step-by-Step Deployment on Render (Free)

1. Sign in at https://dashboard.render.com using your GitHub account.
2. Click **New +** → **Blueprint**.
3. Connect and select your repository: `SiftiSinghSarang/obscura-cloud-security`.
4. Render automatically reads [`render.yaml`](../render.yaml) and pre-configures the single `obscura-cloud-security` Docker Web Service on the **Free** plan with all required environment variables (no manual secret entry needed).
5. Click **Apply** and wait ~4–6 minutes for the multi-stage Docker image (React build + FastAPI runtime) to finish and pass `/api/v1/health`.
6. Open the live Render URL — **https://obscura-cloud-security.onrender.com** — in an incognito browser window and verify:
   - Overview dashboard loads (`540` Enterprise synthetic resources).
   - Direct browser refreshes on `/inventory`, `/infrastructure-map`, `/risk-simulator`, `/research-lab`, `/privacy`, and `/reports` all load cleanly (`HTTP 200`).
   - Interactive simulations and PDF/CSV downloads work with zero login required.

---

## 5. Local Verification of the Unified Render Container

To test the exact Render production image locally before deploying:
```bash
docker build -f Dockerfile -t obscura-unified .
docker run --rm -p 8001:10000 \
  -e PORT=10000 \
  -e OBSCURA_ENV=production \
  -e OBSCURA_PUBLIC_DEMO_MODE=true \
  -e SEED_DEMO_ACCOUNTS=false \
  -e JWT_SECRET_KEY="$(python3 -c 'import secrets; print(secrets.token_urlsafe(36))')" \
  obscura-unified
```
Then open `http://localhost:8001`.

---

## 6. Local Docker Compose (PostgreSQL 16)

Dedicated host ports (`5174` frontend, `8001` backend, `5433` PostgreSQL) remain fully preserved:
```bash
cd obscura-cloud-security
cp .env.example .env
docker compose up --build -d
```

## 7. Local Development (Without Docker — SQLite)

```bash
# Terminal 1 — Backend (:8001)
cd backend
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8001

# Terminal 2 — Frontend (:5174)
cd frontend
npm ci
npm run dev
```
