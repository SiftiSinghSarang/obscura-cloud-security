from __future__ import annotations

import csv
import io
import json
from dataclasses import asdict
from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.csv_safety import sanitize_csv_row
from app.core.security import AuthPrincipal, get_current_principal
from app.db.bootstrap import record_audit_event
from app.db.models import (
    CloudResource,
    Finding,
    Policy,
    RiskModelConfig,
    SimulationScenario,
)
from app.db.session import get_db
from app.engines.pipeline import (
    _policy_orm_to_def,
    _resource_orm_to_dict,
    resolve_scenario,
    risk_settings_from_orm,
)
from app.engines.prioritizer_engine import compare_prioritization_strategies
from app.engines.simulator_engine import (
    PREDEFINED_PRESETS,
    SIMULATED_CAD_PER_HOUR,
    PostureSnapshot,
    SimulationControls,
    run_what_if_simulation,
)

router = APIRouter(prefix="/simulator", tags=["What-If Risk Simulator & Optimizer"])


class SimulationControlsPayload(BaseModel):
    scenario: str | None = None
    encryption_target_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    mfa_target_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    backup_target_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    logging_target_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    data_classification_target_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    ownership_target_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    complete_access_reviews: bool = False
    reduce_unnecessary_permissions: bool = False
    deactivate_inactive_accounts: bool = False
    hourly_rate_cad: float = Field(default=SIMULATED_CAD_PER_HOUR, ge=25.0, le=500.0)


class SaveScenarioRequest(SimulationControlsPayload):
    name: str = Field(..., min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=400)
    slot: Literal["baseline", "selected", "comprehensive", "custom"] = "custom"


class OptimizeRequest(BaseModel):
    scenario: str | None = None
    budget_cad: float = Field(default=15000.0, ge=0.0, le=500000.0)
    max_hours: float = Field(default=120.0, ge=0.0, le=2000.0)
    hourly_rate_cad: float = Field(default=SIMULATED_CAD_PER_HOUR, ge=25.0, le=500.0)


class SavedScenarioResponse(BaseModel):
    id: int
    scenario_slug: str
    name: str
    description: str | None
    slot: str
    controls: dict[str, Any]
    baseline_metrics: dict[str, Any]
    simulated_metrics: dict[str, Any]
    affected_resource_count: int
    estimated_effort_hours: float
    estimated_cost_cad: float
    created_by: str
    created_at: datetime


def _snapshot_to_public_dict(snap: PostureSnapshot) -> dict[str, Any]:
    return {
        "posture_score": snap.posture_score,
        "overall_risk_score": snap.overall_risk_score,
        "critical_findings": snap.critical_findings,
        "high_findings": snap.high_findings,
        "medium_findings": snap.medium_findings,
        "low_findings": snap.low_findings,
        "total_open_findings": snap.total_open_findings,
        "policy_compliance_pct": snap.policy_compliance_pct,
        "encryption_coverage_pct": snap.encryption_coverage_pct,
        "mfa_adoption_pct": snap.mfa_adoption_pct,
        "backup_coverage_pct": snap.backup_coverage_pct,
        "logging_coverage_pct": snap.logging_coverage_pct,
        "data_classification_pct": snap.data_classification_pct,
        "ownership_coverage_pct": snap.ownership_coverage_pct,
        "risk_distribution": snap.risk_distribution,
    }


def _load_scenario_inputs(db: Session, scenario_slug: str | None):
    sc = resolve_scenario(db, scenario_slug)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    resources_orm = list(
        db.scalars(
            select(CloudResource)
            .where(CloudResource.scenario_id == sc.id)
            .order_by(CloudResource.resource_uid.asc())
        ).all()
    )
    res_uid_by_id = {r.id: r.resource_uid for r in resources_orm}
    policies_orm = list(db.scalars(select(Policy).order_by(Policy.policy_code.asc())).all())
    pol_code_by_id = {p.id: p.policy_code for p in policies_orm}

    # Respect findings already resolved/accepted in baseline DB
    resolved_rows = db.scalars(
        select(Finding).where(
            Finding.scenario_id == sc.id,
            Finding.status.in_(["resolved", "accepted_risk"]),
        )
    ).all()
    resolved_keys = {
        (res_uid_by_id[f.resource_id], pol_code_by_id[f.policy_id])
        for f in resolved_rows
        if f.resource_id in res_uid_by_id and f.policy_id in pol_code_by_id
    }

    config_orm = db.scalar(select(RiskModelConfig).where(RiskModelConfig.is_active.is_(True)))
    risk_cfg = risk_settings_from_orm(config_orm)

    res_dicts = [_resource_orm_to_dict(r) for r in resources_orm]
    pol_defs = [_policy_orm_to_def(p) for p in policies_orm]
    return sc, resources_orm, res_dicts, policies_orm, pol_defs, risk_cfg, resolved_keys


