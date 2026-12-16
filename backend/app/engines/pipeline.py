from __future__ import annotations

import random
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.db.models import (
    CloudResource,
    Finding,
    IAMIdentity,
    Policy,
    PolicyEvaluation,
    PostureHistory,
    PrivacyAsset,
    ResourceRelationship,
    RiskModelConfig,
    Scenario,
)
from app.engines.policy_engine import (
    PolicyDefinition,
    evaluate_policy,
    load_policies,
)
from app.engines.risk_engine import (
    RiskModelSettings,
    aggregate_resource_risk,
    calculate_finding_risk,
    calculate_posture_score,
)
from app.engines.synthetic_generator import (
    generate_posture_history,
    generate_synthetic_environment,
)


def risk_settings_from_orm(config: RiskModelConfig | None) -> RiskModelSettings:
    if config is None:
        return RiskModelSettings()
    return RiskModelSettings(
        w_severity=config.w_severity,
        w_criticality=config.w_criticality,
        w_sensitivity=config.w_sensitivity,
        w_exposure=config.w_exposure,
        w_control_gap=config.w_control_gap,
        missing_data_strategy=config.missing_data_strategy,  # type: ignore[arg-type]
        aggregation_method=config.aggregation_method,  # type: ignore[arg-type]
        residual_alpha=config.residual_alpha,
    )


def sync_policies_from_catalog(db: Session) -> list[Policy]:
    """Load schema-validated YAML policies and synchronize them into the policies table."""
    catalog = load_policies()
    existing_by_code = {p.policy_code: p for p in db.scalars(select(Policy)).all()}
    catalog_codes = {p.policy_code for p in catalog}

    # Remove stale preview-only policies not present in the authoritative YAML catalog
    for code, pol in list(existing_by_code.items()):
        if code not in catalog_codes:
            db.delete(pol)
            existing_by_code.pop(code, None)

    for pdef in catalog:
        existing = existing_by_code.get(pdef.policy_code)
        if existing is None:
            pol = Policy(
                policy_code=pdef.policy_code,
                title=pdef.title,
                description=pdef.description,
                category=pdef.category,
                severity=pdef.severity,
                applicability_json=pdef.applicability,
                expected_state_json=pdef.expected_state,
                remediation_guidance=pdef.remediation_guidance,
                effort_hours=pdef.effort_hours,
                control_refs_json=pdef.control_refs,
                enabled=pdef.enabled,
                version=pdef.version,
            )
            db.add(pol)
            existing_by_code[pdef.policy_code] = pol
        else:
            existing.title = pdef.title
            existing.description = pdef.description
            existing.category = pdef.category
            existing.severity = pdef.severity
            existing.applicability_json = pdef.applicability
            existing.expected_state_json = pdef.expected_state
            existing.remediation_guidance = pdef.remediation_guidance
            existing.effort_hours = pdef.effort_hours
            existing.control_refs_json = pdef.control_refs
            existing.version = pdef.version

    db.flush()
    return list(db.scalars(select(Policy).order_by(Policy.policy_code.asc())).all())


def _policy_orm_to_def(pol: Policy) -> PolicyDefinition:
    return PolicyDefinition(
        policy_code=pol.policy_code,
        title=pol.title,
        description=pol.description,
        category=pol.category,
        severity=pol.severity,
        applicability=pol.applicability_json,
        expected_state=pol.expected_state_json,
        remediation_guidance=pol.remediation_guidance,
        effort_hours=pol.effort_hours,
        control_refs=pol.control_refs_json,
        enabled=pol.enabled,
        version=pol.version,
    )


def _resource_orm_to_dict(res: CloudResource) -> dict[str, Any]:
    return {
        "resource_uid": res.resource_uid,
        "name": res.name,
        "provider": res.provider,
        "resource_type": res.resource_type,
        "region": res.region,
        "environment": res.environment,
        "owner": res.owner,
        "business_criticality": res.business_criticality,
        "data_sensitivity": res.data_sensitivity,
        "exposure_level": res.exposure_level,
        "encryption_at_rest": res.encryption_at_rest,
        "encryption_in_transit": res.encryption_in_transit,
        "logging_enabled": res.logging_enabled,
        "backup_enabled": res.backup_enabled,
        "retention_days": res.retention_days,
        "data_classified": res.data_classified,
        "attributes_json": res.attributes_json,
    }


