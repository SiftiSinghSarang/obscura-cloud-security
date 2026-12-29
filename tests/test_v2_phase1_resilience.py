from __future__ import annotations

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.engines.resilience_engine import (
    MINUTES_PER_YEAR,
    ResilienceWeights,
    calculate_composite_availability,
    calculate_downtime_for_availability,
    calculate_resilience_readiness_score,
    calculate_standard_sla_table,
    evaluate_321_and_backup_controls,
    evaluate_backup_chains,
    evaluate_business_services_recovery,
    simulate_backup_action,
    simulate_resource_action,
)


def test_exact_sla_availability_and_downtime_math() -> None:
    """Verify mathematically accurate annual downtime for 99%, 99.9%, 99.99%, 99.999%."""
    table = calculate_standard_sla_table()
    assert len(table) == 4
    by_pct = {row["availability_pct"]: row for row in table}

    # 365.25 * 24 * 60 = 525,960 minutes/year
    assert by_pct[99.0]["annual_downtime_minutes"] == pytest.approx(
        MINUTES_PER_YEAR * 0.01, abs=0.05
    )
    assert by_pct[99.9]["annual_downtime_minutes"] == pytest.approx(
        MINUTES_PER_YEAR * 0.001, abs=0.05
    )
    assert by_pct[99.99]["annual_downtime_minutes"] == pytest.approx(52.6, abs=0.05)
    assert by_pct[99.999]["annual_downtime_minutes"] == pytest.approx(5.26, abs=0.05)

    # Edge clamping
    assert calculate_downtime_for_availability(100.0)["annual_downtime_minutes"] == 0.0


def test_composite_availability_series_parallel_and_shared_failure_domain() -> None:
    """Contrast ideal independent parallel math against common-cause beta-factor shared domain."""
    series = calculate_composite_availability([99.9, 99.9], topology="series")
    assert series["ideal_independent"]["availability_pct"] == pytest.approx(99.8001, abs=1e-3)

    parallel = calculate_composite_availability(
        [99.9, 99.9],
        topology="parallel",
        shared_failure_beta=0.10,
    )
    # Ideal independent: 1 - (0.001 * 0.001) = 99.9999%
    assert parallel["ideal_independent"]["availability_pct"] == pytest.approx(99.9999, abs=1e-4)
    # Shared failure domain (beta=0.10): q = 0.9*1e-6 + 0.1*1e-3 = 0.0001009 -> A = 99.98991%
    assert (
        parallel["with_shared_failure_domain"]["availability_pct"]
        < parallel["ideal_independent"]["availability_pct"]
    )
    assert parallel["with_shared_failure_domain"]["availability_pct"] == pytest.approx(
        99.98991, abs=1e-3
    )


