from __future__ import annotations

import time

import pytest

from app.engines.research_engine import (
    ALL_ALGORITHMS,
    compute_summary_and_paired_statistics,
    evaluate_trial,
    prepare_synthetic_dataset,
    run_sensitivity_analysis,
)


def test_dataset_reproducibility_and_checksums():
    ds_a = prepare_synthetic_dataset(scenario_slug="enterprise", dataset_size=100, seed=1001)
    ds_b = prepare_synthetic_dataset(scenario_slug="enterprise", dataset_size=100, seed=1001)
    ds_c = prepare_synthetic_dataset(scenario_slug="enterprise", dataset_size=100, seed=1002)

    assert ds_a.checksum == ds_b.checksum
    assert ds_a.checksum != ds_c.checksum
    assert ds_a.total_baseline_impact > 0.0
    assert len(ds_a.bundles) > 0


def test_all_five_algorithms_respect_budget_and_determinism():
    prep = prepare_synthetic_dataset(scenario_slug="startup", dataset_size=100, seed=1005)
    budget_cad = 3500.0
    for alg in ALL_ALGORITHMS:
        t1 = evaluate_trial(
            prep,
            algorithm=alg,
            budget_cad=budget_cad,
            budget_label="$3,500",
            measure_memory=True,
        )
        t2 = evaluate_trial(
            prep,
            algorithm=alg,
            budget_cad=budget_cad,
            budget_label="$3,500",
            measure_memory=False,
        )
        # Strict budget enforcement
        assert t1["budget_consumed_cad"] <= budget_cad + 1e-6
        assert 0.0 <= t1["budget_utilization_pct"] <= 100.01
        assert t1["remaining_risk_index"] <= 100.0
        # Exact determinism across repeated runs (including random_baseline)
        assert t1["selected_resource_uids"] == t2["selected_resource_uids"]
        assert t1["independent_impact_reduction"] == t2["independent_impact_reduction"]
        assert t1["total_risk_reduction"] == t2["total_risk_reduction"]

    # Zero-budget boundary
    z = evaluate_trial(prep, algorithm="knapsack_01", budget_cad=0.0, budget_label="$0")
    assert z["budget_consumed_cad"] == 0.0
    assert z["independent_impact_reduction"] == 0.0
    assert z["resources_improved"] == 0


def test_paired_statistics_confidence_intervals_and_holm_correction():
    trials = []
    for seed in range(1000, 1012):
        prep = prepare_synthetic_dataset(scenario_slug="startup", dataset_size=100, seed=seed)
        for alg in ALL_ALGORITHMS:
            trials.append(
                evaluate_trial(
                    prep,
                    algorithm=alg,
                    budget_cad=4000.0,
                    budget_label="$4,000",
                    measure_memory=False,
                )
            )

    stats = compute_summary_and_paired_statistics(trials, metric="independent_impact_reduction")
    assert len(stats["descriptive"]) == 5
    for row in stats["descriptive"]:
        assert row["n"] == 12
        assert row["min"] <= row["q1"] <= row["median"] <= row["q3"] <= row["max"]
        assert row["ci95_low"] <= row["mean"] <= row["ci95_high"]
        assert row["iqr"] == pytest.approx(row["q3"] - row["q1"], abs=0.02)

    assert len(stats["paired_comparisons"]) == 4
    for comp in stats["paired_comparisons"]:
        assert comp["n_pairs"] == 12
        assert 0.0 <= comp["raw_p_value"] <= 1.0
        assert 0.0 <= comp["p_adjusted_holm"] <= 1.0
        assert comp["p_adjusted_holm"] >= comp["raw_p_value"] - 1e-6
        assert comp["diff_ci95_low"] <= comp["mean_difference"] <= comp["diff_ci95_high"]


def test_sensitivity_analysis_validation_and_alternative_models():
    with pytest.raises(ValueError, match="sum to 1.0"):
        run_sensitivity_analysis(
            custom_weights={
                "w_severity": 0.50,
                "w_criticality": 0.50,
                "w_sensitivity": 0.10,
                "w_exposure": 0.0,
                "w_control_gap": 0.0,
            },
        )

    res = run_sensitivity_analysis(
        scenario_slug="startup",
        dataset_size=100,
        budget_cad=4000.0,
        num_seeds=4,
        custom_weights={
            "w_severity": 0.15,
            "w_criticality": 0.35,
            "w_sensitivity": 0.25,
            "w_exposure": 0.15,
            "w_control_gap": 0.10,
        },
        missing_data_strategy="penalize_unknown",
        aggregation_method="probabilistic_union",
    )
    assert -1.0 <= res["spearman_rank_rho"] <= 1.0
    assert -1.0 <= res["kendall_rank_tau"] <= 1.0
    assert len(res["comparison_rows"]) == 5


