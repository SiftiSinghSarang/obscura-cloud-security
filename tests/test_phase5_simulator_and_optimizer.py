from __future__ import annotations

import copy
import csv
import io

import pytest
from fastapi.testclient import TestClient

from app.engines.policy_engine import load_policies
from app.engines.prioritizer_engine import (
    solve_exhaustive_optimal,
    solve_knapsack_01,
)
from app.engines.risk_engine import RiskModelSettings
from app.engines.simulator_engine import SimulationControls, run_what_if_simulation
from app.engines.synthetic_generator import generate_synthetic_environment


def test_what_if_simulation_determinism_isolation_bounds_and_conflicts() -> None:
    env = generate_synthetic_environment("startup", seed=101)
    policies = load_policies()
    risk_cfg = RiskModelSettings()
    original_snapshot = copy.deepcopy(env.resources)

    controls = SimulationControls(
        encryption_target_pct=95.0,
        mfa_target_pct=98.0,
        backup_target_pct=90.0,
        logging_target_pct=90.0,
        complete_access_reviews=True,
        reduce_unnecessary_permissions=True,
        deactivate_inactive_accounts=True,
    )

    run1 = run_what_if_simulation(
        scenario_slug="startup",
        seed=101,
        resources=env.resources,
        policies=policies,
        risk_cfg=risk_cfg,
        controls=controls,
    )
    run2 = run_what_if_simulation(
        scenario_slug="startup",
        seed=101,
        resources=env.resources,
        policies=policies,
        risk_cfg=risk_cfg,
        controls=controls,
    )

    # 1. Baseline dataset strictly unmutated
    assert env.resources == original_snapshot

    # 2. Identical inputs produce bit-for-bit identical outputs
    assert run1.current.posture_score == run2.current.posture_score
    assert run1.simulated.posture_score == run2.simulated.posture_score
    assert run1.affected_resources == run2.affected_resources
    assert run1.estimated_effort_hours == run2.estimated_effort_hours

    # 3. Bounds & directional improvement verified
    assert 0.0 <= run1.current.posture_score <= 100.0
    assert 0.0 <= run1.simulated.posture_score <= 100.0
    assert run1.simulated.posture_score > run1.current.posture_score
    assert run1.simulated.critical_findings <= run1.current.critical_findings

    # 4. Conflicting target below baseline is flagged without downgrading security
    below_ctrl = SimulationControls(encryption_target_pct=10.0, mfa_target_pct=10.0)
    below_run = run_what_if_simulation(
        scenario_slug="startup",
        seed=101,
        resources=env.resources,
        policies=policies,
        risk_cfg=risk_cfg,
        controls=below_ctrl,
    )
    assert len(below_run.conflicts) >= 1
    assert below_run.simulated.posture_score == below_run.current.posture_score


@pytest.mark.parametrize("capacity", [0, 5, 11, 18, 25])
def test_knapsack_01_matches_exhaustive_enumeration_global_optimum(capacity: int) -> None:
    """Verify exact 0/1 Knapsack DP matches brute-force O(2^n) exhaustive optimum."""
    small_items = [
        ("r-01", 3, 24.5),
        ("r-02", 4, 31.0),
        ("r-03", 2, 18.2),
        ("r-04", 6, 48.0),
        ("r-05", 5, 42.3),
        ("r-06", 7, 51.5),
        ("r-07", 2, 16.0),
        ("r-08", 8, 63.4),
        ("r-09", 4, 29.8),
        ("r-10", 3, 27.1),
    ]
    item_val_by_id = {iid: val for iid, _, val in small_items}
    item_wt_by_id = {iid: wt for iid, wt, _ in small_items}

    exhaustive_val, _ = solve_exhaustive_optimal(small_items, capacity)
    dp_ids = solve_knapsack_01(small_items, capacity)
    dp_val = round(sum(item_val_by_id[iid] for iid in dp_ids), 4)
    dp_wt = sum(item_wt_by_id[iid] for iid in dp_ids)

    assert dp_wt <= capacity
    assert dp_val == pytest.approx(exhaustive_val, abs=1e-4)


