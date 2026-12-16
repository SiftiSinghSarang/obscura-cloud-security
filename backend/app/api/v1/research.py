from __future__ import annotations

import csv
import io
import json
import threading
import time
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.audit_helper import record_audit_event
from app.core.config import get_settings
from app.core.csv_safety import sanitize_csv_row
from app.core.security import AuthPrincipal, get_current_principal
from app.db.models import ExperimentRun, ExperimentTrial
from app.db.session import get_db
from app.engines.policy_engine import load_policies
from app.engines.research_engine import (
    ALL_ALGORITHMS,
    DATASET_SIZE_OPTIONS,
    FIXED_BUDGET_CAD_OPTIONS,
    NORMALIZED_BUDGET_PCT_OPTIONS,
    RESEARCH_METADATA,
    SCENARIO_OPTIONS,
    build_research_charts,
    compute_summary_and_paired_statistics,
    evaluate_trial,
    get_runtime_environment_info,
    prepare_synthetic_dataset,
    render_research_experiment_pdf,
    run_pilot_experiment,
    run_sensitivity_analysis,
)
from app.engines.risk_engine import RiskModelSettings

router = APIRouter(prefix="/research", tags=["Research Lab"])


class _ActiveRunControl:
    def __init__(self, total_steps: int) -> None:
        self.pause_event = threading.Event()  # set = paused
        self.cancel_event = threading.Event()  # set = cancel requested
        self.lock = threading.Lock()
        self.status = "running"
        self.completed_steps = 0
        self.total_steps = max(1, total_steps)
        self.started_at = time.perf_counter()
        self.current_label = "Initializing synthetic datasets..."

    def snapshot(self) -> dict[str, Any]:
        with self.lock:
            elapsed = max(0.01, time.perf_counter() - self.started_at)
            pct = round((self.completed_steps / self.total_steps) * 100.0, 1)
            eta = (
                round(
                    (elapsed / self.completed_steps) * (self.total_steps - self.completed_steps), 1
                )
                if self.completed_steps > 0 and self.completed_steps < self.total_steps
                else 0.0
            )
            return {
                "status": self.status,
                "completed_steps": self.completed_steps,
                "total_steps": self.total_steps,
                "progress_pct": min(100.0, pct),
                "elapsed_seconds": round(elapsed, 1),
                "eta_seconds": eta,
                "current_label": self.current_label,
            }


_ACTIVE_RUNS: dict[int, _ActiveRunControl] = {}
_ACTIVE_LOCK = threading.Lock()


class PilotRequest(BaseModel):
    scenarios: list[str] = Field(default_factory=lambda: ["enterprise"])
    dataset_sizes: list[int] = Field(default_factory=lambda: [100, 300])
    budget_mode: Literal["fixed_cad", "normalized_pct"] = "fixed_cad"
    budgets: list[float] = Field(default_factory=lambda: [2500.0, 10000.0])
    algorithms: list[str] = Field(default_factory=lambda: list(ALL_ALGORITHMS))
    full_num_seeds: int = Field(default=30, ge=3, le=100)
    seed_start: int = Field(default=1000, ge=1, le=999999)