def resolve_scenario(db: Session, scenario_slug: str | None = None) -> Scenario | None:
    """Resolve a requested scenario slug or fall back to the active scenario, ensuring seeded."""
    if scenario_slug:
        scenario = db.scalar(select(Scenario).where(Scenario.slug == scenario_slug))
    else:
        scenario = db.scalar(select(Scenario).where(Scenario.is_active.is_(True)))
    if scenario is None:
        return None
    ensure_scenario_seeded(db, scenario)
    db.commit()
    return scenario


def ensure_scenario_seeded(
    db: Session,
    scenario: Scenario,
    *,
    force_reseed: bool = False,
) -> None:
    """
    Ensure a scenario has the full Phase 2 synthetic multi-cloud dataset (300-540 resources),
    all 28 YAML policies synced, evaluations materialized, and risk scores computed.
    """
    policies = sync_policies_from_catalog(db)
    existing_res_count = int(
        db.scalar(
            select(func.count(CloudResource.id)).where(CloudResource.scenario_id == scenario.id)
        )
        or 0
    )

    if not force_reseed and existing_res_count >= scenario.target_resource_count:
        return

    # Clear existing scenario data cleanly before deterministic rebuild
    for model_cls in (
        Finding,
        PolicyEvaluation,
        PostureHistory,
        PrivacyAsset,
        IAMIdentity,
        ResourceRelationship,
        CloudResource,
    ):
        db.execute(delete(model_cls).where(model_cls.scenario_id == scenario.id))
    db.flush()

    env = generate_synthetic_environment(
        scenario.slug,
        seed=scenario.seed,
        target_resource_count=scenario.target_resource_count,
    )

    # 1. Insert synthetic cloud resources
    orm_resources: list[CloudResource] = []
    for r in env.resources:
        orm_resources.append(
            CloudResource(
                scenario_id=scenario.id,
                resource_uid=r["resource_uid"],
                name=r["name"],
                provider=r["provider"],
                resource_type=r["resource_type"],
                region=r["region"],
                environment=r["environment"],
                owner=r["owner"],
                business_criticality=r["business_criticality"],
                data_sensitivity=r["data_sensitivity"],
                exposure_level=r["exposure_level"],
                encryption_at_rest=r["encryption_at_rest"],
                encryption_in_transit=r["encryption_in_transit"],
                logging_enabled=r["logging_enabled"],
                backup_enabled=r["backup_enabled"],
                retention_days=r["retention_days"],
                data_classified=r["data_classified"],
                attributes_json=r["attributes_json"],
                risk_score=0.0,
                created_at=r["created_at"],
            )
        )
    db.add_all(orm_resources)
    db.flush()

    uid_to_res = {r.resource_uid: r for r in orm_resources}

    # 2. Insert topology relationships
    db.add_all(
        [
            ResourceRelationship(
                scenario_id=scenario.id,
                source_resource_id=uid_to_res[edge["source_uid"]].id,
                target_resource_id=uid_to_res[edge["target_uid"]].id,
                relationship_type=edge["relationship_type"],
                metadata_json=edge["metadata_json"],
            )
            for edge in env.relationships
            if edge["source_uid"] in uid_to_res and edge["target_uid"] in uid_to_res
        ]
    )

    # 3. Insert fictional IAM identities
    db.add_all(
        [
            IAMIdentity(
                scenario_id=scenario.id,
                identity_uid=ident["identity_uid"],
                name=ident["name"],
                identity_type=ident["identity_type"],
                provider=ident["provider"],
                environment=ident["environment"],
                mfa_enabled=ident["mfa_enabled"],
                status=ident["status"],
                last_activity_at=ident["last_activity_at"],
                last_access_review_at=ident["last_access_review_at"],
                permissions_json=ident["permissions_json"],
                unnecessary_permissions_json=ident["unnecessary_permissions_json"],
                roles_json=ident["roles_json"],
                linked_resource_id=uid_to_res[ident["linked_resource_uid"]].id
                if ident["linked_resource_uid"] in uid_to_res
                else None,
            )
            for ident in env.iam_identities
        ]
    )

    # 4. Insert synthetic PII privacy assets
    db.add_all(
        [
            PrivacyAsset(
                scenario_id=scenario.id,
                resource_id=uid_to_res[pa["resource_uid"]].id,
                data_category=pa["data_category"],
                pii_fields_json=pa["pii_fields_json"],
                synthetic_record_count=pa["synthetic_record_count"],
                retention_policy_days=pa["retention_policy_days"],
                actual_retention_days=pa["actual_retention_days"],
                minimization_compliant=pa["minimization_compliant"],
                masking_applied=pa["masking_applied"],
                pseudonymized=pa["pseudonymized"],
                pia_status=pa["pia_status"],
            )
            for pa in env.privacy_assets
            if pa["resource_uid"] in uid_to_res
        ]
    )
    db.flush()

    # 5. Evaluate all enabled YAML policies & materialize deduplicated findings + risk scores
    posture_score, _, compliance_pct, enc_pct, mfa_pct = evaluate_and_score_scenario(
        db,
        scenario,
        policies=policies,
        seed_resolved_baseline=True,
    )

    # 6. Generate 90-day deterministic posture history anchored to computed posture
    hist_rows = generate_posture_history(
        current_posture=posture_score,
        current_compliance=compliance_pct,
        current_encryption=enc_pct,
        current_mfa=mfa_pct,
        seed=scenario.seed,
        days=90,
    )
    db.add_all(
        [
            PostureHistory(
                scenario_id=scenario.id,
                **row,
            )
            for row in hist_rows
        ]
    )

    scenario.is_seeded = True
    db.flush()


