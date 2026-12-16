from __future__ import annotations

import copy
import math
import time
from dataclasses import dataclass, field
from typing import Any

from app.engines.policy_engine import PolicyDefinition, evaluate_policy
from app.engines.risk_engine import (
    RiskModelSettings,
    aggregate_resource_risk,
    calculate_finding_risk,
    calculate_posture_score,
    classify_risk_tier,
)

# Simulated Canadian engineering planning rate (clearly marked synthetic, not real market pricing)
SIMULATED_CAD_PER_HOUR = 145.0


@dataclass(frozen=True)
class SimulationControls:
    """Configurable defensive improvement controls for What-If Risk Simulation."""

    encryption_target_pct: float | None = None
    mfa_target_pct: float | None = None
    backup_target_pct: float | None = None
    logging_target_pct: float | None = None
    data_classification_target_pct: float | None = None
    ownership_target_pct: float | None = None
    complete_access_reviews: bool = False
    reduce_unnecessary_permissions: bool = False
    deactivate_inactive_accounts: bool = False
    hourly_rate_cad: float = SIMULATED_CAD_PER_HOUR

    def to_dict(self) -> dict[str, Any]:
        return {
            "encryption_target_pct": self.encryption_target_pct,
            "mfa_target_pct": self.mfa_target_pct,
            "backup_target_pct": self.backup_target_pct,
            "logging_target_pct": self.logging_target_pct,
            "data_classification_target_pct": self.data_classification_target_pct,
            "ownership_target_pct": self.ownership_target_pct,
            "complete_access_reviews": self.complete_access_reviews,
            "reduce_unnecessary_permissions": self.reduce_unnecessary_permissions,
            "deactivate_inactive_accounts": self.deactivate_inactive_accounts,
            "hourly_rate_cad": self.hourly_rate_cad,
        }


PREDEFINED_PRESETS: dict[str, dict[str, Any]] = {
    "minimum_investment": {
        "name": "Minimum Investment",
        "slot": "baseline",
        "description": (
            "Low-effort foundational hygiene targeting MFA enrollment, dormant account "
            "cleanup, overdue access reviews, and technical ownership tags."
        ),
        "controls": SimulationControls(
            encryption_target_pct=None,
            mfa_target_pct=92.0,
            backup_target_pct=None,
            logging_target_pct=None,
            data_classification_target_pct=None,
            ownership_target_pct=92.0,
            complete_access_reviews=True,
            reduce_unnecessary_permissions=False,
            deactivate_inactive_accounts=True,
        ),
    },
    "balanced_security": {
        "name": "Balanced Security",
        "slot": "selected",
        "description": (
            "Balanced defensive program raising encryption, MFA, backup, logging, and "
            "classification coverage to 85–95% while eliminating wildcard permissions."
        ),
        "controls": SimulationControls(
            encryption_target_pct=92.0,
            mfa_target_pct=96.0,
            backup_target_pct=88.0,
            logging_target_pct=88.0,
            data_classification_target_pct=90.0,
            ownership_target_pct=95.0,
            complete_access_reviews=True,
            reduce_unnecessary_permissions=True,
            deactivate_inactive_accounts=True,
        ),
    },
    "comprehensive_security": {
        "name": "Comprehensive Security",
        "slot": "comprehensive",
        "description": (
            "Full multi-cloud defense-in-depth driving all configurable preventive, "
            "detective, and IAM governance controls to 100% synthetic coverage."
        ),
        "controls": SimulationControls(
            encryption_target_pct=100.0,
            mfa_target_pct=100.0,
            backup_target_pct=100.0,
            logging_target_pct=100.0,
            data_classification_target_pct=100.0,
            ownership_target_pct=100.0,
            complete_access_reviews=True,
            reduce_unnecessary_permissions=True,
            deactivate_inactive_accounts=True,
        ),
    },
}