def test_backup_chain_dependencies_and_verified_restorable_distinction() -> None:
    """
    Model backup chain dependencies accurately:
      - Failed intermediate incremental breaks downstream incremental
      - Differential depending directly on healthy full root remains valid
      - Succeeded backup without passing restoration test is NOT verified_restorable
    """
    now = datetime(2026, 12, 28, 12, 0, 0, tzinfo=UTC)
    backups = [
        {
            "resource_uid": "aws-db-001",
            "backup_uid": "BKP-ROOT",
            "backup_type": "full",
            "chain_root_uid": "BKP-ROOT",
            "parent_backup_uid": None,
            "job_status": "succeeded",
            "integrity_status": "verified",
            "restoration_test_status": "not_tested",  # Succeeded, NOT tested!
            "copy_count": 3,
            "storage_media_type": "object_storage",
            "is_offsite": True,
            "immutable": True,
            "last_backup_at": now,
        },
        {
            "resource_uid": "aws-db-001",
            "backup_uid": "BKP-INC-1",
            "backup_type": "incremental",
            "chain_root_uid": "BKP-ROOT",
            "parent_backup_uid": "BKP-ROOT",
            "job_status": "failed",  # Intermediate failure!
            "integrity_status": "failed",
            "restoration_test_status": "failed",
            "copy_count": 3,
            "storage_media_type": "object_storage",
            "is_offsite": True,
            "immutable": False,
            "last_backup_at": now,
        },
        {
            "resource_uid": "aws-db-001",
            "backup_uid": "BKP-INC-2",
            "backup_type": "incremental",
            "chain_root_uid": "BKP-ROOT",
            "parent_backup_uid": "BKP-INC-1",
            "job_status": "succeeded",
            "integrity_status": "verified",
            "restoration_test_status": "passed",
            "copy_count": 3,
            "storage_media_type": "object_storage",
            "is_offsite": True,
            "immutable": False,
            "last_backup_at": now,
        },
        {
            "resource_uid": "aws-db-001",
            "backup_uid": "BKP-DIFF-1",
            "backup_type": "differential",
            "chain_root_uid": "BKP-ROOT",
            "parent_backup_uid": "BKP-ROOT",
            "job_status": "succeeded",
            "integrity_status": "verified",
            "restoration_test_status": "passed",
            "copy_count": 3,
            "storage_media_type": "immutable_vault",
            "is_offsite": True,
            "immutable": True,
            "last_backup_at": now,
        },
    ]

    evaluated = evaluate_backup_chains(backups)
    by_uid = {b["backup_uid"]: b for b in evaluated}

    # Succeeded root is valid chain, but NOT verified_restorable because restoration test not run
    assert by_uid["BKP-ROOT"]["chain_valid"] is True
    assert by_uid["BKP-ROOT"]["verified_restorable"] is False

    # Child incremental BKP-INC-2 must be broken because parent BKP-INC-1 failed
    assert by_uid["BKP-INC-2"]["chain_valid"] is False
    assert by_uid["BKP-INC-2"]["verified_restorable"] is False
    assert "BKP-INC-1" in str(by_uid["BKP-INC-2"]["chain_break_reason"])

    # Differential depending directly on healthy root remains valid & verified restorable
    assert by_uid["BKP-DIFF-1"]["chain_valid"] is True
    assert by_uid["BKP-DIFF-1"]["verified_restorable"] is True

    summary = evaluate_321_and_backup_controls(
        evaluated,
        eligible_resource_uids={"aws-db-001", "aws-db-002"},
    )
    assert summary["backup_coverage_pct"] == 50.0
    assert summary["strategy_321"]["full_321_compliant_pct"] == 100.0
    assert summary["separate_controls"]["immutability_coverage_pct"] == 100.0
    assert summary["separate_controls"]["restoration_testing_coverage_pct"] == 100.0
    assert summary["broken_chains"] == 2  # BKP-INC-1 + dependent BKP-INC-2


def test_rto_rpo_mttr_mtbf_and_unknown_evidence_evaluation() -> None:
    """Verify RTO/RPO compliance, MTTR/MTBF steady-state availability, and Unknown evidence."""
    services = [
        {
            "service_uid": "SVC-UP",
            "name": "Identity Core",
            "recovery_priority": 1,
            "target_rto_minutes": 15.0,
            "target_rpo_minutes": 5.0,
            "mtpd_minutes": 60.0,
            "simulated_recovery_minutes": 12.0,
            "simulated_data_loss_minutes": 4.0,
            "mttr_minutes": 30.0,
            "mtbf_hours": 999.5,
            "dependency_service_uids_json": [],
        },
        {
            "service_uid": "SVC-GAP",
            "name": "Checkout API",
            "recovery_priority": 2,
            "target_rto_minutes": 30.0,
            "target_rpo_minutes": 15.0,
            "mtpd_minutes": 120.0,
            "simulated_recovery_minutes": 48.0,  # Exceeds 30m target
            "simulated_data_loss_minutes": 25.0,  # Exceeds 15m target
            "mttr_minutes": 60.0,
            "mtbf_hours": 500.0,
            "dependency_service_uids_json": ["SVC-UP"],
        },
        {
            "service_uid": "SVC-UNK",
            "name": "Internal Chat",
            "recovery_priority": 3,
            "target_rto_minutes": 240.0,
            "target_rpo_minutes": 120.0,
            "mtpd_minutes": 1440.0,
            "simulated_recovery_minutes": None,  # Missing evidence -> Unknown
            "simulated_data_loss_minutes": None,
            "mttr_minutes": 120.0,
            "mtbf_hours": 800.0,
            "dependency_service_uids_json": ["SVC-UP"],
        },
    ]

    result = evaluate_business_services_recovery(services)
    by_uid = {s["service_uid"]: s for s in result["services"]}

    assert by_uid["SVC-UP"]["rto_status"] == "compliant"
    assert by_uid["SVC-UP"]["rpo_status"] == "compliant"
    assert by_uid["SVC-UP"]["overall_status"] == "compliant"
    # Steady availability = 999.5 / (999.5 + 0.5) = 99.95%
    assert by_uid["SVC-UP"]["steady_state_availability_pct"] == pytest.approx(99.95, abs=0.01)

    assert by_uid["SVC-GAP"]["rto_status"] == "non_compliant"
    assert by_uid["SVC-GAP"]["rto_gap_minutes"] == 18.0
    assert by_uid["SVC-GAP"]["rpo_status"] == "non_compliant"
    assert by_uid["SVC-GAP"]["rpo_gap_minutes"] == 10.0

    assert by_uid["SVC-UNK"]["rto_status"] == "unknown"
    assert by_uid["SVC-UNK"]["rpo_status"] == "unknown"
    assert by_uid["SVC-UNK"]["overall_status"] == "unknown"
    assert result["summary"]["unknown_evidence_services"] == 1


