# ==============================================================================
# OBSCURA Unified Multi-Stage Dockerfile (Single-Service Render Deployment)
# Stage 1: Build the React + TypeScript + Vite frontend (same-origin /api/v1)
# Stage 2: Run FastAPI serving BOTH the compiled SPA and the /api/v1 REST API
# ==============================================================================

FROM node:22-alpine AS frontend-builder

WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
ARG VITE_API_BASE_URL=/api/v1
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build


FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    STATIC_DIR=/app/static

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq5 \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt ./requirements.txt
RUN pip install --upgrade pip && pip install -r requirements.txt

COPY backend/alembic.ini ./alembic.ini
COPY backend/alembic ./alembic
COPY backend/app ./app
COPY policies ./policies
COPY synthetic-data ./synthetic-data
COPY --from=frontend-builder /frontend/dist /app/static

RUN mkdir -p /app/data && adduser --disabled-password --gecos "" obscura \
    && chown -R obscura:obscura /app

USER obscura

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
