from __future__ import annotations

import csv
import io
from collections import Counter
from typing import Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.csv_safety import sanitize_csv_row
from app.core.security import AuthPrincipal, get_current_principal
from app.db.models import AuditLog
from app.db.session import get_db

router = APIRouter(prefix="/audit-logs", tags=["Activity Logs"])

CATEGORY_PREFIXES: dict[str, tuple[str, ...]] = {
    "simulation": ("simulation.", "simulator."),
    "scenario": ("scenario.",),
    "policy": ("policy.",),
    "remediation": ("remediation.",),
    "privacy": ("privacy.",),
    "report": ("report.",),
    "settings": ("settings.", "risk_model."),
    "auth": ("auth.",),
}


def classify_event_category(event_type: str) -> str:
    lowered = event_type.lower()
    for cat, prefixes in CATEGORY_PREFIXES.items():
        if any(lowered.startswith(p) for p in prefixes):
            return cat
    return "platform"


@router.get("", summary="List searchable platform activity & audit logs")
def list_audit_logs(
    event_type: str | None = Query(default=None, max_length=64),
    category: str | None = Query(default=None, max_length=32),
    actor: str | None = Query(default=None, max_length=64),
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    # Compute category counts across all logs for filter pills
    all_event_types = list(db.scalars(select(AuditLog.event_type)).all())
    cat_counts = Counter(classify_event_category(et) for et in all_event_types)

    stmt = select(AuditLog)
    count_stmt = select(func.count(AuditLog.id))

    if event_type:
        stmt = stmt.where(AuditLog.event_type == event_type)
        count_stmt = count_stmt.where(AuditLog.event_type == event_type)
    if actor:
        stmt = stmt.where(AuditLog.actor_username.ilike(f"%{actor.strip()}%"))
        count_stmt = count_stmt.where(AuditLog.actor_username.ilike(f"%{actor.strip()}%"))
    if category and category != "all" and category in CATEGORY_PREFIXES:
        cond = or_(*[AuditLog.event_type.ilike(f"{p}%") for p in CATEGORY_PREFIXES[category]])
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)
    if q:
        needle = f"%{q.strip()}%"
        search_cond = or_(
            AuditLog.summary.ilike(needle),
            AuditLog.event_type.ilike(needle),
            AuditLog.actor_username.ilike(needle),
            AuditLog.entity_type.ilike(needle),
            AuditLog.entity_id.ilike(needle),
        )
        stmt = stmt.where(search_cond)
        count_stmt = count_stmt.where(search_cond)

    total = int(db.scalar(count_stmt) or 0)
    rows = list(
        db.scalars(
            stmt.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )

    return {
        "items": [
            {
                "id": e.id,
                "actor_username": e.actor_username,
                "actor_role": e.actor_role,
                "event_type": e.event_type,
                "category": classify_event_category(e.event_type),
                "entity_type": e.entity_type,
                "entity_id": e.entity_id,
                "summary": e.summary,
                "details_json": e.details_json,
                "created_at": e.created_at.isoformat(),
            }
            for e in rows
        ],
        "total": total,
        "limit": limit,
        "offset": offset,
        "category_counts": dict(cat_counts),
    }


@router.get("/export", summary="Export sanitized audit logs as CSV")
def export_audit_logs_csv(
    category: str | None = Query(default=None, max_length=32),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    stmt = select(AuditLog).order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(500)
    if category and category != "all" and category in CATEGORY_PREFIXES:
        stmt = stmt.where(
            or_(*[AuditLog.event_type.ilike(f"{p}%") for p in CATEGORY_PREFIXES[category]])
        )
    rows = list(db.scalars(stmt).all())
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["Timestamp (UTC)", "Category", "Event Type", "Actor", "Role", "Entity", "Summary"]
    )
    for e in rows:
        entity = f"{e.entity_type}:{e.entity_id}" if e.entity_id else e.entity_type
        writer.writerow(
            sanitize_csv_row(
                [
                    e.created_at.isoformat(),
                    classify_event_category(e.event_type),
                    e.event_type,
                    e.actor_username,
                    e.actor_role,
                    entity,
                    e.summary,
                ]
            )
        )
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="obscura-audit-logs.csv"'},
    )