def test_resilience_score_weights_validation_and_bounds() -> None:
    """Validate 6-factor resilience weights sum to 1.0 and score stays bounded in [0, 100]."""
    with pytest.raises(ValueError, match="sum to 1.00"):
        ResilienceWeights(w_backup_coverage=0.50).validate()

    score_data = calculate_resilience_readiness_score(
        backup_summary={
            "backup_coverage_pct": 80.0,
            "unknown_restoration_tests": 5,
            "separate_controls": {"restoration_testing_coverage_pct": 60.0},
        },
        recovery_summary={
            "rto_compliance_pct": 70.0,
            "rpo_compliance_pct": 75.0,
            "dependency_resilient_pct": 90.0,
            "unknown_evidence_services": 1,
        },
        profiles=[
            {"availability_model": "active_active", "replica_count": 3},
            {"availability_model": "single_instance", "replica_count": 1},
        ],
    )
    # 0.20*80 + 0.20*70 + 0.20*75 + 0.15*50 + 0.15*60 + 0.10*90 = 16+14+15+7.5+9+9 = 70.5
    assert score_data["score"] == pytest.approx(70.5, abs=0.1)
    assert len(score_data["factors"]) == 6
    assert len(score_data["missing_evidence"]) == 2
    assert "why_this_score" in score_data


