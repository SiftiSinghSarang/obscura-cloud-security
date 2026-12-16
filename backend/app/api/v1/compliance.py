from __future__ import annotations

import csv
import io
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.csv_safety import sanitize_csv_row
from app.core.security import AuthPrincipal, get_current_principal
from app.db.session import get_db
from app.engines.compliance_engine import evaluate_compliance_for_scenario
from app.engines.pipeline import resolve_scenario

router = APIRouter(prefix="/compliance", tags=["Compliance"])


@router.get("/overview", summary="Educational compliance framework coverage & control breakdown")
def compliance_overview(
    scenario: str | None = Query(default=None, max_length=64),
    framework: str | None = Query(default=None, max_length=32),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Scenario not found.")
    return evaluate_compliance_for_scenario(db, sc, selected_framework=framework)


@router.get("/matrix", summary="Filterable cross-framework control mapping matrix")
def compliance_matrix(
    scenario: str | None = Query(default=None, max_length=64),
    framework: str | None = Query(default=None, max_length=32),
    category: str | None = Query(default=None, max_length=48),
    status: str | None = Query(default=None, max_length=24),
    q: str | None = Query(default=None, max_length=120),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Scenario not found.")
    data = evaluate_compliance_for_scenario(db, sc, selected_framework=framework)

    controls = data["all_controls"]
    if framework and framework != "all":
        controls = [c for c in controls if c["framework"] == framework]
    if category and category != "all":
        controls = [c for c in controls if c["category"] == category]
    if status and status != "all":
        controls = [c for c in controls if c["status"] == status]
    if q:
        needle = q.strip().lower()
        controls = [
            c
            for c in controls
            if needle in c["concept_ref"].lower()
            or needle in c["title"].lower()
            or needle in c["category"].lower()
            or needle in c["framework_name"].lower()
            or any(needle in code.lower() for code in c["mapped_policy_codes"])
        ]

    return {
        "scenario_slug": sc.slug,
        "disclaimer": data["disclaimer"],
        "total": len(controls),
        "controls": controls,
        "cross_framework_matrix": data["cross_framework_matrix"],
    }


@router.get("/export", summary="Export educational compliance control mapping as CSV")
def export_compliance_csv(
    scenario: str | None = Query(default=None, max_length=64),
    framework: str | None = Query(default=None, max_length=32),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Scenario not found.")
    data = evaluate_compliance_for_scenario(db, sc, selected_framework=framework)
    rows = data["all_controls"]
    if framework and framework != "all":
        rows = [r for r in rows if r["framework"] == framework]

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Framework",
            "Concept Ref",
            "Control Title",
            "Category",
            "Status",
            "Coverage %",
            "Passed Evals",
            "Failed Evals",
            "Unknown Evals",
            "Not Applicable Evals",
            "Affected Resources",
            "Mapped Policies",
            "Recommendation",
            "Authoritative Source",
        ]
    )
    for item in rows:
        writer.writerow(
            sanitize_csv_row(
                [
                    item["framework_name"],
                    item["concept_ref"],
                    item["title"],
                    item["category"],
                    item["status"],
                    item["coverage_pct"],
                    item["counts"]["passed"],
                    item["counts"]["failed"],
                    item["counts"]["unknown"],
                    item["counts"]["not_applicable"],
                    item["affected_resource_count"],
                    "; ".join(item["mapped_policy_codes"]),
                    item["recommendation"],
                    item["source_url"],
                ]
            )
        )
    buf.seek(0)
    filename = f"obscura-compliance-{sc.slug}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
