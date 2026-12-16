# Contributing to OBSCURA

Thank you for contributing to **OBSCURA — Cloud Security Posture Management & Risk Simulation Platform**.

## Engineering Standards

- **Defensive & Synthetic Only:** All datasets, identities, cloud identifiers, and scenarios must be 100% synthetic and deterministic. Never commit real credentials, PII, or live cloud telemetry.
- **Backend (Python 3.12):** Format and lint with `ruff check` and `ruff format`. Maintain strict Pydantic v2 validation, SQLAlchemy 2.0 typed models, Alembic migrations for schema changes, and `pytest` coverage targeting >= 80% for core business logic.
- **Frontend (React + TypeScript):** Enforce strict TypeScript (`tsc --noEmit`), `eslint`, and `vitest` unit/component tests. Follow the OBSCURA design system tokens (`#090D14` primary dark surface, `Inter` UI typography, `JetBrains Mono` technical typography).
- **Explainability:** Any changes to policy evaluation or risk scoring must be accompanied by unit tests and updates to `docs/policy-engine.md` or `docs/risk-model.md`.

## Local Development Workflow

1. Create a feature branch from `main`.
2. Run backend checks (`ruff check`, `pytest`) and frontend checks (`npm run lint`, `npm run typecheck`, `npm test`).
3. Ensure no secrets or local SQLite database files are staged.
4. Open a pull request describing the motivation, architecture impact, and verification performed.
