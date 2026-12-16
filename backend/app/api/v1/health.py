from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.schemas.common import HealthResponse

router = APIRouter(tags=["System"])


@router.get("/health", response_model=HealthResponse, summary="Service & database health check")
def health_check(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> HealthResponse:
    db_ok = False
    dialect = "unknown"
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
        dialect = db.bind.dialect.name if db.bind is not None else "unknown"
    except Exception:
        db_ok = False

    return HealthResponse(
        status="ok" if db_ok else "degraded",
        application=settings.app_name,
        tagline="Visibility into the unseen.",
        version=settings.app_version,
        environment=settings.obscura_env,
        public_demo_mode=settings.public_demo_mode,
        database_dialect=dialect,
        database_connected=db_ok,
        simulated_environment_notice=(
            "All infrastructure, identities, policies, and metrics in OBSCURA are "
            "exclusively synthetic and intended for defensive security engineering."
        ),
        timestamp=datetime.now(UTC),
    )
