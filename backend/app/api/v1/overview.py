from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import AuthPrincipal, get_current_principal
from app.db.models import (
    CloudResource,
    Finding,
    IAMIdentity,
    Policy,
    PolicyEvaluation,
    PostureHistory,
    RiskModelConfig,
    Scenario,
)
from app.db.session import get_db
from app.engines.pipeline import resolve_scenario
from app.engines.risk_engine import aggregate_resource_risk, calculate_posture_score

router = APIRouter(prefix="/overview", tags=["Security Overview"])


class SeverityCounts(BaseModel):
    critical: int
    high: int
    medium: int
    low: int
    total_open: int


class ProviderSummary(BaseModel):
    provider: str
    resource_count: int
    open_findings: int
    avg_risk_score: float


class HistoryPoint(BaseModel):
    date: str
    posture_score: float
    overall_risk_score: float
    compliance_pct: float
    open_critical: int


class PriorityFindingItem(BaseModel):
    id: int
    policy_code: str
    title: str
    category: str
    severity: str
    status: str
    risk_score: float
    risk_tier: str
    effort_hours: float
    resource_uid: str
    resource_name: str
    resource_type: str
    provider: str
    region: str
    environment: str
    owner: str | None
    business_criticality: str
    data_sensitivity: str
    exposure_level: str
    remediation_guidance: str
    notes: str | None
    factor_breakdown: dict[str, Any]


class OverviewResponse(BaseModel):
    scenario_slug: str
    scenario_name: str
    scenario_seed: int
    environment_filter: str
    provider_filter: str
    posture_score: float
    overall_risk_score: float
    posture_delta_30d: float
    total_resources: int
    policy_compliance_pct: float
    encryption_coverage_pct: float
    mfa_coverage_pct: float
    resolved_findings: int
    unknown_evaluations: int
    aggregation_method: str
    missing_data_strategy: str
    severity_counts: SeverityCounts
    provider_summaries: list[ProviderSummary]
    history: list[HistoryPoint]
    priority_findings: list[PriorityFindingItem]
    simulated_disclaimer: str


class QuickSimulationRequest(BaseModel):
    scenario: str | None = None
    environment: str = "all"
    provider: str = "all"
    enable_encryption: bool = True
    enable_mfa: bool = True
    restrict_public_exposure: bool = True
    enable_logging: bool = False


class QuickSimulationMetrics(BaseModel):
    posture_score: float
    overall_risk_score: float
    open_findings: int
    critical_findings: int
    encryption_coverage_pct: float
    mfa_coverage_pct: float


class QuickSimulationResponse(BaseModel):
    scenario_slug: str
    current: QuickSimulationMetrics
    simulated: QuickSimulationMetrics
    posture_gain: float
    affected_resources: int
    estimated_effort_hours: float
    controls_applied: list[str]
    non_mutating_notice: str


def _resolve_active_scenario(db: Session, scenario_slug: str | None = None) -> Scenario:
    scenario = resolve_scenario(db, scenario_slug)
    if scenario is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No matching synthetic scenario configured.",
        )
    return scenario


