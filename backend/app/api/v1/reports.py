from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from sqlalchemy.orm import Session

from app.core.audit_helper import record_audit_event
from app.core.security import AuthPrincipal, get_current_principal
from app.db.session import get_db
from app.engines.pipeline import resolve_scenario
from app.engines.report_engine import (
    REPORT_CATALOG,
    REPORT_TYPE_MAP,
    build_report_data,
    render_report_csv,
    render_report_pdf,
)

router = APIRouter(prefix="/reports", tags=["Reports"])


@router.get("/catalog", summary="List available professional PDF and CSV report types")
def list_report_catalog(
    _principal: AuthPrincipal = Depends(get_current_principal),
) -> list[dict[str, str]]:
    return REPORT_CATALOG


@router.get("/preview", summary="Generate structured in-app preview for any report type")
def preview_report(
    report_type: str = Query(..., max_length=48),
    scenario: str | None = Query(default=None, max_length=64),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if report_type not in REPORT_TYPE_MAP:
        raise HTTPException(status_code=404, detail=f"Unknown report_type '{report_type}'.")
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Scenario not found.")
    return build_report_data(db, sc, report_type)


@router.get("/download", summary="Download professional PDF or CSV report")
def download_report(
    report_type: str = Query(..., max_length=48),
    format: Literal["pdf", "csv"] = Query(default="pdf"),
    scenario: str | None = Query(default=None, max_length=64),
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> Response:
    if report_type not in REPORT_TYPE_MAP:
        raise HTTPException(status_code=404, detail=f"Unknown report_type '{report_type}'.")
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Scenario not found.")

    report = build_report_data(db, sc, report_type)
    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="report.generated",
        entity_type="report",
        entity_id=report_type,
        summary=f"Generated {format.upper()} report '{report['title']}' for {sc.name}",
        details={
            "report_type": report_type,
            "format": format,
            "scenario_slug": sc.slug,
            "seed": sc.seed,
        },
    )
    db.commit()

    filename = f"obscura-{report_type.replace('_', '-')}-{sc.slug}.{format}"
    if format == "csv":
        csv_text = render_report_csv(report)
        return StreamingResponse(
            iter([csv_text]),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    pdf_bytes = render_report_pdf(report)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
