from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.engines.bia_continuity_engine import (
    calculate_financial_downtime_loss,
    calculate_quantitative_risk,
)
from app.engines.report_engine import REPORT_CATALOG


def test_financial_downtime_calculator_prevents_double_counting() -> None:
    """Verify CAD downtime calculation and explicit overlap deduplication."""
    res = calculate_financial_downtime_loss(
        avg_hourly_revenue_cad=50_000.0,
        revenue_affected_pct=80.0,
        affected_employees=100,
        avg_hourly_employee_cost_cad=60.0,
        productivity_loss_pct=50.0,
        downtime_hours=4.0,
        recovery_expenses_cad=15_000.0,
        contractual_penalties_cad=10_000.0,
        lost_data_recovery_cad=5_000.0,
        revenue_staff_overlap_pct=25.0,
    )
    r = res["results"]
    # Revenue loss = 50,000 * 0.80 * 4 = 160,000 CAD
    assert r["revenue_loss_cad"] == pytest.approx(160_000.0)
    # Gross productivity = 100 * 60 * 0.50 * 4 = 12,000 CAD
    assert r["gross_productivity_loss_cad"] == pytest.approx(12_000.0)
    # Overlap deduction = 25% of 12,000 = 3,000 CAD -> Net productivity = 9,000 CAD
    assert r["overlap_deduction_cad"] == pytest.approx(3_000.0)
    assert r["productivity_loss_cad"] == pytest.approx(9_000.0)
    assert r["direct_recovery_expenditure_cad"] == pytest.approx(30_000.0)
    assert r["total_business_impact_cad"] == pytest.approx(199_000.0)
    assert r["cost_per_minute_cad"] == pytest.approx(199_000.0 / 240.0, abs=0.05)
    assert len(res["duration_comparison"]) == 6


def test_quantitative_risk_sle_ale_rosi_and_zero_cost_handling() -> None:
    """Verify exact SLE, ALE, ROSI formulas plus zero-cost and missing-data edge cases."""
    res = calculate_quantitative_risk(
        asset_value_cad=1_000_000.0,
        exposure_factor=0.40,
        aro_before=0.50,
        exposure_factor_after=0.20,
        aro_after=0.25,
        annual_control_cost_cad=50_000.0,
    )
    # SLE_before = 400,000; ALE_before = 200,000
    # SLE_after = 200,000; ALE_after = 50,000
    # Loss reduction = 150,000; Net benefit = 100,000; ROSI = (100,000 / 50,000) * 100 = 200%
    assert res["before"]["sle_cad"] == pytest.approx(400_000.0)
    assert res["before"]["ale_cad"] == pytest.approx(200_000.0)
    assert res["after"]["sle_cad"] == pytest.approx(200_000.0)
    assert res["after"]["ale_cad"] == pytest.approx(50_000.0)
    assert res["comparison"]["annualized_loss_reduction_cad"] == pytest.approx(150_000.0)
    assert res["comparison"]["net_annual_benefit_cad"] == pytest.approx(100_000.0)
    assert res["comparison"]["rosi_pct"] == pytest.approx(200.0)
    assert len(res["sensitivity"]) == 6

    # Zero-cost control must not divide by zero, and missing post-control values emit warnings
    zero_cost = calculate_quantitative_risk(
        asset_value_cad=500_000.0,
        exposure_factor=0.30,
        aro_before=0.40,
        exposure_factor_after=None,
        aro_after=None,
        annual_control_cost_cad=0.0,
    )
    assert zero_cost["comparison"]["rosi_pct"] is None
    assert "Zero-Cost" in zero_cost["comparison"]["rosi_display"]
    assert len(zero_cost["warnings"]) == 3