def test_research_api_pilot_run_compare_cancel_and_all_exports(client):
    # 1. Metadata
    m = client.get("/api/v1/research/metadata")
    assert m.status_code == 200
    assert len(m.json()["algorithms"]) == 5

    # 2. Pilot estimator
    p = client.post(
        "/api/v1/research/pilot",
        json={
            "scenarios": ["startup"],
            "dataset_sizes": [100],
            "budget_mode": "fixed_cad",
            "budgets": [2500.0],
            "algorithms": list(ALL_ALGORITHMS),
            "full_num_seeds": 30,
            "seed_start": 1000,
        },
    )
    assert p.status_code == 200
    assert p.json()["pilot_trials_executed"] == 15
    assert p.json()["estimated_full_runtime_seconds"] >= 0.0

    # 3. Synchronous experiment run (Normalized % budgets)
    r1 = client.post(
        "/api/v1/research/runs",
        json={
            "name": "Phase 7 Automated Test Run A",
            "mode": "quick",
            "scenarios": ["startup"],
            "dataset_sizes": [100],
            "budget_mode": "normalized_pct",
            "budgets": [25.0, 50.0],
            "algorithms": list(ALL_ALGORITHMS),
            "num_seeds": 3,
            "seed_start": 1000,
            "run_sync": True,
        },
    )
    assert r1.status_code == 200
    run_id = r1.json()["id"]
    assert r1.json()["status"] == "completed"
    assert r1.json()["total_trials"] == 30

    # 4. Detail + all 8 chart bundles
    det = client.get(f"/api/v1/research/runs/{run_id}")
    assert det.status_code == 200
    d_body = det.json()
    assert len(d_body["charts"]["bar_comparison"]) == 5
    assert len(d_body["charts"]["budget_curve"]) == 2
    assert len(d_body["charts"]["box_plot"]) == 5
    assert len(d_body["charts"]["confidence_intervals"]) == 5
    assert len(d_body["charts"]["efficiency_heatmap"]) == 5
    assert len(d_body["dataset_checksums"]) == 3

    # 5. All 4 export kinds
    for kind, ctype in (
        ("raw_csv", "text/csv"),
        ("summary_csv", "text/csv"),
        ("config_json", "application/json"),
        ("report_pdf", "application/pdf"),
    ):
        ex = client.get(f"/api/v1/research/runs/{run_id}/export?kind={kind}")
        assert ex.status_code == 200
        assert ctype in ex.headers["content-type"]
        if kind == "report_pdf":
            assert ex.content.startswith(b"%PDF-")
            assert len(ex.content) > 2500

    # 6. Second run & Compare endpoint
    r2 = client.post(
        "/api/v1/research/runs",
        json={
            "name": "Phase 7 Automated Test Run B",
            "mode": "quick",
            "scenarios": ["startup"],
            "dataset_sizes": [100],
            "budget_mode": "fixed_cad",
            "budgets": [2500.0],
            "algorithms": list(ALL_ALGORITHMS),
            "num_seeds": 3,
            "seed_start": 1000,
            "run_sync": True,
        },
    )
    assert r2.status_code == 200
    cmp_resp = client.get(f"/api/v1/research/compare?run_a={run_id}&run_b={r2.json()['id']}")
    assert cmp_resp.status_code == 200
    assert len(cmp_resp.json()["comparison"]) == 5

    # 7. Background run & safe cancellation
    bg = client.post(
        "/api/v1/research/runs",
        json={
            "name": "Cancellation Safety Check",
            "mode": "full",
            "scenarios": ["enterprise"],
            "dataset_sizes": [300],
            "budget_mode": "fixed_cad",
            "budgets": [5000.0, 10000.0],
            "algorithms": list(ALL_ALGORITHMS),
            "num_seeds": 15,
            "seed_start": 2000,
            "run_sync": False,
        },
    )
    assert bg.status_code == 200
    bg_id = bg.json()["id"]
    cancel = client.post(f"/api/v1/research/runs/{bg_id}/cancel")
    assert cancel.status_code == 200
    assert cancel.json()["status"] == "cancelled"
    time.sleep(0.25)

    # 8. Sensitivity API
    sens = client.post(
        "/api/v1/research/sensitivity",
        json={
            "scenario_slug": "startup",
            "dataset_size": 100,
            "budget_cad": 3500.0,
            "num_seeds": 3,
            "w_severity": 0.20,
            "w_criticality": 0.30,
            "w_sensitivity": 0.25,
            "w_exposure": 0.15,
            "w_control_gap": 0.10,
        },
    )
    assert sens.status_code == 200
    assert len(sens.json()["comparison_rows"]) == 5


def test_knapsack_maintains_optimality_at_large_normalized_budget():
    """Verify exact 0/1 Knapsack does not truncate capacity on N=1,000 at 75% budget."""
    prep = prepare_synthetic_dataset(
        scenario_slug="enterprise",
        dataset_size=1000,
        seed=1000,
    )
    budget_75 = round(prep.total_remediation_cost_cad * 0.75, 2)
    knap = evaluate_trial(
        prep,
        algorithm="knapsack_01",
        budget_cad=budget_75,
        budget_label="75%",
        measure_memory=False,
    )
    greedy = evaluate_trial(
        prep,
        algorithm="risk_per_effort",
        budget_cad=budget_75,
        budget_label="75%",
        measure_memory=False,
    )
    assert knap["budget_consumed_cad"] <= budget_75 + 1e-6
    assert knap["total_risk_reduction"] >= greedy["total_risk_reduction"] - 1e-3
    assert knap["budget_utilization_pct"] >= 98.0
