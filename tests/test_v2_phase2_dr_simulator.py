from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.engines.dr_simulator_engine import (
    DISASTER_SCENARIOS,
    DR_EXERCISES,
    RECOVERY_STRATEGIES,
    compare_recovery_strategies,
    run_virtual_dr_exercise,
    simulate_disaster_recovery,
)

VALID_NODE_STATES = {"healthy", "degraded", "offline", "recovering", "restored"}


def _sample_context(*, broken_chains: int = 0, immutability_pct: float = 90.0):
    profiles = [
        {
            "resource_type": "virtual_machine",
            "load_balanced": True,
            "multi_zone": True,
            "multi_region": False,
            "is_single_point_of_failure": False,
            "monthly_cost_usd": 400.0,
        },
        {
            "resource_type": "managed_database",
            "load_balanced": False,
            "multi_zone": False,
            "multi_region": False,
            "is_single_point_of_failure": True,
            "monthly_cost_usd": 900.0,
        },
        {
            "resource_type": "storage_bucket",
            "load_balanced": False,
            "multi_zone": True,
            "multi_region": True,
            "is_single_point_of_failure": False,
            "monthly_cost_usd": 300.0,
        },
    ]
    backup_summary = {
        "backup_coverage_pct": 85.0,
        "total_backup_jobs": 20,
        "broken_chains": broken_chains,
        "verified_restorable_jobs": 14,
        "separate_controls": {
            "immutability_coverage_pct": immutability_pct,
            "restoration_testing_coverage_pct": 70.0,
        },
    }
    recovery_eval = {
        "summary": {
            "total_services": 2,
            "unknown_evidence_services": 1,
        },
        "services": [
            {
                "service_uid": "SVC-PAY-001",
                "name": "Payment Processing",
                "business_criticality": "critical",
                "recovery_priority": 1,
                "target_rto_minutes": 15.0,
                "target_rpo_minutes": 5.0,
                "mtpd_minutes": 60.0,
            },
            {
                "service_uid": "SVC-FST-005",
                "name": "File Storage",
                "business_criticality": "high",
                "recovery_priority": 5,
                "target_rto_minutes": 120.0,
                "target_rpo_minutes": 60.0,
                "mtpd_minutes": 480.0,
            },
        ],
    }
    return profiles, backup_summary, recovery_eval


def test_failover_sequencing_states_and_manual_overhead() -> None:
    """Verify chronological 7-stage failover/failback sequence and manual failover overhead."""
    profiles, bkp, rec = _sample_context()

    auto_sim = simulate_disaster_recovery(
        scenario_slug="enterprise",
        scenario_name="Enterprise",
        profiles=profiles,
        backup_summary=bkp,
        recovery_eval=rec,
        disaster_type="cloud_region_outage",
        recovery_strategy="warm_standby",
        failover_mode="automatic",
    )
    manual_sim = simulate_disaster_recovery(
        scenario_slug="enterprise",
        scenario_name="Enterprise",
        profiles=profiles,
        backup_summary=bkp,
        recovery_eval=rec,
        disaster_type="cloud_region_outage",
        recovery_strategy="warm_standby",
        failover_mode="manual",
    )

    assert len(auto_sim["timeline"]) == 7
    times = [stage["elapsed_minutes"] for stage in auto_sim["timeline"]]
    assert times == sorted(times)
    assert times[0] == 0.0
    assert times[-1] == auto_sim["metrics"]["full_failback_minutes"]

    # Every node state across all 7 phases must belong to the 5 allowed operational states
    for stage in auto_sim["timeline"]:
        assert len(stage["nodes"]) == 9
        assert len(stage["edges"]) == 9
        for node in stage["nodes"]:
            assert node["state"] in VALID_NODE_STATES

    # Failback stage restores primary region nodes
    final_states = {n["id"]: n["state"] for n in auto_sim["timeline"][-1]["nodes"]}
    assert final_states["primary_server"] == "restored"
    assert final_states["primary_db"] == "restored"

    # Manual failover adds human coordination latency over automatic
    assert (
        manual_sim["metrics"]["simulated_recovery_minutes"]
        > auto_sim["metrics"]["simulated_recovery_minutes"]
    )


def test_backup_chain_and_immutability_penalties_impact_recovery() -> None:
    """Verify broken backup chains and weak immutability increase recovery duration & data loss."""
    profiles, bkp_healthy, rec = _sample_context(broken_chains=0, immutability_pct=100.0)
    _, bkp_impaired, _ = _sample_context(broken_chains=8, immutability_pct=20.0)

    clean = simulate_disaster_recovery(
        scenario_slug="financial",
        scenario_name="Financial",
        profiles=profiles,
        backup_summary=bkp_healthy,
        recovery_eval=rec,
        disaster_type="ransomware_disruption",
        recovery_strategy="backup_and_restore",
        failover_mode="automatic",
    )
    impaired = simulate_disaster_recovery(
        scenario_slug="financial",
        scenario_name="Financial",
        profiles=profiles,
        backup_summary=bkp_impaired,
        recovery_eval=rec,
        disaster_type="ransomware_disruption",
        recovery_strategy="backup_and_restore",
        failover_mode="automatic",
    )

    assert (
        impaired["metrics"]["simulated_recovery_minutes"]
        > clean["metrics"]["simulated_recovery_minutes"]
    )
    assert (
        impaired["metrics"]["estimated_data_loss_minutes"]
        > clean["metrics"]["estimated_data_loss_minutes"]
    )
    assert impaired["metrics"]["services_restored_pct"] < clean["metrics"]["services_restored_pct"]
    assert impaired["metrics"]["backup_chain_penalty_minutes"] > 0
    assert impaired["metrics"]["immutability_penalty_minutes"] > 0


