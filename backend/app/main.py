from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.middleware import RateLimitMiddleware, SecurityHeadersMiddleware
from app.db.base import Base
from app.db.bootstrap import bootstrap_initial_data
from app.db.session import SessionLocal, engine

logger = logging.getLogger("obscura.api")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    settings.ensure_sqlite_dir()
    # Ensure schema exists for zero-config SQLite runs; production/Docker runs Alembic upgrades.
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        bootstrap_initial_data(db, settings)
    finally:
        db.close()
    yield


def create_app(settings_override: Settings | None = None) -> FastAPI:
    settings = settings_override or get_settings()
    app = FastAPI(
        title="OBSCURA API",
        description=(
            "OBSCURA — Cloud Security Posture Management & Risk Simulation Platform. "
            "Visibility into the unseen. Operates exclusively on synthetic cloud datasets."
        ),
        version=settings.app_version,
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
    )
    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(
        RateLimitMiddleware,
        requests_per_minute=settings.rate_limit_requests_per_minute,
    )

    @app.exception_handler(Exception)
    async def safe_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server error: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "An internal server error occurred. Reference server logs."},
        )

    app.include_router(api_router)
    _mount_spa_frontend(app, settings)
    return app


def _resolve_static_dir(settings: Settings) -> Path | None:
    candidates: list[Path] = []
    if settings.static_dir:
        candidates.append(Path(settings.static_dir))
    candidates.append(Path("/app/static"))
    for cand in candidates:
        if (cand / "index.html").is_file():
            return cand.resolve()
    return None


def _mount_spa_frontend(app: FastAPI, settings: Settings) -> None:
    """
    When compiled React assets exist (single-service Render Docker deployment),
    serve static bundles and fall back to index.html for all client-side SPA routes.
    """
    static_root = _resolve_static_dir(settings)
    if static_root is None:
        return

    assets_dir = static_root / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="spa-assets")

    index_file = static_root / "index.html"

    @app.get("/", include_in_schema=False)
    async def serve_spa_root() -> FileResponse:
        return FileResponse(index_file)

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa_routes(full_path: str) -> FileResponse:
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="API endpoint not found.",
            )
        candidate = (static_root / full_path).resolve()
        if candidate.is_relative_to(static_root) and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(index_file)


app = create_app()