def _payload_to_controls(payload: SimulationControlsPayload) -> SimulationControls:
    return SimulationControls(
        encryption_target_pct=payload.encryption_target_pct,
        mfa_target_pct=payload.mfa_target_pct,
        backup_target_pct=payload.backup_target_pct,
        logging_target_pct=payload.logging_target_pct,
        data_classification_target_pct=payload.data_classification_target_pct,
        ownership_target_pct=payload.ownership_target_pct,
        complete_access_reviews=payload.complete_access_reviews,
        reduce_unnecessary_permissions=payload.reduce_unnecessary_permissions,
        deactivate_inactive_accounts=payload.deactivate_inactive_accounts,
        hourly_rate_cad=payload.hourly_rate_cad,
    )


def _format_sim_response(result) -> dict[str, Any]:
    cur = _snapshot_to_public_dict(result.current)
    sim = _snapshot_to_public_dict(result.simulated)
    return {
        "scenario_slug": result.scenario_slug,
        "seed": result.seed,
        "controls": result.controls,
        "current": cur,
        "simulated": sim,
        "deltas": {
            "posture_score": round(sim["posture_score"] - cur["posture_score"], 1),
            "overall_risk_score": round(sim["overall_risk_score"] - cur["overall_risk_score"], 1),
            "critical_findings": sim["critical_findings"] - cur["critical_findings"],
            "high_findings": sim["high_findings"] - cur["high_findings"],
            "policy_compliance_pct": round(
                sim["policy_compliance_pct"] - cur["policy_compliance_pct"],
                1,
            ),
            "encryption_coverage_pct": round(
                sim["encryption_coverage_pct"] - cur["encryption_coverage_pct"],
                1,
            ),
            "mfa_adoption_pct": round(sim["mfa_adoption_pct"] - cur["mfa_adoption_pct"], 1),
        },
        "affected_resources": result.affected_resources,
        "estimated_effort_hours": result.estimated_effort_hours,
        "estimated_cost_cad": result.estimated_cost_cad,
        "resource_breakdown": [asdict(item) for item in result.resource_breakdown],
        "conflicts": result.conflicts,
        "execution_time_ms": result.execution_time_ms,
        "simulated_disclaimer": result.simulated_disclaimer,
    }