@dataclass(frozen=True)
class PostureSnapshot:
    posture_score: float
    overall_risk_score: float
    critical_findings: int
    high_findings: int
    medium_findings: int
    low_findings: int
    total_open_findings: int
    policy_compliance_pct: float
    encryption_coverage_pct: float
    mfa_adoption_pct: float
    backup_coverage_pct: float
    logging_coverage_pct: float
    data_classification_pct: float
    ownership_coverage_pct: float
    risk_distribution: dict[str, int]
    resource_risks: dict[str, float] = field(default_factory=dict)
    open_finding_keys: set[tuple[str, str]] = field(default_factory=set)
    finding_effort_by_key: dict[tuple[str, str], float] = field(default_factory=dict)


@dataclass(frozen=True)
class ResourceImprovementItem:
    resource_uid: str
    name: str
    provider: str
    resource_type: str
    environment: str
    before_risk: float
    after_risk: float
    risk_reduction: float
    controls_improved: list[str]


@dataclass(frozen=True)
class SimulationResult:
    seed: int
    scenario_slug: str
    controls: dict[str, Any]
    current: PostureSnapshot
    simulated: PostureSnapshot
    affected_resources: int
    estimated_effort_hours: float
    estimated_cost_cad: float
    resource_breakdown: list[ResourceImprovementItem]
    conflicts: list[str]
    execution_time_ms: float
    simulated_disclaimer: str


