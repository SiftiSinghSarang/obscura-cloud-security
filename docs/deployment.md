# Deployment & Public Demo Guide

OBSCURA supports three deployment modes: **Docker Compose (PostgreSQL 16)**, **Local Zero-Config Development (SQLite 3)**, and **Public Read-Only Demo Hosting**.

---

## 1. Docker Compose Installation (Recommended)

OBSCURA uses dedicated host ports (`5174` frontend, `8001` backend, `5433` PostgreSQL) to avoid colliding with common local services on `5173`/`8000`/`5432`.

```bash
cd obscura-cloud-security
cp .env.example .env
# Edit .env and set a random 32+ char JWT_SECRET_KEY and local POSTGRES_PASSWORD
docker compose up --build -d
```

- **Frontend:** `http://localhost:5174`
- **Backend OpenAPI:** `http://localhost:8001/docs`
- **Health Check:** `http://localhost:8001/api/v1/health`

Stop cleanly with:
```bash
docker compose down
```

---

## 2. Alternative Local Installation (Without Docker — SQLite Fallback)

Requires **Python 3.12+** and **Node.js 20/22+**:

```bash
# Terminal 1 — Backend (port 8001)
cd backend
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8001

# Terminal 2 — Frontend (port 5174)
cd frontend
npm ci
npm run dev
```

---

## 3. Public Demo Deployment Preparation (No Accounts Created)

When you are ready to host a public read-only portfolio demo:

1. **Recommended Environment Variables for Public Demo:**
   - `OBSCURA_ENV=production`
   - `DEMO_READ_ONLY_ENABLED=true`
   - `OBSCURA_PUBLIC_DEMO_MODE=true` *(caps interactive Research Lab runs to $\le 10$ seeds / $\le 300$ resources to protect shared CPU/RAM)*
   - `COOKIE_SECURE=true`
   - `RATE_LIMIT_REQUESTS_PER_MINUTE=60`
   - `JWT_SECRET_KEY=<64-char cryptographically random secret>` *(startup fails automatically in `production`/`staging` if the local-dev default or placeholder secret is left unchanged)*
   - `SEED_DEMO_ACCOUNTS=false` *(or override `DEMO_ANALYST_PASSWORD` and `DEMO_ADMIN_PASSWORD` with strong 12+ character non-default passphrases — `production` mode rejects default development passwords at startup)*
   - `CORS_ORIGINS=https://<your-frontend-domain>`
2. **Suitable Hosting Pairings:**
   - **React Static Frontend:** Vercel, Netlify, or Cloudflare Pages (`npm run build` -> `frontend/dist`, set `VITE_API_BASE_URL=https://<api-domain>/api/v1`).
   - **FastAPI Backend + PostgreSQL:** Render, Railway, Fly.io, or Google Cloud Run using `backend/Dockerfile` + managed PostgreSQL 16.
3. **Automatic Demo Reset:** Schedule a nightly `POST /api/v1/remediation/reset` (or container restart against ephemeral demo state) so shared synthetic baselines remain fresh for visitors.