def test_phase3_api_bia_bcp_optimizer_executive_and_7_new_reports(client: TestClient) -> None:
    """End-to-end API validation for BIA, Financial, SLE/ALE, BCP, Optimizer, Executive & PDFs."""
    # 1. BIA 4-tier classification & downstream cascade blast radius
    bia_resp = client.get("/api/v1/resilience/bia?scenario=enterprise")
    assert bia_resp.status_code == 200
    bia = bia_resp.json()
    assert len(bia["tiers"]) == 4
    assert bia["summary"]["tier_1_count"] >= 1
    assert bia["summary"]["tier_4_count"] >= 1
    idm = next(s for s in bia["services"] if s["service_uid"] == "SVC-IDM-004")
    assert len(idm["downstream_impacted_services"]) >= 4

    # 2. Financial Loss & Quantitative Risk endpoints
    fin_resp = client.post(
        "/api/v1/resilience/bia/financial-loss",
        json={"scenario": "enterprise", "downtime_hours": 6.0},
    )
    assert fin_resp.status_code == 200
    assert fin_resp.json()["currency"] == "CAD"
    assert len(fin_resp.json()["strategy_comparison"]) == 6

    q_resp = client.post(
        "/api/v1/resilience/bia/quantitative-risk",
        json={"asset_value_cad": 800_000.0, "exposure_factor": 0.3, "aro_before": 0.5},
    )
    assert q_resp.status_code == 200
    assert q_resp.json()["before"]["ale_cad"] == pytest.approx(120_000.0)

    # 3. Business Continuity Plan endpoint
    bcp_resp = client.get("/api/v1/resilience/bcp?scenario=financial")
    assert bcp_resp.status_code == 200
    bcp = bcp_resp.json()
    assert len(bcp["response_team"]) >= 4
    assert len(bcp["escalation_procedures"]) == 4
    assert len(bcp["recovery_validation_checklist"]) >= 4

    # 4. DR Strategy Optimizer — Feasible case AND Explicit Infeasible case
    feas_resp = client.post(
        "/api/v1/resilience/optimizer",
        json={
            "scenario": "startup",
            "monthly_budget_cad": 250_000.0,
            "max_downtime_minutes": 180.0,
            "max_data_loss_minutes": 60.0,
            "business_criticality": "high",
            "min_availability_pct": 99.5,
        },
    )
    assert feas_resp.status_code == 200
    assert feas_resp.json()["feasible"] is True
    assert feas_resp.json()["recommended_strategy"] is not None

    infeas_resp = client.post(
        "/api/v1/resilience/optimizer",
        json={
            "scenario": "enterprise",
            "monthly_budget_cad": 500.0,
            "max_downtime_minutes": 2.0,
            "max_data_loss_minutes": 0.5,
            "business_criticality": "critical",
            "min_availability_pct": 99.99,
        },
    )
    assert infeas_resp.status_code == 200
    infeas = infeas_resp.json()
    assert infeas["feasible"] is False
    assert infeas["recommended_strategy"] is None
    assert infeas["infeasibility_report"]["status"] == "INFEASIBLE"

    # 5. Executive Cloud Resilience Dashboard
    exec_resp = client.get("/api/v1/resilience/executive?scenario=enterprise")
    assert exec_resp.status_code == 200
    exec_body = exec_resp.json()
    assert "never blended" in exec_body["distinct_score_notice"]
    assert 0.0 <= exec_body["kpis"]["security_posture_score"] <= 100.0
    assert 0.0 <= exec_body["kpis"]["resilience_readiness_score"] <= 100.0
    assert 0.0 <= exec_body["kpis"]["business_continuity_readiness"] <= 100.0
    assert exec_body["kpis"]["estimated_annualized_loss_cad"] > 0.0

    # 6. Verify all 15 report types (8 v1.0 + 7 new v2.0 Phase 3 PDFs & CSVs)
    assert len(REPORT_CATALOG) == 15
    phase3_reports = (
        "business_impact_analysis",
        "business_continuity_plan",
        "disaster_recovery_plan",
        "financial_risk_assessment",
        "backup_restoration_readiness",
        "recovery_strategy_comparison",
        "executive_cloud_resilience",
    )
    for rtype in phase3_reports:
        pdf_resp = client.get(f"/api/v1/reports/download?report_type={rtype}&format=pdf")
        assert pdf_resp.status_code == 200
        assert pdf_resp.content.startswith(b"%PDF-")
        assert len(pdf_resp.content) > 1500

        csv_resp = client.get(f"/api/v1/reports/download?report_type={rtype}&format=csv")
        assert csv_resp.status_code == 200
        assert len(csv_resp.text) > 100