class LaunchExperimentRequest(BaseModel):
    name: str = Field(min_length=3, max_length=140)
    mode: Literal["quick", "full"] = "quick"
    scenarios: list[str] = Field(default_factory=lambda: ["enterprise"])
    dataset_sizes: list[int] = Field(default_factory=lambda: [100, 300])
    budget_mode: Literal["fixed_cad", "normalized_pct"] = "fixed_cad"
    budgets: list[float] = Field(default_factory=lambda: [1000.0, 5000.0, 10000.0])
    algorithms: list[str] = Field(default_factory=lambda: list(ALL_ALGORITHMS))
    num_seeds: int = Field(default=5, ge=3, le=60)
    seed_start: int = Field(default=1000, ge=1, le=999999)
    aggregation_method: Literal["dominant_bounded_residual", "probabilistic_union"] = (
        "dominant_bounded_residual"
    )
    missing_data_strategy: Literal[
        "conservative_midpoint", "penalize_unknown", "exclude_and_flag"
    ] = "conservative_midpoint"
    run_sync: bool = False

    @field_validator("algorithms")
    @classmethod
    def _validate_algorithms(cls, v: list[str]) -> list[str]:
        valid = [a for a in v if a in ALL_ALGORITHMS]
        if len(valid) < 2:
            raise ValueError("Select at least 2 valid prioritization algorithms.")
        return valid

    @field_validator("scenarios")
    @classmethod
    def _validate_scenarios(cls, v: list[str]) -> list[str]:
        valid = [s for s in v if s in SCENARIO_OPTIONS]
        if not valid:
            raise ValueError("Select at least 1 valid organization scenario.")
        return valid

    @field_validator("dataset_sizes")
    @classmethod
    def _validate_sizes(cls, v: list[int]) -> list[int]:
        cleaned = sorted({max(50, min(1000, int(sz))) for sz in v})
        if not cleaned:
            raise ValueError("Provide at least 1 dataset size.")
        return cleaned


class SensitivityRequest(BaseModel):
    scenario_slug: str = "enterprise"
    dataset_size: int = Field(default=300, ge=100, le=1000)
    budget_cad: float = Field(default=10000.0, ge=500.0, le=50000.0)
    num_seeds: int = Field(default=8, ge=3, le=30)
    seed_start: int = Field(default=1000, ge=1, le=999999)
    w_severity: float = Field(default=0.30, ge=0.0, le=1.0)
    w_criticality: float = Field(default=0.25, ge=0.0, le=1.0)
    w_sensitivity: float = Field(default=0.20, ge=0.0, le=1.0)
    w_exposure: float = Field(default=0.15, ge=0.0, le=1.0)
    w_control_gap: float = Field(default=0.10, ge=0.0, le=1.0)
    missing_data_strategy: Literal[
        "conservative_midpoint", "penalize_unknown", "exclude_and_flag"
    ] = "conservative_midpoint"
    aggregation_method: Literal["dominant_bounded_residual", "probabilistic_union"] = (
        "dominant_bounded_residual"
    )


