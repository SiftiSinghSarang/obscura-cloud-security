from __future__ import annotations

from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings


def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def build_engine(settings: Settings | None = None) -> Engine:
    cfg = settings or get_settings()
    cfg.ensure_sqlite_dir()
    connect_args = {"check_same_thread": False} if cfg.is_sqlite else {}
    engine = create_engine(
        cfg.database_url,
        echo=cfg.debug,
        pool_pre_ping=not cfg.is_sqlite,
        connect_args=connect_args,
    )
    if cfg.is_sqlite:
        event.listen(engine, "connect", _enable_sqlite_foreign_keys)
    return engine


engine = build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
