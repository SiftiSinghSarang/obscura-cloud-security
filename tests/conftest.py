from __future__ import annotations

from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings
from app.db.base import Base
from app.db.bootstrap import bootstrap_initial_data
from app.db.session import get_db
from app.main import create_app


@pytest.fixture()
def test_settings(tmp_path: Path) -> Settings:
    db_file = tmp_path / "obscura_test.db"
    return Settings(
        OBSCURA_ENV="test",
        DATABASE_URL=f"sqlite:///{db_file}",
        JWT_SECRET_KEY="test-jwt-secret-key-with-at-least-32-characters-12345",
        DEMO_READ_ONLY_ENABLED=True,
        SEED_DEMO_ACCOUNTS=True,
        DEMO_ANALYST_PASSWORD="Test-Analyst-Password-2026!",
        DEMO_ADMIN_PASSWORD="Test-Admin-Password-2026!",
        RATE_LIMIT_REQUESTS_PER_MINUTE=60,
    )


@pytest.fixture()
def db_session(test_settings: Settings) -> Generator[Session, None, None]:
    engine = create_engine(
        test_settings.database_url,
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def _set_fk(dbapi_conn, _record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    testing_session_local = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )
    session = testing_session_local()
    bootstrap_initial_data(session, test_settings)
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(
    db_session: Session,
    test_settings: Settings,
) -> Generator[TestClient, None, None]:
    app = create_app(settings_override=test_settings)

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_settings] = lambda: test_settings

    with TestClient(app) as test_client:
        yield test_client