def _execute_experiment_worker(
    run_id: int,
    session_factory: sessionmaker[Session],
    ctrl: _ActiveRunControl,
    config: dict[str, Any],
) -> None:
    """Execute the experimental matrix, respecting pause/cancel events and persisting results."""
    pols = [p for p in load_policies() if p.enabled]
    risk_cfg = RiskModelSettings(
        missing_data_strategy=config["missing_data_strategy"],
        aggregation_method=config["aggregation_method"],
    )

    trials: list[dict[str, Any]] = []
    checksums: dict[str, str] = {}
    final_status = "completed"

    try:
        for sc_slug in config["scenarios"]:
            for sz in config["dataset_sizes"]:
                for s_off in range(config["num_seeds"]):
                    while ctrl.pause_event.is_set() and not ctrl.cancel_event.is_set():
                        with ctrl.lock:
                            ctrl.status = "paused"
                        time.sleep(0.1)

                    if ctrl.cancel_event.is_set():
                        final_status = "cancelled"
                        break

                    with ctrl.lock:
                        ctrl.status = "running"
                        seed = int(config["seed_start"]) + s_off
                        ctrl.current_label = f"{sc_slug} · N={sz} · seed {seed}"

                    prep = prepare_synthetic_dataset(
                        scenario_slug=sc_slug,
                        dataset_size=sz,
                        seed=seed,
                        policies=pols,
                        risk_cfg=risk_cfg,
                    )
                    checksums[f"{sc_slug}:{sz}:{seed}"] = prep.checksum[:16]

                    for b_val in config["budgets"]:
                        if ctrl.cancel_event.is_set():
                            final_status = "cancelled"
                            break
                        if config["budget_mode"] == "normalized_pct":
                            b_cad = round(
                                prep.total_remediation_cost_cad * (float(b_val) / 100.0), 2
                            )
                            b_lbl = f"{int(b_val)}%"
                        else:
                            b_cad = float(b_val)
                            b_lbl = f"${int(b_cad):,}"

                        for alg in config["algorithms"]:
                            tr = evaluate_trial(
                                prep,
                                algorithm=alg,
                                budget_cad=b_cad,
                                budget_label=b_lbl,
                                measure_memory=True,
                            )
                            trials.append(tr)

                    with ctrl.lock:
                        ctrl.completed_steps += 1
                if final_status == "cancelled":
                    break
            if final_status == "cancelled":
                break

        stats_primary = compute_summary_and_paired_statistics(
            trials,
            metric="independent_impact_reduction",
        )
        stats_risk = compute_summary_and_paired_statistics(
            trials,
            metric="total_risk_reduction",
        )
        charts = build_research_charts(trials)
        elapsed_total = round(time.perf_counter() - ctrl.started_at, 2)

        with session_factory() as db:
            run_row = db.get(ExperimentRun, run_id)
            if run_row is not None:
                run_row.status = final_status
                # Persist slimmed trial payloads (without large UID lists) inside summary_json
                slim_trials = [
                    {k: v for k, v in t.items() if k != "selected_resource_uids"} for t in trials
                ]
                run_row.summary_json = {
                    "config": config,
                    "environment": get_runtime_environment_info(),
                    "dataset_checksums": checksums,
                    "total_trials": len(slim_trials),
                    "elapsed_seconds": elapsed_total,
                    "statistics": stats_primary,
                    "statistics_weighted_risk": stats_risk,
                    "charts": charts,
                    "trials": slim_trials,
                }
                db.add_all(
                    [
                        ExperimentTrial(
                            run_id=run_row.id,
                            seed=int(t["seed"]),
                            dataset_size=int(t["dataset_size"]),
                            budget_hours=float(t["budget_hours"]),
                            strategy=str(t["strategy"]),
                            total_risk_reduction=float(t["total_risk_reduction"]),
                            critical_resources_improved=int(
                                t["business_critical_resources_improved"]
                            ),
                            pii_exposure_reduced=float(t["pii_exposure_reduced"]),
                            graph_centrality_risk_reduced=float(t["graph_centrality_risk_reduced"]),
                            policy_coverage_delta=float(t["policy_coverage_improvement_pct"]),
                            effort_spent=float(t["engineering_hours_consumed"]),
                            remaining_high_risk=int(t["remaining_critical_findings"]),
                            runtime_ms=float(t["execution_time_ms"]),
                        )
                        for t in trials
                    ]
                )
                db.commit()
    except Exception as exc:  # noqa: BLE001 - capture failure cleanly in run status
        with session_factory() as db:
            run_row = db.get(ExperimentRun, run_id)
            if run_row is not None:
                run_row.status = "failed"
                run_row.summary_json = {
                    **(run_row.summary_json or {}),
                    "error": str(exc),
                }
                db.commit()
    finally:
        with _ACTIVE_LOCK:
            _ACTIVE_RUNS.pop(run_id, None)


def _format_run_list_item(row: ExperimentRun) -> dict[str, Any]:
    with _ACTIVE_LOCK:
        active = _ACTIVE_RUNS.get(row.id)
    summary = row.summary_json or {}
    cfg = summary.get("config", {})
    progress = (
        active.snapshot()
        if active
        else {
            "status": row.status,
            "completed_steps": 1,
            "total_steps": 1,
            "progress_pct": 100.0 if row.status == "completed" else 0.0,
            "elapsed_seconds": summary.get("elapsed_seconds", 0.0),
            "eta_seconds": 0.0,
            "current_label": row.status,
        }
    )
    return {
        "id": row.id,
        "experiment_uid": f"EXP-{row.id:04d}",
        "name": row.name,
        "status": progress["status"],
        "mode": cfg.get("mode", "quick"),
        "seed_start": row.seed_start,
        "num_seeds": row.num_seeds,
        "dataset_sizes": row.dataset_sizes_json,
        "budgets": row.budgets_json,
        "budget_mode": cfg.get("budget_mode", "fixed_cad"),
        "scenarios": cfg.get("scenarios", ["enterprise"]),
        "total_trials": summary.get("total_trials", 0),
        "elapsed_seconds": summary.get("elapsed_seconds", progress["elapsed_seconds"]),
        "progress": progress,
        "created_at": row.created_at.isoformat(),
    }