def evaluate_snapshot(
    resources: list[dict[str, Any]],
    policies: list[PolicyDefinition],
    risk_cfg: RiskModelSettings,
    *,
    resolved_keys: set[tuple[str, str]] | None = None,
) -> PostureSnapshot:
    """
    Pure, deterministic evaluation of a synthetic resource list through the actual
    Policy Engine and Risk Scoring Engine. Zero hardcoded metrics.
    """
    active_policies = [p for p in policies if p.enabled]
    excluded = resolved_keys or set()

    applicable_total = 0
    passed_total = 0
    sev_counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    resource_risks: dict[str, float] = {}
    crit_by_uid: dict[str, str] = {}
    open_finding_keys: set[tuple[str, str]] = set()
    finding_effort_by_key: dict[tuple[str, str], float] = {}

    for res in resources:
        uid = str(res["resource_uid"])
        crit_by_uid[uid] = str(res.get("business_criticality", "medium"))

        per_res_evals = []
        res_app = 0
        res_bad = 0
        for pol in active_policies:
            ev = evaluate_policy(res, pol)
            per_res_evals.append((pol, ev))
            if ev.outcome != "not_applicable":
                res_app += 1
                applicable_total += 1
                if ev.outcome == "pass":
                    passed_total += 1
                else:
                    res_bad += 1

        control_gap = round((res_bad / res_app) * 100.0, 2) if res_app > 0 else 0.0
        open_scores: list[float] = []

        for pol, ev in per_res_evals:
            if ev.outcome not in {"fail", "unknown"}:
                continue
            key = (uid, pol.policy_code)
            if key in excluded:
                continue
            risk_res = calculate_finding_risk(
                resource_uid=uid,
                policy_code=pol.policy_code,
                severity=pol.severity,
                business_criticality=res.get("business_criticality"),
                data_sensitivity=res.get("data_sensitivity"),
                exposure_level=res.get("exposure_level"),
                control_coverage_gap=control_gap,
                settings=risk_cfg,
                has_missing_telemetry=ev.missing_attribute,
            )
            open_scores.append(risk_res.risk_score)
            open_finding_keys.add(key)
            finding_effort_by_key[key] = pol.effort_hours
            sev_counts[pol.severity] = sev_counts.get(pol.severity, 0) + 1

        resource_risks[uid] = aggregate_resource_risk(
            open_scores,
            method=risk_cfg.aggregation_method,
            alpha=risk_cfg.residual_alpha,
        )

    posture, overall_risk = calculate_posture_score(resource_risks, crit_by_uid)
    compliance_pct = (
        round((passed_total / applicable_total) * 100.0, 1) if applicable_total else 100.0
    )

    # Dynamic control coverage percentages
    enc_pool = [
        r
        for r in resources
        if r["resource_type"] in {"storage_bucket", "managed_database", "backup_resource"}
    ]
    enc_pct = (
        round(
            (sum(1 for r in enc_pool if r.get("encryption_at_rest") is True) / len(enc_pool))
            * 100.0,
            1,
        )
        if enc_pool
        else 100.0
    )

    mfa_pool = [r for r in resources if r["resource_type"] == "identity_account"]
    mfa_pct = (
        round(
            (
                sum(
                    1
                    for r in mfa_pool
                    if r.get("attributes_json", {}).get("mfa_enabled") is True
                )
                / len(mfa_pool)
            )
            * 100.0,
            1,
        )
        if mfa_pool
        else 100.0
    )

    bkp_pool = [
        r
        for r in resources
        if r["resource_type"] in {"managed_database", "storage_bucket", "virtual_machine"}
    ]
    bkp_pct = (
        round(
            (sum(1 for r in bkp_pool if r.get("backup_enabled") is True) / len(bkp_pool)) * 100.0,
            1,
        )
        if bkp_pool
        else 100.0
    )

    log_pool = [
        r
        for r in resources
        if r["resource_type"]
        in {
            "virtual_machine",
            "storage_bucket",
            "managed_database",
            "virtual_network",
            "application",
        }
    ]
    log_pct = (
        round(
            (sum(1 for r in log_pool if r.get("logging_enabled") is True) / len(log_pool)) * 100.0,
            1,
        )
        if log_pool
        else 100.0
    )

    cls_pool = [
        r
        for r in resources
        if r["resource_type"]
        in {"storage_bucket", "managed_database", "application", "backup_resource"}
    ]
    cls_pct = (
        round(
            (sum(1 for r in cls_pool if r.get("data_classified") is True) / len(cls_pool)) * 100.0,
            1,
        )
        if cls_pool
        else 100.0
    )

    own_pool = [
        r
        for r in resources
        if r["resource_type"] not in {"identity_account", "service_identity"}
    ]
    own_pct = (
        round(
            (sum(1 for r in own_pool if bool(r.get("owner"))) / len(own_pool)) * 100.0,
            1,
        )
        if own_pool
        else 100.0
    )

    risk_dist = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    for score in resource_risks.values():
        risk_dist[classify_risk_tier(score)] += 1

    return PostureSnapshot(
        posture_score=posture,
        overall_risk_score=overall_risk,
        critical_findings=sev_counts["critical"],
        high_findings=sev_counts["high"],
        medium_findings=sev_counts["medium"],
        low_findings=sev_counts["low"],
        total_open_findings=sum(sev_counts.values()),
        policy_compliance_pct=compliance_pct,
        encryption_coverage_pct=enc_pct,
        mfa_adoption_pct=mfa_pct,
        backup_coverage_pct=bkp_pct,
        logging_coverage_pct=log_pct,
        data_classification_pct=cls_pct,
        ownership_coverage_pct=own_pct,
        risk_distribution=risk_dist,
        resource_risks=resource_risks,
        open_finding_keys=open_finding_keys,
        finding_effort_by_key=finding_effort_by_key,
    )


def _select_candidates_to_reach_target(
    pool: list[dict[str, Any]],
    is_compliant_fn,
    target_pct: float,
    baseline_risks: dict[str, float],
) -> tuple[list[dict[str, Any]], bool]:
    """
    Deterministically choose highest-risk non-compliant assets to upgrade to reach target_pct.
    Returns (selected_assets, requested_below_baseline).
    """
    if not pool:
        return [], False
    clamped = max(0.0, min(100.0, target_pct))
    current_ok = sum(1 for r in pool if is_compliant_fn(r))
    target_ok = int(math.ceil((clamped / 100.0) * len(pool)))
    needed = target_ok - current_ok
    if needed <= 0:
        below = clamped < round((current_ok / len(pool)) * 100.0, 1) - 0.5
        return [], below

    non_compliant = [r for r in pool if not is_compliant_fn(r)]
    non_compliant.sort(
        key=lambda r: (-baseline_risks.get(str(r["resource_uid"]), 0.0), str(r["resource_uid"]))
    )
    return non_compliant[:needed], False