@router.post("/run", summary="Execute non-mutating What-If Risk Simulation")
def execute_simulation(
    payload: SimulationControlsPayload,
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc, _, res_dicts, _, pol_defs, risk_cfg, resolved_keys = _load_scenario_inputs(
        db,
        payload.scenario,
    )
    result = run_what_if_simulation(
        scenario_slug=sc.slug,
        seed=sc.seed,
        resources=res_dicts,
        policies=pol_defs,
        risk_cfg=risk_cfg,
        controls=_payload_to_controls(payload),
        resolved_keys=resolved_keys,
    )
    return _format_sim_response(result)


@router.get("/presets", summary="Predefined Minimum, Balanced, and Comprehensive security presets")
def list_simulation_presets(
    scenario: str | None = Query(default=None),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    sc, _, res_dicts, _, pol_defs, risk_cfg, resolved_keys = _load_scenario_inputs(db, scenario)
    out: list[dict[str, Any]] = []
    for preset_key, meta in PREDEFINED_PRESETS.items():
        controls: SimulationControls = meta["controls"]
        res = run_what_if_simulation(
            scenario_slug=sc.slug,
            seed=sc.seed,
            resources=res_dicts,
            policies=pol_defs,
            risk_cfg=risk_cfg,
            controls=controls,
            resolved_keys=resolved_keys,
        )
        out.append(
            {
                "key": preset_key,
                "name": meta["name"],
                "slot": meta["slot"],
                "description": meta["description"],
                "controls": controls.to_dict(),
                "summary": {
                    "baseline_posture": res.current.posture_score,
                    "projected_posture": res.simulated.posture_score,
                    "posture_gain": round(
                        res.simulated.posture_score - res.current.posture_score,
                        1,
                    ),
                    "critical_before": res.current.critical_findings,
                    "critical_after": res.simulated.critical_findings,
                    "affected_resources": res.affected_resources,
                    "estimated_effort_hours": res.estimated_effort_hours,
                    "estimated_cost_cad": res.estimated_cost_cad,
                },
            }
        )
    return out


@router.post("/optimize", summary="Compare 4 budget-constrained prioritization strategies")
def optimize_security_budget(
    payload: OptimizeRequest,
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sc, resources_orm, _, policies_orm, _, risk_cfg, _ = _load_scenario_inputs(
        db,
        payload.scenario,
    )
    res_by_id = {r.id: r for r in resources_orm}
    pol_by_id = {p.id: p for p in policies_orm}
    crit_by_uid = {r.resource_uid: r.business_criticality for r in resources_orm}

    open_rows = list(
        db.scalars(
            select(Finding).where(
                Finding.scenario_id == sc.id,
                Finding.status.notin_(["resolved", "accepted_risk"]),
            )
        ).all()
    )
    open_dicts: list[dict[str, Any]] = []
    for f in open_rows:
        res = res_by_id.get(f.resource_id)
        pol = pol_by_id.get(f.policy_id)
        if res is None or pol is None:
            continue
        open_dicts.append(
            {
                "id": f.id,
                "resource_uid": res.resource_uid,
                "resource_name": res.name,
                "provider": res.provider,
                "environment": res.environment,
                "policy_code": pol.policy_code,
                "title": f.title,
                "category": f.category,
                "severity": f.severity,
                "risk_score": f.risk_score,
                "effort_hours": f.effort_hours,
            }
        )

    comparison = compare_prioritization_strategies(
        scenario_slug=sc.slug,
        seed=sc.seed,
        open_findings=open_dicts,
        resource_crit_by_uid=crit_by_uid,
        risk_cfg=risk_cfg,
        budget_cad=payload.budget_cad,
        max_hours=payload.max_hours,
        hourly_rate_cad=payload.hourly_rate_cad,
    )
    return asdict(comparison)


def _orm_to_saved_response(row: SimulationScenario, slug: str) -> SavedScenarioResponse:
    rate = float(row.controls_config_json.get("hourly_rate_cad", SIMULATED_CAD_PER_HOUR))
    return SavedScenarioResponse(
        id=row.id,
        scenario_slug=slug,
        name=row.name,
        description=row.description,
        slot=row.slot,
        controls=row.controls_config_json,
        baseline_metrics=row.baseline_metrics_json,
        simulated_metrics=row.simulated_metrics_json,
        affected_resource_count=row.affected_resource_count,
        estimated_effort_hours=row.estimated_effort_hours,
        estimated_cost_cad=round(row.estimated_effort_hours * rate, 2),
        created_by=row.created_by,
        created_at=row.created_at,
    )


@router.get(
    "/scenarios",
    response_model=list[SavedScenarioResponse],
    summary="List saved What-If simulation scenarios",
)
def list_saved_scenarios(
    scenario: str | None = Query(default=None),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> list[SavedScenarioResponse]:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Synthetic scenario not found.")

    rows = list(
        db.scalars(
            select(SimulationScenario)
            .where(SimulationScenario.scenario_id == sc.id)
            .order_by(SimulationScenario.created_at.desc(), SimulationScenario.id.desc())
        ).all()
    )
    return [_orm_to_saved_response(r, sc.slug) for r in rows]


@router.post(
    "/scenarios",
    response_model=SavedScenarioResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Save a named What-If simulation scenario",
)
def save_simulation_scenario(
    payload: SaveScenarioRequest,
    request: Request,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> SavedScenarioResponse:
    if get_settings().public_demo_mode:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Public read-only demo mode prevents persisting scenarios to the shared "
                "database. Interactive What-If simulations and Budget Optimization remain "
                "fully functional without saving."
            ),
        )
    sc, _, res_dicts, _, pol_defs, risk_cfg, resolved_keys = _load_scenario_inputs(
        db,
        payload.scenario,
    )
    result = run_what_if_simulation(
        scenario_slug=sc.slug,
        seed=sc.seed,
        resources=res_dicts,
        policies=pol_defs,
        risk_cfg=risk_cfg,
        controls=_payload_to_controls(payload),
        resolved_keys=resolved_keys,
    )
    row = SimulationScenario(
        scenario_id=sc.id,
        name=payload.name.strip(),
        description=payload.description,
        slot=payload.slot,
        controls_config_json=result.controls,
        baseline_metrics_json=_snapshot_to_public_dict(result.current),
        simulated_metrics_json=_snapshot_to_public_dict(result.simulated),
        affected_resource_count=result.affected_resources,
        estimated_effort_hours=result.estimated_effort_hours,
        created_by=principal.username,
    )
    db.add(row)
    db.flush()

    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="simulation.saved",
        entity_type="simulation_scenario",
        entity_id=str(row.id),
        summary=f"Saved What-If scenario '{row.name}' for '{sc.slug}' (seed {sc.seed}).",
        details={
            "baseline_posture": result.current.posture_score,
            "simulated_posture": result.simulated.posture_score,
            "effort_hours": result.estimated_effort_hours,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(row)
    return _orm_to_saved_response(row, sc.slug)


@router.post(
    "/scenarios/{sim_id}/duplicate",
    response_model=SavedScenarioResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Duplicate a saved What-If simulation scenario",
)
def duplicate_saved_scenario(
    sim_id: int,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> SavedScenarioResponse:
    if get_settings().public_demo_mode:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Public read-only demo mode prevents duplicating scenarios in the shared DB.",
        )
    orig = db.scalar(select(SimulationScenario).where(SimulationScenario.id == sim_id))
    if orig is None:
        raise HTTPException(status_code=404, detail="Saved simulation scenario not found.")

    copy_row = SimulationScenario(
        scenario_id=orig.scenario_id,
        name=f"{orig.name} (Copy)",
        description=orig.description,
        slot="custom",
        controls_config_json=dict(orig.controls_config_json),
        baseline_metrics_json=dict(orig.baseline_metrics_json),
        simulated_metrics_json=dict(orig.simulated_metrics_json),
        affected_resource_count=orig.affected_resource_count,
        estimated_effort_hours=orig.estimated_effort_hours,
        created_by=principal.username,
    )
    db.add(copy_row)
    db.commit()
    db.refresh(copy_row)

    sc_slug = str(copy_row.controls_config_json.get("scenario_slug", "enterprise"))
    return _orm_to_saved_response(copy_row, sc_slug)


@router.delete("/scenarios/{sim_id}", summary="Delete a saved What-If simulation scenario")
def delete_saved_scenario(
    sim_id: int,
    request: Request,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    if get_settings().public_demo_mode:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Public read-only demo mode prevents deleting scenarios from the shared DB.",
        )
    row = db.scalar(select(SimulationScenario).where(SimulationScenario.id == sim_id))
    if row is None:
        raise HTTPException(status_code=404, detail="Saved simulation scenario not found.")
    name = row.name
    db.delete(row)
    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="simulation.deleted",
        entity_type="simulation_scenario",
        entity_id=str(sim_id),
        summary=f"Deleted saved What-If scenario '{name}'.",
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return {"status": "deleted"}


@router.get("/scenarios/{sim_id}/export", summary="Export a saved simulation as CSV or JSON")
def export_saved_scenario(
    sim_id: int,
    fmt: Literal["csv", "json"] = Query(default="json", alias="format"),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    row = db.scalar(select(SimulationScenario).where(SimulationScenario.id == sim_id))
    if row is None:
        raise HTTPException(status_code=404, detail="Saved simulation scenario not found.")

    rate = float(row.controls_config_json.get("hourly_rate_cad", SIMULATED_CAD_PER_HOUR))
    export_payload = {
        "application": "OBSCURA",
        "disclaimer": (
            "Simulated What-If scenario output based on synthetic multi-cloud data. "
            "Not a real-world audit or certification."
        ),
        "simulation_id": row.id,
        "name": row.name,
        "description": row.description,
        "created_by": row.created_by,
        "created_at": row.created_at.isoformat(),
        "controls": row.controls_config_json,
        "baseline_metrics": row.baseline_metrics_json,
        "simulated_metrics": row.simulated_metrics_json,
        "affected_resource_count": row.affected_resource_count,
        "estimated_effort_hours": row.estimated_effort_hours,
        "estimated_cost_cad": round(row.estimated_effort_hours * rate, 2),
    }

    if fmt == "json":
        filename = f"obscura-simulation-{row.id}.json"
        return JSONResponse(
            content=json.loads(json.dumps(export_payload)),
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["metric", "baseline_state", "simulated_state", "delta"])
    for metric_key in (
        "posture_score",
        "overall_risk_score",
        "critical_findings",
        "high_findings",
        "total_open_findings",
        "policy_compliance_pct",
        "encryption_coverage_pct",
        "mfa_adoption_pct",
        "backup_coverage_pct",
        "logging_coverage_pct",
    ):
        b_val = row.baseline_metrics_json.get(metric_key, 0)
        s_val = row.simulated_metrics_json.get(metric_key, 0)
        delta = round(float(s_val) - float(b_val), 2)
        writer.writerow(sanitize_csv_row([metric_key, b_val, s_val, delta]))
    writer.writerow(
        ["affected_resources", 0, row.affected_resource_count, row.affected_resource_count]
    )
    writer.writerow(
        ["estimated_effort_hours", 0, row.estimated_effort_hours, row.estimated_effort_hours]
    )
    writer.writerow(
        [
            "estimated_cost_cad",
            0,
            round(row.estimated_effort_hours * rate, 2),
            round(row.estimated_effort_hours * rate, 2),
        ]
    )

    buf.seek(0)
    filename = f"obscura-simulation-{row.id}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