def test_optimizer_budget_constraints_zero_budget_and_performance(client: TestClient) -> None:
    # 1. Zero-budget boundary condition
    zero = client.post(
        "/api/v1/simulator/optimize",
        json={"scenario": "startup", "budget_cad": 0, "max_hours": 0},
    )
    assert zero.status_code == 200
    z_body = zero.json()
    assert len(z_body["strategies"]) == 4
    for st in z_body["strategies"]:
        assert st["total_risk_reduction"] == 0.0
        assert st["budget_consumed_cad"] == 0.0
        assert st["engineering_hours_used"] == 0.0
        assert st["total_findings_resolved"] == 0

    # 2. Realistic constrained budget across both Startup (300) and Enterprise (540)
    for slug in ("startup", "enterprise"):
        resp = client.post(
            "/api/v1/simulator/optimize",
            json={"scenario": slug, "budget_cad": 12000.0, "max_hours": 90.0},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["strategies"]) == 4
        assert len(body["investment_curve"]) == 6
        for st in body["strategies"]:
            assert st["budget_consumed_cad"] <= 12000.01
            assert st["engineering_hours_used"] <= 90.01
            assert 0.0 <= st["projected_posture_score"] <= 100.0
            assert st["total_risk_reduction"] >= 0.0
            assert st["execution_time_ms"] < 2000.0


def test_presets_saved_scenarios_crud_and_exports(client: TestClient) -> None:
    # 1. Predefined 3 scenarios
    presets = client.get("/api/v1/simulator/presets?scenario=startup")
    assert presets.status_code == 200
    p_list = presets.json()
    assert [p["key"] for p in p_list] == [
        "minimum_investment",
        "balanced_security",
        "comprehensive_security",
    ]
    assert p_list[2]["summary"]["projected_posture"] >= p_list[0]["summary"]["projected_posture"]

    # 2. Save scenario -> List -> Duplicate -> Export JSON -> Export CSV -> Delete
    baseline_ov = client.get("/api/v1/overview?scenario=startup").json()

    saved = client.post(
        "/api/v1/simulator/scenarios",
        json={
            "scenario": "startup",
            "name": "Phase 5 Hardening Plan",
            "description": "Balanced encryption and MFA rollout",
            "encryption_target_pct": 95,
            "mfa_target_pct": 100,
            "complete_access_reviews": True,
        },
    )
    assert saved.status_code == 201
    sim_id = saved.json()["id"]
    assert saved.json()["name"] == "Phase 5 Hardening Plan"

    listed = client.get("/api/v1/simulator/scenarios?scenario=startup").json()
    assert any(item["id"] == sim_id for item in listed)

    dup = client.post(f"/api/v1/simulator/scenarios/{sim_id}/duplicate")
    assert dup.status_code == 201
    dup_id = dup.json()["id"]
    assert "(Copy)" in dup.json()["name"]

    exp_json = client.get(f"/api/v1/simulator/scenarios/{sim_id}/export?format=json")
    assert exp_json.status_code == 200
    assert exp_json.json()["application"] == "OBSCURA"
    assert exp_json.json()["simulation_id"] == sim_id

    exp_csv = client.get(f"/api/v1/simulator/scenarios/{sim_id}/export?format=csv")
    assert exp_csv.status_code == 200
    assert "text/csv" in exp_csv.headers["content-type"]
    rows = list(csv.DictReader(io.StringIO(exp_csv.text)))
    assert len(rows) >= 10

    assert client.delete(f"/api/v1/simulator/scenarios/{dup_id}").status_code == 200
    assert client.delete(f"/api/v1/simulator/scenarios/{sim_id}").status_code == 200

    # Baseline dataset unchanged after all simulations & saved scenario operations
    after_ov = client.get("/api/v1/overview?scenario=startup").json()
    assert after_ov["posture_score"] == baseline_ov["posture_score"]
    assert after_ov["severity_counts"] == baseline_ov["severity_counts"]