@router.get("", response_model=OverviewResponse, summary="Dynamic multi-cloud security overview")
def get_overview(
    scenario_slug: str | None = Query(default=None, alias="scenario"),
    environment: str = Query(default="all", pattern="^(all|prod|test|dev)$"),
    provider: str = Query(default="all", pattern="^(all|aws|azure|gcp)$"),
    severity: str = Query(default="all", pattern="^(all|critical|high|medium|low)$"),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> OverviewResponse:
    scenario = _resolve_active_scenario(db, scenario_slug)
    config = db.scalar(select(RiskModelConfig).where(RiskModelConfig.is_active.is_(True)))
    agg_method = config.aggregation_method if config else "dominant_bounded_residual"
    alpha = config.residual_alpha if config else 0.15
    missing_strategy = config.missing_data_strategy if config else "conservative_midpoint"

    # Filtered resources
    res_stmt = select(CloudResource).where(CloudResource.scenario_id == scenario.id)
    if environment != "all":
        res_stmt = res_stmt.where(CloudResource.environment == environment)
    if provider != "all":
        res_stmt = res_stmt.where(CloudResource.provider == provider)
    resources = list(db.scalars(res_stmt).all())
    resource_by_id = {r.id: r for r in resources}
    resource_ids = set(resource_by_id.keys())

    # Findings for filtered resources
    all_findings = list(
        db.scalars(select(Finding).where(Finding.scenario_id == scenario.id)).all()
    )
    filtered_findings = [f for f in all_findings if f.resource_id in resource_ids]
    open_findings = [f for f in filtered_findings if f.status != "resolved"]
    resolved_findings = [f for f in filtered_findings if f.status == "resolved"]

    # Dynamic resource-level risk recalculation using current RiskModelConfig
    findings_by_resource: dict[int, list[float]] = {rid: [] for rid in resource_ids}
    for f in open_findings:
        findings_by_resource[f.resource_id].append(f.risk_score)

    res_risks = {
        r.resource_uid: aggregate_resource_risk(
            findings_by_resource[r.id],
            method=agg_method,
            alpha=alpha,
        )
        for r in resources
    }
    crit_map = {r.resource_uid: r.business_criticality for r in resources}
    posture_score, avg_risk = calculate_posture_score(res_risks, crit_map)

    # Policy compliance & unknown count
    evals = [
        ev
        for ev in db.scalars(
            select(PolicyEvaluation).where(PolicyEvaluation.scenario_id == scenario.id)
        ).all()
        if ev.resource_id in resource_ids
    ]
    applicable_evals = [ev for ev in evals if ev.outcome != "not_applicable"]
    passed_evals = [ev for ev in applicable_evals if ev.outcome == "pass"]
    unknown_evals = [ev for ev in applicable_evals if ev.outcome == "unknown"]
    compliance_pct = (
        round((len(passed_evals) / len(applicable_evals)) * 100.0, 1)
        if applicable_evals
        else 100.0
    )

    # Encryption coverage (known resources with encryption_at_rest == True)
    enc_candidates = [
        r
        for r in resources
        if r.resource_type in {"storage_bucket", "managed_database", "backup_resource"}
    ]
    enc_enabled = [r for r in enc_candidates if r.encryption_at_rest is True]
    encryption_pct = (
        round((len(enc_enabled) / len(enc_candidates)) * 100.0, 1) if enc_candidates else 100.0
    )

    # IAM MFA coverage
    iam_stmt = select(IAMIdentity).where(IAMIdentity.scenario_id == scenario.id)
    if environment != "all":
        iam_stmt = iam_stmt.where(IAMIdentity.environment == environment)
    if provider != "all":
        iam_stmt = iam_stmt.where(IAMIdentity.provider == provider)
    identities = list(db.scalars(iam_stmt).all())
    mfa_enabled = [i for i in identities if i.mfa_enabled is True]
    mfa_pct = round((len(mfa_enabled) / len(identities)) * 100.0, 1) if identities else 100.0

    # Severity counts
    sev_counts = SeverityCounts(
        critical=sum(1 for f in open_findings if f.severity == "critical"),
        high=sum(1 for f in open_findings if f.severity == "high"),
        medium=sum(1 for f in open_findings if f.severity == "medium"),
        low=sum(1 for f in open_findings if f.severity == "low"),
        total_open=len(open_findings),
    )

    # Provider summaries
    provider_summaries: list[ProviderSummary] = []
    for prov in ("aws", "azure", "gcp"):
        prov_res = [r for r in resources if r.provider == prov]
        prov_ids = {r.id for r in prov_res}
        prov_open = sum(1 for f in open_findings if f.resource_id in prov_ids)
        prov_avg = (
            round(sum(res_risks[r.resource_uid] for r in prov_res) / len(prov_res), 1)
            if prov_res
            else 0.0
        )
        provider_summaries.append(
            ProviderSummary(
                provider=prov,
                resource_count=len(prov_res),
                open_findings=prov_open,
                avg_risk_score=prov_avg,
            )
        )

    # Last 30 days of historical posture trend for Overview hero chart
    hist_rows = list(
        db.scalars(
            select(PostureHistory)
            .where(PostureHistory.scenario_id == scenario.id)
            .order_by(PostureHistory.snapshot_date.asc())
        ).all()
    )[-30:]
    anchor_shift = posture_score - (hist_rows[-1].posture_score if hist_rows else posture_score)
    history = [
        HistoryPoint(
            date=row.snapshot_date.strftime("%b %d"),
            posture_score=round(max(0.0, min(100.0, row.posture_score + anchor_shift)), 1),
            overall_risk_score=round(
                max(0.0, min(100.0, 100.0 - (row.posture_score + anchor_shift))),
                1,
            ),
            compliance_pct=row.compliance_pct,
            open_critical=row.critical_findings,
        )
        for row in hist_rows
    ]
    posture_delta_30d = (
        round(history[-1].posture_score - history[0].posture_score, 1)
        if len(history) >= 2
        else 0.0
    )

    # Priority findings table (top 12 deduplicated open findings by risk_score)
    policies_by_id = {p.id: p for p in db.scalars(select(Policy)).all()}
    ranked_open = sorted(
        [f for f in open_findings if severity == "all" or f.severity == severity],
        key=lambda item: (-item.risk_score, item.id),
    )[:12]

    priority_items: list[PriorityFindingItem] = []
    for f in ranked_open:
        res = resource_by_id[f.resource_id]
        pol = policies_by_id.get(f.policy_id)
        priority_items.append(
            PriorityFindingItem(
                id=f.id,
                policy_code=pol.policy_code if pol else "OBS-POL",
                title=f.title,
                category=f.category,
                severity=f.severity,
                status=f.status,
                risk_score=f.risk_score,
                risk_tier=f.risk_tier,
                effort_hours=f.effort_hours,
                resource_uid=res.resource_uid,
                resource_name=res.name,
                resource_type=res.resource_type,
                provider=res.provider,
                region=res.region,
                environment=res.environment,
                owner=res.owner,
                business_criticality=res.business_criticality,
                data_sensitivity=res.data_sensitivity,
                exposure_level=res.exposure_level,
                remediation_guidance=pol.remediation_guidance if pol else "Review control state.",
                notes=f.notes,
                factor_breakdown=f.factor_breakdown_json,
            )
        )

    return OverviewResponse(
        scenario_slug=scenario.slug,
        scenario_name=scenario.name,
        scenario_seed=scenario.seed,
        environment_filter=environment,
        provider_filter=provider,
        posture_score=posture_score,
        overall_risk_score=avg_risk,
        posture_delta_30d=posture_delta_30d,
        total_resources=len(resources),
        policy_compliance_pct=compliance_pct,
        encryption_coverage_pct=encryption_pct,
        mfa_coverage_pct=mfa_pct,
        resolved_findings=len(resolved_findings),
        unknown_evaluations=len(unknown_evals),
        aggregation_method=agg_method,
        missing_data_strategy=missing_strategy,
        severity_counts=sev_counts,
        provider_summaries=provider_summaries,
        history=history,
        priority_findings=priority_items,
        simulated_disclaimer=(
            "Simulated multi-cloud dataset — all metrics are dynamically computed "
            "from synthetic resources using OBSCURA's experimental weighted risk model."
        ),
    )


@router.post(
    "/quick-simulation",
    response_model=QuickSimulationResponse,
    summary="Non-mutating quick What-If posture simulation",
)
def run_quick_simulation(
    payload: QuickSimulationRequest,
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> QuickSimulationResponse:
    scenario = _resolve_active_scenario(db, payload.scenario)
    config = db.scalar(select(RiskModelConfig).where(RiskModelConfig.is_active.is_(True)))
    agg_method = config.aggregation_method if config else "dominant_bounded_residual"
    alpha = config.residual_alpha if config else 0.15

    res_stmt = select(CloudResource).where(CloudResource.scenario_id == scenario.id)
    if payload.environment != "all":
        res_stmt = res_stmt.where(CloudResource.environment == payload.environment)
    if payload.provider != "all":
        res_stmt = res_stmt.where(CloudResource.provider == payload.provider)
    resources = list(db.scalars(res_stmt).all())
    resource_ids = {r.id for r in resources}

    open_findings = [
        f
        for f in db.scalars(
            select(Finding).where(Finding.scenario_id == scenario.id, Finding.status != "resolved")
        ).all()
        if f.resource_id in resource_ids
    ]

    # Current state calculation
    cur_map: dict[int, list[float]] = {rid: [] for rid in resource_ids}
    for f in open_findings:
        cur_map[f.resource_id].append(f.risk_score)
    cur_risks = {
        r.resource_uid: aggregate_resource_risk(cur_map[r.id], method=agg_method, alpha=alpha)
        for r in resources
    }
    crit_map = {r.resource_uid: r.business_criticality for r in resources}
    cur_posture, cur_avg_risk = calculate_posture_score(cur_risks, crit_map)

    enc_candidates = [
        r
        for r in resources
        if r.resource_type in {"storage_bucket", "managed_database", "backup_resource"}
    ]
    cur_enc_pct = (
        round(
            (sum(1 for r in enc_candidates if r.encryption_at_rest is True) / len(enc_candidates))
            * 100.0,
            1,
        )
        if enc_candidates
        else 100.0
    )

    iam_stmt = select(IAMIdentity).where(IAMIdentity.scenario_id == scenario.id)
    if payload.environment != "all":
        iam_stmt = iam_stmt.where(IAMIdentity.environment == payload.environment)
    if payload.provider != "all":
        iam_stmt = iam_stmt.where(IAMIdentity.provider == payload.provider)
    identities = list(db.scalars(iam_stmt).all())
    cur_mfa_pct = (
        round((sum(1 for i in identities if i.mfa_enabled is True) / len(identities)) * 100.0, 1)
        if identities
        else 100.0
    )

    # Non-mutating simulated filtering (idempotent control categories)
    resolved_categories: set[str] = set()
    controls_applied: list[str] = []
    if payload.enable_encryption:
        resolved_categories.add("encryption")
        controls_applied.append("Enforce Encryption at Rest & Transit")
    if payload.restrict_public_exposure:
        resolved_categories.add("least_privilege")
        controls_applied.append("Enforce Least Privilege & Restrict Confidential Public Exposure")
    if payload.enable_logging:
        resolved_categories.add("logging")
        controls_applied.append("Enable Centralized Audit Logging")
    if payload.enable_mfa:
        controls_applied.append("Enforce MFA Across Fictional Identities")

    sim_open: list[Finding] = []
    affected_resource_ids: set[int] = set()
    effort_hours = 0.0
    for f in open_findings:
        if f.category in resolved_categories:
            affected_resource_ids.add(f.resource_id)
            effort_hours += f.effort_hours
        else:
            sim_open.append(f)

    if payload.enable_mfa:
        missing_mfa = sum(1 for i in identities if not i.mfa_enabled)
        effort_hours += missing_mfa * 0.5

    sim_map: dict[int, list[float]] = {rid: [] for rid in resource_ids}
    for f in sim_open:
        sim_map[f.resource_id].append(f.risk_score)
    sim_risks = {
        r.resource_uid: aggregate_resource_risk(sim_map[r.id], method=agg_method, alpha=alpha)
        for r in resources
    }
    sim_posture, sim_avg_risk = calculate_posture_score(sim_risks, crit_map)

    sim_enc_pct = 100.0 if payload.enable_encryption else cur_enc_pct
    sim_mfa_pct = 100.0 if payload.enable_mfa else cur_mfa_pct

    return QuickSimulationResponse(
        scenario_slug=scenario.slug,
        current=QuickSimulationMetrics(
            posture_score=cur_posture,
            overall_risk_score=cur_avg_risk,
            open_findings=len(open_findings),
            critical_findings=sum(1 for f in open_findings if f.severity == "critical"),
            encryption_coverage_pct=cur_enc_pct,
            mfa_coverage_pct=cur_mfa_pct,
        ),
        simulated=QuickSimulationMetrics(
            posture_score=sim_posture,
            overall_risk_score=sim_avg_risk,
            open_findings=len(sim_open),
            critical_findings=sum(1 for f in sim_open if f.severity == "critical"),
            encryption_coverage_pct=sim_enc_pct,
            mfa_coverage_pct=sim_mfa_pct,
        ),
        posture_gain=round(sim_posture - cur_posture, 1),
        affected_resources=len(affected_resource_ids),
        estimated_effort_hours=round(effort_hours, 1),
        controls_applied=controls_applied,
        non_mutating_notice=(
            "Simulated in memory without modifying the stored dataset. "
            "Effort estimates and posture projections are synthetic."
        ),
    )