def evaluate_and_score_scenario(
    db: Session,
    scenario: Scenario,
    *,
    policies: list[Policy] | None = None,
    seed_resolved_baseline: bool = False,
) -> tuple[float, float, float, float, float]:
    """
    Re-evaluate all enabled policies and recalculate finding + resource risk scores
    for the given scenario using the active RiskModelConfig.

    Preserves existing resolved/accepted_risk finding statuses on re-evaluation unless
    seed_resolved_baseline=True (initial deterministic seed).
    """
    active_policies = [
        p
        for p in (
            policies
            if policies is not None
            else list(db.scalars(select(Policy).order_by(Policy.policy_code.asc())).all())
        )
        if p.enabled
    ]
    policy_defs = [(p, _policy_orm_to_def(p)) for p in active_policies]

    config_orm = db.scalar(select(RiskModelConfig).where(RiskModelConfig.is_active.is_(True)))
    risk_cfg = risk_settings_from_orm(config_orm)

    resources = list(
        db.scalars(
            select(CloudResource)
            .where(CloudResource.scenario_id == scenario.id)
            .order_by(CloudResource.id.asc())
        ).all()
    )

    # Preserve manually updated finding statuses when re-evaluating after policy/weight edits
    prior_statuses: dict[tuple[int, int], tuple[str, str | None, datetime | None]] = {}
    if not seed_resolved_baseline:
        for existing_f in db.scalars(
            select(Finding).where(Finding.scenario_id == scenario.id)
        ).all():
            prior_statuses[(existing_f.resource_id, existing_f.policy_id)] = (
                existing_f.status,
                existing_f.assignee,
                existing_f.resolved_at,
            )

    db.execute(delete(Finding).where(Finding.scenario_id == scenario.id))
    db.execute(delete(PolicyEvaluation).where(PolicyEvaluation.scenario_id == scenario.id))
    db.flush()

    rng = random.Random(scenario.seed + 31337)  # noqa: S311 - deterministic baseline resolution

    eval_rows: list[PolicyEvaluation] = []
    pending_findings: list[tuple[PolicyEvaluation, CloudResource, Policy, Any, float]] = []

    applicable_total = 0
    passed_total = 0

    for res in resources:
        res_dict = _resource_orm_to_dict(res)
        per_res_evals: list[tuple[Policy, Any]] = []
        res_applicable = 0
        res_failed_or_unknown = 0

        for pol_orm, pol_def in policy_defs:
            ev_result = evaluate_policy(res_dict, pol_def)
            per_res_evals.append((pol_orm, ev_result))
            if ev_result.outcome != "not_applicable":
                res_applicable += 1
                applicable_total += 1
                if ev_result.outcome == "pass":
                    passed_total += 1
                else:
                    res_failed_or_unknown += 1

        control_gap = (
            round((res_failed_or_unknown / res_applicable) * 100.0, 2)
            if res_applicable > 0
            else 0.0
        )

        for pol_orm, ev_result in per_res_evals:
            ev_orm = PolicyEvaluation(
                scenario_id=scenario.id,
                resource_id=res.id,
                policy_id=pol_orm.id,
                outcome=ev_result.outcome,
                actual_state_json=ev_result.actual_state,
                reason=ev_result.reason,
            )
            eval_rows.append(ev_orm)
            if ev_result.outcome in {"fail", "unknown"}:
                pending_findings.append((ev_orm, res, pol_orm, ev_result, control_gap))

    db.add_all(eval_rows)
    db.flush()

    finding_rows: list[Finding] = []
    open_scores_by_uid: dict[str, list[float]] = {r.resource_uid: [] for r in resources}
    crit_by_uid = {r.resource_uid: r.business_criticality for r in resources}

    for ev_orm, res, pol_orm, ev_result, control_gap in pending_findings:
        risk_res = calculate_finding_risk(
            resource_uid=res.resource_uid,
            policy_code=pol_orm.policy_code,
            severity=pol_orm.severity,
            business_criticality=res.business_criticality,
            data_sensitivity=res.data_sensitivity,
            exposure_level=res.exposure_level,
            control_coverage_gap=control_gap,
            settings=risk_cfg,
            has_missing_telemetry=ev_result.missing_attribute,
        )

        if seed_resolved_baseline:
            is_resolved = pol_orm.severity != "critical" and rng.random() < 0.20
            status_str = "resolved" if is_resolved else "open"
            assignee = None
            resolved_at = (
                datetime.now(UTC) - timedelta(days=rng.randint(1, 21))
                if is_resolved
                else None
            )
        else:
            prev = prior_statuses.get((res.id, pol_orm.id))
            if prev is not None:
                status_str, assignee, resolved_at = prev
            else:
                status_str, assignee, resolved_at = "open", None, None

        if status_str not in {"resolved", "accepted_risk"}:
            open_scores_by_uid[res.resource_uid].append(risk_res.risk_score)

        finding_rows.append(
            Finding(
                scenario_id=scenario.id,
                evaluation_id=ev_orm.id,
                resource_id=res.id,
                policy_id=pol_orm.id,
                title=pol_orm.title,
                category=pol_orm.category,
                severity=pol_orm.severity,
                status=status_str,
                risk_score=risk_res.risk_score,
                risk_tier=risk_res.risk_tier,
                factor_breakdown_json=risk_res.factor_breakdown,
                assignee=assignee,
                effort_hours=pol_orm.effort_hours,
                notes=ev_result.reason,
                resolved_at=resolved_at,
            )
        )

    db.add_all(finding_rows)

    res_risks_by_uid: dict[str, float] = {}
    for res in resources:
        agg_risk = aggregate_resource_risk(
            open_scores_by_uid[res.resource_uid],
            method=risk_cfg.aggregation_method,
            alpha=risk_cfg.residual_alpha,
        )
        res.risk_score = agg_risk
        res_risks_by_uid[res.resource_uid] = agg_risk

    posture_score, overall_risk = calculate_posture_score(res_risks_by_uid, crit_by_uid)
    compliance_pct = (
        round((passed_total / applicable_total) * 100.0, 1) if applicable_total else 100.0
    )

    enc_candidates = [
        r
        for r in resources
        if r.resource_type in {"storage_bucket", "managed_database", "backup_resource"}
    ]
    enc_pct = (
        round(
            (sum(1 for r in enc_candidates if r.encryption_at_rest is True) / len(enc_candidates))
            * 100.0,
            1,
        )
        if enc_candidates
        else 100.0
    )

    identities = list(
        db.scalars(select(IAMIdentity).where(IAMIdentity.scenario_id == scenario.id)).all()
    )
    mfa_pct = (
        round((sum(1 for i in identities if i.mfa_enabled is True) / len(identities)) * 100.0, 1)
        if identities
        else 100.0
    )

    db.flush()
    return posture_score, overall_risk, compliance_pct, enc_pct, mfa_pct