@router.get("/metadata", summary="Research question, hypotheses, algorithms & runtime environment")
def research_metadata(
    _principal: AuthPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    return {
        **RESEARCH_METADATA,
        "options": {
            "scenarios": list(SCENARIO_OPTIONS),
            "dataset_sizes": list(DATASET_SIZE_OPTIONS),
            "fixed_budgets_cad": list(FIXED_BUDGET_CAD_OPTIONS),
            "normalized_budgets_pct": list(NORMALIZED_BUDGET_PCT_OPTIONS),
        },
        "presets": {
            "quick": {
                "name": "Quick Interactive Study (5 seeds)",
                "mode": "quick",
                "scenarios": ["enterprise"],
                "dataset_sizes": [100, 300],
                "budget_mode": "fixed_cad",
                "budgets": [1000.0, 5000.0, 10000.0],
                "num_seeds": 5,
            },
            "full": {
                "name": "Full Research Matrix (30 seeds)",
                "mode": "full",
                "scenarios": ["startup", "enterprise"],
                "dataset_sizes": [100, 300, 500],
                "budget_mode": "fixed_cad",
                "budgets": [1000.0, 2500.0, 5000.0, 10000.0, 25000.0],
                "num_seeds": 30,
            },
        },
        "environment": get_runtime_environment_info(),
    }


@router.post("/pilot", summary="Run 3-seed pilot experiment and estimate Full Research Mode cost")
def research_pilot(
    payload: PilotRequest,
    _principal: AuthPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    return run_pilot_experiment(
        scenarios=[s for s in payload.scenarios if s in SCENARIO_OPTIONS] or ["enterprise"],
        dataset_sizes=payload.dataset_sizes,
        budget_mode=payload.budget_mode,
        budgets=payload.budgets,
        algorithms=[a for a in payload.algorithms if a in ALL_ALGORITHMS] or list(ALL_ALGORITHMS),
        full_num_seeds=payload.full_num_seeds,
        seed_start=payload.seed_start,
    )


@router.post("/runs", summary="Launch a Quick Mode or Full Research Mode experiment")
def launch_experiment(
    payload: LaunchExperimentRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    settings = get_settings()
    if settings.public_demo_mode and (
        payload.num_seeds > 10 or max(payload.dataset_sizes) > 300
    ):
        raise HTTPException(
            status_code=403,
            detail=(
                "Public demo mode restricts interactive experiments to <= 10 seeds and "
                "<= 300 resources to protect shared demo capacity. Run locally or via CLI "
                "for full 30-seed / 1,000-resource research matrices."
            ),
        )
    config = {
        "mode": payload.mode,
        "scenarios": payload.scenarios,
        "dataset_sizes": payload.dataset_sizes,
        "budget_mode": payload.budget_mode,
        "budgets": payload.budgets,
        "algorithms": payload.algorithms,
        "num_seeds": payload.num_seeds,
        "seed_start": payload.seed_start,
        "aggregation_method": payload.aggregation_method,
        "missing_data_strategy": payload.missing_data_strategy,
    }
    run_row = ExperimentRun(
        name=payload.name.strip(),
        seed_start=payload.seed_start,
        num_seeds=payload.num_seeds,
        dataset_sizes_json=payload.dataset_sizes,
        budgets_json=payload.budgets,
        weights_json={
            "w_severity": 0.30,
            "w_criticality": 0.25,
            "w_sensitivity": 0.20,
            "w_exposure": 0.15,
            "w_control_gap": 0.10,
        },
        aggregation_method=payload.aggregation_method,
        status="running",
        summary_json={"config": config, "environment": get_runtime_environment_info()},
    )
    db.add(run_row)
    db.flush()

    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="research.experiment_started",
        entity_type="experiment_run",
        entity_id=f"EXP-{run_row.id:04d}",
        summary=(
            f"Launched {payload.mode} research experiment '{run_row.name}' "
            f"({payload.num_seeds} seeds)"
        ),
        details={
            "mode": payload.mode,
            "num_seeds": payload.num_seeds,
            "dataset_sizes": payload.dataset_sizes,
            "scenarios": payload.scenarios,
        },
    )
    db.commit()
    db.refresh(run_row)

    total_steps = len(payload.scenarios) * len(payload.dataset_sizes) * payload.num_seeds
    ctrl = _ActiveRunControl(total_steps=total_steps)
    with _ACTIVE_LOCK:
        _ACTIVE_RUNS[run_row.id] = ctrl

    session_factory = sessionmaker(bind=db.get_bind(), autoflush=False, autocommit=False)
    if payload.run_sync:
        _execute_experiment_worker(run_row.id, session_factory, ctrl, config)
        db.expire_all()
        refreshed = db.get(ExperimentRun, run_row.id)
        return _format_run_list_item(refreshed or run_row)

    worker = threading.Thread(
        target=_execute_experiment_worker,
        args=(run_row.id, session_factory, ctrl, config),
        daemon=True,
    )
    worker.start()
    return _format_run_list_item(run_row)


@router.get("/runs", summary="List research experiment history")
def list_experiment_runs(
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    rows = list(
        db.scalars(
            select(ExperimentRun)
            .order_by(ExperimentRun.created_at.desc(), ExperimentRun.id.desc())
            .limit(40)
        ).all()
    )
    return [_format_run_list_item(r) for r in rows]


@router.get("/runs/{run_id}", summary="Get experiment progress, statistics, and 8 chart datasets")
def get_experiment_run(
    run_id: int,
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    row = db.get(ExperimentRun, run_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Experiment run not found.")

    base = _format_run_list_item(row)
    summary = row.summary_json or {}
    return {
        **base,
        "config": summary.get("config", {}),
        "environment": summary.get("environment", get_runtime_environment_info()),
        "dataset_checksums": summary.get("dataset_checksums", {}),
        "statistics": summary.get("statistics", {}),
        "statistics_weighted_risk": summary.get("statistics_weighted_risk", {}),
        "charts": summary.get("charts", {}),
        "trials_preview": (summary.get("trials") or [])[:150],
    }


@router.post("/runs/{run_id}/pause", summary="Pause a running experiment safely")
def pause_experiment(
    run_id: int,
    _principal: AuthPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    with _ACTIVE_LOCK:
        ctrl = _ACTIVE_RUNS.get(run_id)
    if ctrl is None:
        raise HTTPException(status_code=404, detail="No active running experiment with that ID.")
    ctrl.pause_event.set()
    with ctrl.lock:
        ctrl.status = "paused"
    return ctrl.snapshot()


@router.post("/runs/{run_id}/resume", summary="Resume a paused experiment")
def resume_experiment(
    run_id: int,
    _principal: AuthPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    with _ACTIVE_LOCK:
        ctrl = _ACTIVE_RUNS.get(run_id)
    if ctrl is None:
        raise HTTPException(status_code=404, detail="No active paused experiment with that ID.")
    ctrl.pause_event.clear()
    with ctrl.lock:
        ctrl.status = "running"
    return ctrl.snapshot()


@router.post("/runs/{run_id}/cancel", summary="Cancel a running or paused experiment safely")
def cancel_experiment(
    run_id: int,
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    with _ACTIVE_LOCK:
        ctrl = _ACTIVE_RUNS.get(run_id)
    if ctrl is not None:
        ctrl.cancel_event.set()
        ctrl.pause_event.clear()
        with ctrl.lock:
            ctrl.status = "cancelled"
        return ctrl.snapshot()

    row = db.get(ExperimentRun, run_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Experiment run not found.")
    if row.status in {"running", "paused"}:
        row.status = "cancelled"
        db.commit()
    return {"status": row.status, "progress_pct": 0.0}


@router.post("/runs/{run_id}/repeat", summary="Repeat a previous experiment with identical config")
def repeat_experiment(
    run_id: int,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    orig = db.get(ExperimentRun, run_id)
    if orig is None:
        raise HTTPException(status_code=404, detail="Experiment run not found.")
    cfg = (orig.summary_json or {}).get("config", {})
    req = LaunchExperimentRequest(
        name=f"{orig.name} (Repeat)"[:140],
        mode=cfg.get("mode", "quick"),
        scenarios=cfg.get("scenarios", ["enterprise"]),
        dataset_sizes=cfg.get("dataset_sizes", orig.dataset_sizes_json or [100, 300]),
        budget_mode=cfg.get("budget_mode", "fixed_cad"),
        budgets=cfg.get("budgets", orig.budgets_json or [5000.0]),
        algorithms=cfg.get("algorithms", list(ALL_ALGORITHMS)),
        num_seeds=orig.num_seeds,
        seed_start=orig.seed_start,
        aggregation_method=cfg.get("aggregation_method", orig.aggregation_method),
        missing_data_strategy=cfg.get("missing_data_strategy", "conservative_midpoint"),
    )
    return launch_experiment(req, principal, db)


@router.get("/compare", summary="Compare two completed research experiments side by side")
def compare_experiments(
    run_a: int = Query(...),
    run_b: int = Query(...),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    a = db.get(ExperimentRun, run_a)
    b = db.get(ExperimentRun, run_b)
    if a is None or b is None:
        raise HTTPException(status_code=404, detail="One or both experiment runs were not found.")

    a_desc = {
        d["strategy"]: d
        for d in ((a.summary_json or {}).get("statistics", {}).get("descriptive") or [])
    }
    b_desc = {
        d["strategy"]: d
        for d in ((b.summary_json or {}).get("statistics", {}).get("descriptive") or [])
    }
    rows = []
    for alg in ALL_ALGORITHMS:
        if alg in a_desc or alg in b_desc:
            da = a_desc.get(alg, {})
            db_m = b_desc.get(alg, {})
            rows.append(
                {
                    "strategy": alg,
                    "run_a_mean": da.get("mean", 0.0),
                    "run_b_mean": db_m.get("mean", 0.0),
                    "delta": round(float(db_m.get("mean", 0.0)) - float(da.get("mean", 0.0)), 3),
                    "run_a_runtime_ms": da.get("avg_runtime_ms", 0.0),
                    "run_b_runtime_ms": db_m.get("avg_runtime_ms", 0.0),
                }
            )
    return {
        "run_a": _format_run_list_item(a),
        "run_b": _format_run_list_item(b),
        "comparison": rows,
    }


@router.post(
    "/sensitivity", summary="Run 5-weight, missing-data, and aggregation sensitivity analysis"
)
def sensitivity_analysis(
    payload: SensitivityRequest,
    _principal: AuthPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    weights = {
        "w_severity": payload.w_severity,
        "w_criticality": payload.w_criticality,
        "w_sensitivity": payload.w_sensitivity,
        "w_exposure": payload.w_exposure,
        "w_control_gap": payload.w_control_gap,
    }
    try:
        return run_sensitivity_analysis(
            scenario_slug=payload.scenario_slug,
            dataset_size=payload.dataset_size,
            budget_cad=payload.budget_cad,
            num_seeds=payload.num_seeds,
            seed_start=payload.seed_start,
            custom_weights=weights,
            missing_data_strategy=payload.missing_data_strategy,
            aggregation_method=payload.aggregation_method,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get(
    "/runs/{run_id}/export", summary="Export raw CSV, summary CSV, config JSON, or PDF report"
)
def export_experiment(
    run_id: int,
    kind: Literal["raw_csv", "summary_csv", "config_json", "report_pdf"] = Query(default="raw_csv"),
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> Response:
    row = db.get(ExperimentRun, run_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Experiment run not found.")

    summary = row.summary_json or {}
    slug = f"obscura-exp-{row.id:04d}"

    record_audit_event(
        db,
        actor_username=principal.username,
        actor_role=principal.role,
        event_type="report.research_exported",
        entity_type="experiment_run",
        entity_id=f"EXP-{row.id:04d}",
        summary=f"Exported research artifact ({kind}) for EXP-{row.id:04d}",
        details={"run_id": row.id, "kind": kind},
    )
    db.commit()

    if kind == "config_json":
        payload = {
            "experiment_uid": f"EXP-{row.id:04d}",
            "name": row.name,
            "status": row.status,
            "created_at": row.created_at.isoformat(),
            "config": summary.get("config", {}),
            "environment": summary.get("environment", {}),
            "dataset_checksums": summary.get("dataset_checksums", {}),
        }
        return Response(
            content=json.dumps(payload, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{slug}-config.json"'},
        )

    if kind == "raw_csv":
        trials = summary.get("trials") or []
        buf = io.StringIO()
        writer = csv.writer(buf)
        headers = [
            "scenario_slug",
            "dataset_size",
            "seed",
            "dataset_checksum",
            "budget_label",
            "budget_cad",
            "strategy",
            "independent_impact_reduction",
            "total_risk_reduction",
            "remaining_critical_findings",
            "business_critical_resources_improved",
            "policy_coverage_improvement_pct",
            "budget_utilization_pct",
            "remediation_efficiency",
            "remaining_risk_index",
            "engineering_hours_consumed",
            "execution_time_ms",
            "peak_memory_kb",
        ]
        writer.writerow(headers)
        for tr in trials:
            writer.writerow(sanitize_csv_row([tr.get(h, "") for h in headers]))
        buf.seek(0)
        return StreamingResponse(
            iter([buf.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{slug}-raw-trials.csv"'},
        )

    if kind == "summary_csv":
        desc = (summary.get("statistics") or {}).get("descriptive") or []
        paired = (summary.get("statistics") or {}).get("paired_comparisons") or []
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            ["SECTION", "Descriptive Statistics (Primary Metric: Independent Impact Reduction)"]
        )
        writer.writerow(
            [
                "strategy",
                "n",
                "mean",
                "median",
                "std",
                "min",
                "q1",
                "q3",
                "max",
                "iqr",
                "ci95_low",
                "ci95_high",
                "avg_runtime_ms",
                "avg_memory_kb",
            ]
        )
        for d in desc:
            writer.writerow(
                [
                    d["strategy"],
                    d["n"],
                    d["mean"],
                    d["median"],
                    d["std"],
                    d["min"],
                    d["q1"],
                    d["q3"],
                    d["max"],
                    d["iqr"],
                    d["ci95_low"],
                    d["ci95_high"],
                    d["avg_runtime_ms"],
                    d["avg_memory_kb"],
                ]
            )
        writer.writerow([])
        writer.writerow(["SECTION", "Paired Hypothesis Tests vs. Severity-First (Holm-Bonferroni)"])
        writer.writerow(
            [
                "strategy",
                "n_pairs",
                "mean_diff",
                "pct_improvement",
                "shapiro_p",
                "selected_test",
                "raw_p",
                "p_adjusted_holm",
                "cohens_dz",
                "rank_biserial_r",
            ]
        )
        for c in paired:
            writer.writerow(
                [
                    c["strategy"],
                    c["n_pairs"],
                    c["mean_difference"],
                    c["pct_improvement"],
                    c["shapiro_wilk_p"],
                    c["selected_test"],
                    c["raw_p_value"],
                    c["p_adjusted_holm"],
                    c["cohens_dz"],
                    c["rank_biserial_r"],
                ]
            )
        buf.seek(0)
        return StreamingResponse(
            iter([buf.getvalue()]),
            media_type="text/csv",
            headers={
                "Content-Disposition": f'attachment; filename="{slug}-statistical-summary.csv"'
            },
        )

    # report_pdf
    full_payload = {
        "id": row.id,
        "name": row.name,
        "status": row.status,
        "seed_start": row.seed_start,
        "num_seeds": row.num_seeds,
        "config": summary.get("config", {}),
        "environment": summary.get("environment", get_runtime_environment_info()),
        "statistics": summary.get("statistics", {}),
    }
    pdf_bytes = render_research_experiment_pdf(full_payload)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{slug}-report.pdf"'},
    )