def test_resilience_api_endpoints_scenario_switching_and_isolation(client: TestClient) -> None:
    """End-to-end verification of all v2.0 Phase 1 API endpoints, simulations, and constraints."""
    # 1. Overview across multiple scenarios dynamically updates metrics
    ov_ent = client.get("/api/v1/resilience/overview?scenario=enterprise")
    assert ov_ent.status_code == 200
    ent_body = ov_ent.json()
    assert ent_body["scenario_slug"] == "enterprise"
    assert 0.0 <= ent_body["readiness"]["score"] <= 100.0
    assert len(ent_body["sla_reference_table"]) == 4
    assert len(ent_body["availability_trend"]) == 13
    assert len(ent_body["outage_timeline"]) >= 8

    ov_fin = client.get("/api/v1/resilience/overview?scenario=financial")
    assert ov_fin.status_code == 200
    assert ov_fin.json()["scenario_slug"] == "financial"

    # 2. Score weights validation (reject != 1.0, accept == 1.0)
    bad_w = client.put(
        "/api/v1/resilience/score-weights",
        json={
            "w_backup_coverage": 0.5,
            "w_rto_compliance": 0.5,
            "w_rpo_compliance": 0.2,
            "w_redundancy": 0.1,
            "w_restoration_testing": 0.1,
            "w_dependency_resilience": 0.1,
        },
    )
    assert bad_w.status_code == 422

    good_w = client.put(
        "/api/v1/resilience/score-weights",
        json={
            "w_backup_coverage": 0.25,
            "w_rto_compliance": 0.20,
            "w_rpo_compliance": 0.20,
            "w_redundancy": 0.15,
            "w_restoration_testing": 0.10,
            "w_dependency_resilience": 0.10,
            "scenario": "enterprise",
        },
    )
    assert good_w.status_code == 200
    assert good_w.json()["simulated_only"] is True  # Viewer demo mode stays isolated

    # 3. Interactive availability calculator endpoint
    calc = client.post(
        "/api/v1/resilience/availability-calculator",
        json={
            "component_availabilities_pct": [99.9, 99.9],
            "topology": "parallel",
            "shared_failure_beta": 0.05,
        },
    )
    assert calc.status_code == 200
    assert (
        calc.json()["with_shared_failure_domain"]["availability_pct"]
        < calc.json()["ideal_independent"]["availability_pct"]
    )

    # 4. Resource Management catalog + isolated simulation (baseline remains unchanged!)
    res_before = client.get("/api/v1/resilience/resources?scenario=startup")
    assert res_before.status_code == 200
    before_summary = res_before.json()["summary"]
    assert before_summary["total_resources"] == 300
    assert before_summary["total_monthly_cost_usd"] > 0

    for action in (
        "add_redundancy",
        "archive_unused",
        "scale_down",
        "scale_up",
        "reallocate_capacity",
        "increase_storage",
    ):
        sim = client.post(
            "/api/v1/resilience/resources/simulate",
            json={"scenario": "startup", "action": action, "scale_factor": 1.3},
        )
        assert sim.status_code == 200
        assert "reversible_notice" in sim.json()

    # Verify baseline database was NEVER modified by simulations
    res_after = client.get("/api/v1/resilience/resources?scenario=startup")
    assert (
        res_after.json()["summary"]["total_monthly_cost_usd"]
        == before_summary["total_monthly_cost_usd"]
    )
    assert (
        res_after.json()["summary"]["single_points_of_failure"]
        == before_summary["single_points_of_failure"]
    )

    # 5. Backup Management + all 6 isolated backup simulations
    bkp_before = client.get("/api/v1/resilience/backups?scenario=ecommerce")
    assert bkp_before.status_code == 200
    bkp_summary = bkp_before.json()["summary"]
    assert bkp_summary["total_backup_jobs"] > 0

    for b_action in (
        "create_backup",
        "schedule_backup",
        "change_retention",
        "test_integrity",
        "restore_resource",
        "recover_failed_backup",
    ):
        bsim = client.post(
            "/api/v1/resilience/backups/simulate",
            json={"scenario": "ecommerce", "action": b_action},
        )
        assert bsim.status_code == 200
        assert len(bsim.json()["steps_executed"]) == 1

    bkp_after = client.get("/api/v1/resilience/backups?scenario=ecommerce")
    assert bkp_after.json()["summary"]["total_backup_jobs"] == bkp_summary["total_backup_jobs"]

    # 6. Recovery Planning + RTO <= MTPD enforcement
    plans = client.get("/api/v1/resilience/recovery-plans?scenario=enterprise")
    assert plans.status_code == 200
    plan_data = plans.json()
    assert len(plan_data["services"]) == 7
    assert plan_data["summary"]["unknown_evidence_services"] >= 1

    # Invalid: RTO (200m) > MTPD (60m) must fail with 422
    bad_plan = client.patch(
        "/api/v1/resilience/recovery-plans/SVC-PAY-001",
        json={
            "scenario": "enterprise",
            "target_rto_minutes": 200.0,
            "target_rpo_minutes": 5.0,
            "mtpd_minutes": 60.0,
        },
    )
    assert bad_plan.status_code == 422

    # Valid update in demo viewer mode recomputes cleanly without mutating shared DB
    ok_plan = client.patch(
        "/api/v1/resilience/recovery-plans/SVC-PAY-001",
        json={
            "scenario": "enterprise",
            "target_rto_minutes": 45.0,
            "target_rpo_minutes": 15.0,
            "mtpd_minutes": 90.0,
        },
    )
    assert ok_plan.status_code == 200
    assert ok_plan.json()["simulated_only"] is True
    assert ok_plan.json()["service"]["target_rto_minutes"] == 45.0

    # 7. Infrastructure Map Resilience Overlay
    graph = client.get(
        "/api/v1/infrastructure/graph?scenario=enterprise&expanded_groups=aws:managed_database&include_resilience=true"
    )
    assert graph.status_code == 200
    g_body = graph.json()
    assert len(g_body["resource_nodes"]) > 0
    first_node = g_body["resource_nodes"][0]
    assert first_node["availability_model"] is not None
    assert first_node["primary_zone"] is not None
    rel_types = {e["relationship_type"] for e in g_body["edges"]}
    assert "recovery_dependency" in rel_types or "replicates_backup" in rel_types


def test_simulation_engines_reject_invalid_actions() -> None:
    with pytest.raises(ValueError, match="Unsupported resource simulation action"):
        simulate_resource_action(
            profiles=[],
            backup_summary={
                "backup_coverage_pct": 0.0,
                "unknown_restoration_tests": 0,
                "separate_controls": {"restoration_testing_coverage_pct": 0.0},
            },
            recovery_summary={
                "rto_compliance_pct": 0.0,
                "rpo_compliance_pct": 0.0,
                "dependency_resilient_pct": 0.0,
                "unknown_evidence_services": 0,
            },
            weights=ResilienceWeights(),
            action="invalid_action",
        )

    with pytest.raises(ValueError, match="Unsupported backup simulation action"):
        simulate_backup_action(
            backups=[],
            eligible_resource_uids=set(),
            profiles=[],
            recovery_summary={
                "rto_compliance_pct": 0.0,
                "rpo_compliance_pct": 0.0,
                "dependency_resilient_pct": 0.0,
                "unknown_evidence_services": 0,
            },
            weights=ResilienceWeights(),
            action="invalid_action",
        )