def run_what_if_simulation(
    *,
    scenario_slug: str,
    seed: int,
    resources: list[dict[str, Any]],
    policies: list[PolicyDefinition],
    risk_cfg: RiskModelSettings,
    controls: SimulationControls,
    resolved_keys: set[tuple[str, str]] | None = None,
) -> SimulationResult:
    """
    Execute a non-mutating, deterministic, idempotent What-If Risk Simulation.
    Original input structures are never mutated.
    """
    t0 = time.perf_counter()

    # 1. Evaluate immutable baseline snapshot
    baseline = evaluate_snapshot(
        resources,
        policies,
        risk_cfg,
        resolved_keys=resolved_keys,
    )

    # 2. Deep-clone synthetic resources so baseline data is strictly isolated
    cloned = copy.deepcopy(resources)
    conflicts: list[str] = []
    controls_applied_by_uid: dict[str, list[str]] = {}

    def mark_change(uid: str, label: str) -> None:
        arr = controls_applied_by_uid.setdefault(uid, [])
        if label not in arr:
            arr.append(label)

    # Lever 1: Encryption coverage target (%)
    if controls.encryption_target_pct is not None:
        enc_pool = [
            r
            for r in cloned
            if r["resource_type"] in {"storage_bucket", "managed_database", "backup_resource"}
        ]
        chosen, below = _select_candidates_to_reach_target(
            enc_pool,
            lambda r: r.get("encryption_at_rest") is True,
            controls.encryption_target_pct,
            baseline.resource_risks,
        )
        if below:
            conflicts.append(
                f"Requested encryption target ({controls.encryption_target_pct:.0f}%) is below "
                f"baseline ({baseline.encryption_coverage_pct:.1f}%); OBSCURA preserves existing "
                "controls rather than downgrading security."
            )
        for r in chosen:
            r["encryption_at_rest"] = True
            r["encryption_in_transit"] = True
            mark_change(str(r["resource_uid"]), "Encryption at Rest & Transit")
        # Also enable KMS rotation when reaching >=95% encryption target
        if controls.encryption_target_pct >= 95.0:
            for r in cloned:
                if r["resource_type"] == "encryption_key":
                    attrs = r.setdefault("attributes_json", {})
                    if attrs.get("key_rotation_enabled") is not True:
                        attrs["key_rotation_enabled"] = True
                        attrs["key_age_days"] = min(int(attrs.get("key_age_days", 180)), 180)
                        mark_change(str(r["resource_uid"]), "KMS Key Rotation")

    # Lever 2: MFA adoption target (%)
    deactivated_uids: set[str] = set()
    if controls.deactivate_inactive_accounts:
        for r in cloned:
            if r["resource_type"] == "identity_account":
                attrs = r.setdefault("attributes_json", {})
                if int(attrs.get("inactive_days", 0)) > 90:
                    attrs["inactive_days"] = 0
                    deactivated_uids.add(str(r["resource_uid"]))
                    mark_change(str(r["resource_uid"]), "Deactivated Dormant Account")

    if controls.mfa_target_pct is not None:
        mfa_pool = [r for r in cloned if r["resource_type"] == "identity_account"]
        chosen, below = _select_candidates_to_reach_target(
            mfa_pool,
            lambda r: r.get("attributes_json", {}).get("mfa_enabled") is True,
            controls.mfa_target_pct,
            baseline.resource_risks,
        )
        if below:
            conflicts.append(
                f"Requested MFA target ({controls.mfa_target_pct:.0f}%) is below baseline "
                f"({baseline.mfa_adoption_pct:.1f}%); existing MFA enrollments preserved."
            )
        overlap_mfa_dormant = 0
        for r in chosen:
            uid = str(r["resource_uid"])
            attrs = r.setdefault("attributes_json", {})
            attrs["mfa_enabled"] = True
            if r.get("environment") == "prod":
                attrs["phishing_resistant_mfa"] = True
            if uid in deactivated_uids:
                overlap_mfa_dormant += 1
            mark_change(uid, "MFA Enforcement")
        if overlap_mfa_dormant > 0:
            conflicts.append(
                f"Overlapping controls detected on {overlap_mfa_dormant} dormant account(s) "
                "selected for both deactivation and MFA enrollment; risk & effort deduplicated."
            )

    # Lever 3: Backup coverage target (%)
    if controls.backup_target_pct is not None:
        bkp_pool = [
            r
            for r in cloned
            if r["resource_type"] in {"managed_database", "storage_bucket", "virtual_machine"}
        ]
        chosen, below = _select_candidates_to_reach_target(
            bkp_pool,
            lambda r: r.get("backup_enabled") is True,
            controls.backup_target_pct,
            baseline.resource_risks,
        )
        if below:
            conflicts.append(
                f"Requested backup target ({controls.backup_target_pct:.0f}%) is below baseline "
                f"({baseline.backup_coverage_pct:.1f}%); existing backups preserved."
            )
        for r in chosen:
            r["backup_enabled"] = True
            mark_change(str(r["resource_uid"]), "Automated Backups")
        if controls.backup_target_pct >= 90.0:
            for r in cloned:
                if r["resource_type"] == "backup_resource":
                    attrs = r.setdefault("attributes_json", {})
                    needs_bkp_hardening = (
                        attrs.get("backup_tested") is not True
                        or attrs.get("immutable_backup") is not True
                    )
                    if needs_bkp_hardening:
                        attrs["backup_tested"] = True
                        attrs["immutable_backup"] = True
                        mark_change(str(r["resource_uid"]), "Immutable Verified Backups")

    # Lever 4: Logging coverage target (%)
    if controls.logging_target_pct is not None:
        log_pool = [
            r
            for r in cloned
            if r["resource_type"]
            in {
                "virtual_machine",
                "storage_bucket",
                "managed_database",
                "virtual_network",
                "application",
            }
        ]
        chosen, below = _select_candidates_to_reach_target(
            log_pool,
            lambda r: r.get("logging_enabled") is True,
            controls.logging_target_pct,
            baseline.resource_risks,
        )
        if below:
            conflicts.append(
                f"Requested logging target ({controls.logging_target_pct:.0f}%) is below baseline "
                f"({baseline.logging_coverage_pct:.1f}%); existing logging preserved."
            )
        for r in chosen:
            r["logging_enabled"] = True
            mark_change(str(r["resource_uid"]), "Audit Logging")
        if controls.logging_target_pct >= 90.0:
            for r in cloned:
                if r["resource_type"] == "logging_service":
                    attrs = r.setdefault("attributes_json", {})
                    needs_log_hardening = (
                        attrs.get("log_immutable") is not True
                        or attrs.get("siem_forwarding") is not True
                    )
                    if needs_log_hardening:
                        attrs["log_immutable"] = True
                        attrs["siem_forwarding"] = True
                        mark_change(str(r["resource_uid"]), "Immutable SIEM Forwarding")

    # Lever 5: Complete identity access reviews
    if controls.complete_access_reviews:
        for r in cloned:
            if r["resource_type"] in {"identity_account", "service_identity"}:
                attrs = r.setdefault("attributes_json", {})
                days = attrs.get("access_review_days_ago")
                if days is None or int(days) > 90:
                    attrs["access_review_days_ago"] = 1
                    mark_change(str(r["resource_uid"]), "Access Review Completed")

    # Lever 6: Reduce unnecessary permissions
    if controls.reduce_unnecessary_permissions:
        for r in cloned:
            if r["resource_type"] in {"identity_account", "service_identity"}:
                attrs = r.setdefault("attributes_json", {})
                if attrs.get("excessive_permissions") is not False:
                    attrs["excessive_permissions"] = False
                    mark_change(str(r["resource_uid"]), "Least-Privilege Permissions")

    # Lever 7: Data classification coverage target (%)
    if controls.data_classification_target_pct is not None:
        cls_pool = [
            r
            for r in cloned
            if r["resource_type"]
            in {"storage_bucket", "managed_database", "application", "backup_resource"}
        ]
        chosen, below = _select_candidates_to_reach_target(
            cls_pool,
            lambda r: r.get("data_classified") is True,
            controls.data_classification_target_pct,
            baseline.resource_risks,
        )
        if below:
            conflicts.append(
                "Requested data classification target "
                f"({controls.data_classification_target_pct:.0f}%) is below baseline "
                f"({baseline.data_classification_pct:.1f}%); existing tags preserved."
            )
        for r in chosen:
            r["data_classified"] = True
            if r.get("data_sensitivity") == "restricted":
                r.setdefault("attributes_json", {})["dlp_enabled"] = True
            mark_change(str(r["resource_uid"]), "Data Classification & DLP")

    # Lever 8: Resource ownership coverage target (%)
    if controls.ownership_target_pct is not None:
        own_pool = [
            r
            for r in cloned
            if r["resource_type"] not in {"identity_account", "service_identity"}
        ]
        chosen, below = _select_candidates_to_reach_target(
            own_pool,
            lambda r: bool(r.get("owner")),
            controls.ownership_target_pct,
            baseline.resource_risks,
        )
        if below:
            conflicts.append(
                f"Requested ownership target ({controls.ownership_target_pct:.0f}%) is below "
                f"baseline ({baseline.ownership_coverage_pct:.1f}%); existing owners preserved."
            )
        for r in chosen:
            r["owner"] = "cloud-governance@synth.obscura"
            r.setdefault("attributes_json", {})["cost_center_documented"] = True
            mark_change(str(r["resource_uid"]), "Resource Ownership Assigned")

    # 3. Recalculate simulated posture through the exact Policy & Risk Engines
    simulated = evaluate_snapshot(
        cloned,
        policies,
        risk_cfg,
        resolved_keys=resolved_keys,
    )

    # 4. Deduplicated effort calculation from net newly remediated findings
    remediated_keys = baseline.open_finding_keys - simulated.open_finding_keys
    # Apply 15% batch automation efficiency factor ONLY when remediating >= 10 findings cleanly,
    # or keep exact linear sum for transparent auditability — linear sum is 100% transparent!
    total_hours = round(
        sum(baseline.finding_effort_by_key.get(k, 1.5) for k in remediated_keys),
        1,
    )
    total_cost_cad = round(total_hours * controls.hourly_rate_cad, 2)

    # Resource-level improvement breakdown (top 15 highest risk reduction resources)
    breakdown: list[ResourceImprovementItem] = []
    for res in cloned:
        uid = str(res["resource_uid"])
        b_risk = baseline.resource_risks.get(uid, 0.0)
        a_risk = simulated.resource_risks.get(uid, 0.0)
        delta = round(b_risk - a_risk, 2)
        if delta > 0.0 or uid in controls_applied_by_uid:
            breakdown.append(
                ResourceImprovementItem(
                    resource_uid=uid,
                    name=str(res["name"]),
                    provider=str(res["provider"]),
                    resource_type=str(res["resource_type"]),
                    environment=str(res["environment"]),
                    before_risk=round(b_risk, 1),
                    after_risk=round(a_risk, 1),
                    risk_reduction=round(max(0.0, delta), 1),
                    controls_improved=controls_applied_by_uid.get(uid, ["Policy Hardening"]),
                )
            )
    breakdown.sort(key=lambda item: (-item.risk_reduction, item.resource_uid))

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return SimulationResult(
        seed=seed,
        scenario_slug=scenario_slug,
        controls=controls.to_dict(),
        current=baseline,
        simulated=simulated,
        affected_resources=len(controls_applied_by_uid),
        estimated_effort_hours=total_hours,
        estimated_cost_cad=total_cost_cad,
        resource_breakdown=breakdown[:20],
        conflicts=conflicts,
        execution_time_ms=elapsed_ms,
        simulated_disclaimer=(
            f"Simulated What-If projection recalculated in memory using OBSCURA's Policy and "
            f"Risk Engines (${controls.hourly_rate_cad:.0f} CAD/hr synthetic planning rate). "
            "Effort, costs, and risk deltas are synthetic estimates, not real-world measurements."
        ),
    )