def test_strategy_comparison_and_cost_speed_tradeoffs() -> None:
    """Verify all 6 strategies compare cleanly under identical conditions."""
    profiles, bkp, rec = _sample_context()
    comp = compare_recovery_strategies(
        scenario_slug="enterprise",
        scenario_name="Enterprise",
        profiles=profiles,
        backup_summary=bkp,
        recovery_eval=rec,
        disaster_type="availability_zone_failure",
        failover_mode="automatic",
    )
    assert len(comp["comparisons"]) == 6
    assert len(comp["recommendations"]) == 3
    by_id = {c["strategy_id"]: c for c in comp["comparisons"]}

    # Active-active recovers faster than backup_and_restore, but costs more per month
    assert (
        by_id["active_active"]["recovery_duration_minutes"]
        < by_id["backup_and_restore"]["recovery_duration_minutes"]
    )
    assert (
        by_id["active_active"]["monthly_infrastructure_cost_usd"]
        > by_id["backup_and_restore"]["monthly_infrastructure_cost_usd"]
    )
    assert (
        by_id["active_active"]["estimated_data_loss_minutes"]
        < by_id["backup_and_restore"]["estimated_data_loss_minutes"]
    )


def test_dr_api_endpoints_all_scenarios_exercises_and_baseline_isolation(
    client: TestClient,
) -> None:
    """End-to-end API test for catalog, all 9 disasters, comparison, 4 exercises, and isolation."""
    # Capture baseline before running DR simulations
    res_before = client.get("/api/v1/resilience/resources?scenario=enterprise").json()["summary"]
    bkp_before = client.get("/api/v1/resilience/backups?scenario=enterprise").json()["summary"]

    cat = client.get("/api/v1/resilience/dr/catalog?scenario=enterprise")
    assert cat.status_code == 200
    cat_body = cat.json()
    assert len(cat_body["disasters"]) == 9
    assert len(cat_body["strategies"]) == 6
    assert len(cat_body["exercises"]) == 4

    # Run all 9 fictional disaster scenarios cleanly
    for disaster_id in DISASTER_SCENARIOS:
        resp = client.post(
            "/api/v1/resilience/dr/simulate",
            json={
                "scenario": "enterprise",
                "disaster_type": disaster_id,
                "recovery_strategy": "warm_standby",
                "failover_mode": "automatic",
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["timeline"]) == 7
        assert len(body["service_outcomes"]) == 7

    # Strategy comparison endpoint
    cmp_resp = client.post(
        "/api/v1/resilience/dr/compare",
        json={
            "scenario": "financial",
            "disaster_type": "database_corruption",
            "failover_mode": "manual",
        },
    )
    assert cmp_resp.status_code == 200
    assert len(cmp_resp.json()["comparisons"]) == 6

    # All 4 virtual DR exercises
    for ex_id in DR_EXERCISES:
        ex_resp = client.post(
            "/api/v1/resilience/dr/exercise",
            json={
                "scenario": "enterprise",
                "exercise_type": ex_id,
                "disaster_type": "ransomware_disruption",
                "recovery_strategy": "hot_standby",
            },
        )
        assert ex_resp.status_code == 200
        ex_body = ex_resp.json()
        assert 0.0 <= ex_body["readiness_score"] <= 100.0
        assert len(ex_body["checkpoints"]) == 5
        assert "100% Virtual Exercise" in ex_body["virtual_safety_notice"]

    # Confirm baseline synthetic records remain 100% unchanged after all DR simulations/exercises
    res_after = client.get("/api/v1/resilience/resources?scenario=enterprise").json()["summary"]
    bkp_after = client.get("/api/v1/resilience/backups?scenario=enterprise").json()["summary"]
    assert res_after["total_monthly_cost_usd"] == res_before["total_monthly_cost_usd"]
    assert res_after["single_points_of_failure"] == res_before["single_points_of_failure"]
    assert bkp_after["total_backup_jobs"] == bkp_before["total_backup_jobs"]


def test_dr_engine_rejects_invalid_inputs() -> None:
    profiles, bkp, rec = _sample_context()
    with pytest.raises(ValueError, match="Unknown disaster scenario"):
        simulate_disaster_recovery(
            scenario_slug="enterprise",
            scenario_name="Enterprise",
            profiles=profiles,
            backup_summary=bkp,
            recovery_eval=rec,
            disaster_type="meteor_strike",
            recovery_strategy="warm_standby",
        )
    with pytest.raises(ValueError, match="Unknown recovery strategy"):
        simulate_disaster_recovery(
            scenario_slug="enterprise",
            scenario_name="Enterprise",
            profiles=profiles,
            backup_summary=bkp,
            recovery_eval=rec,
            disaster_type="power_outage",
            recovery_strategy="magic_teleporter",
        )
    with pytest.raises(ValueError, match="Unknown virtual DR exercise type"):
        run_virtual_dr_exercise(
            scenario_slug="enterprise",
            scenario_name="Enterprise",
            profiles=profiles,
            backup_summary=bkp,
            recovery_eval=rec,
            exercise_type="live_prod_kill",
            disaster_type="power_outage",
            recovery_strategy=next(iter(RECOVERY_STRATEGIES)),
        )
