from __future__ import annotations

import pytest

from app.engines.risk_engine import (
    FindingRiskResult,
    RiskModelSettings,
    aggregate_resource_risk,
    calculate_finding_risk,
    calculate_posture_score,
    classify_risk_tier,
    deduplicate_findings,
)


def test_weighted_finding_risk_exact_formula() -> None:
    cfg = RiskModelSettings()
    # Critical severity (96), critical business (95), restricted data (95),
    # public exposure (95), 80% control gap
    res = calculate_finding_risk(
        resource_uid="aws-db-0001",
        policy_code="OBS-ENC-001",
        severity="critical",
        business_criticality="critical",
        data_sensitivity="restricted",
        exposure_level="public",
        control_coverage_gap=80.0,
        settings=cfg,
    )
    expected = round(0.30 * 96 + 0.25 * 95 + 0.20 * 95 + 0.15 * 95 + 0.10 * 80, 2)
    assert res.risk_score == expected
    assert res.risk_tier == "critical"
    assert res.factor_breakdown["missing_data_applied"] is False
    assert "not an industry-certified" in res.factor_breakdown["disclaimer"].lower()


@pytest.mark.parametrize(
    ("score", "expected_tier"),
    [
        (0.0, "low"),
        (24.99, "low"),
        (25.0, "medium"),
        (49.99, "medium"),
        (50.0, "high"),
        (74.99, "high"),
        (75.0, "critical"),
        (100.0, "critical"),
    ],
)
def test_risk_tier_boundaries(score: float, expected_tier: str) -> None:
    assert classify_risk_tier(score) == expected_tier


def test_weight_and_parameter_validation() -> None:
    with pytest.raises(ValueError, match="sum to 1.00"):
        RiskModelSettings(
            w_severity=0.40,
            w_criticality=0.30,
            w_sensitivity=0.20,
            w_exposure=0.15,
            w_control_gap=0.10,
        )

    with pytest.raises(ValueError, match="between 0.0 and 1.0"):
        RiskModelSettings(
            w_severity=-0.10,
            w_criticality=0.45,
            w_sensitivity=0.25,
            w_exposure=0.25,
            w_control_gap=0.15,
        )

    with pytest.raises(ValueError, match="residual_alpha"):
        RiskModelSettings(residual_alpha=0.80)


def test_missing_data_strategies() -> None:
    # 1. Conservative midpoint (50/100 default)
    mid = calculate_finding_risk(
        resource_uid="gcp-stor-01",
        policy_code="OBS-ENC-001",
        severity="high",
        business_criticality="high",
        data_sensitivity="confidential",
        exposure_level="internal",
        control_coverage_gap=None,
        settings=RiskModelSettings(missing_data_strategy="conservative_midpoint"),
        has_missing_telemetry=True,
    )
    assert mid.factor_breakdown["missing_data_applied"] is True
    assert mid.factor_breakdown["control_gap"]["raw"] == 50.0

    # 2. Penalize unknown (75/100)
    pen = calculate_finding_risk(
        resource_uid="gcp-stor-01",
        policy_code="OBS-ENC-001",
        severity="high",
        business_criticality="high",
        data_sensitivity="confidential",
        exposure_level="internal",
        control_coverage_gap=None,
        settings=RiskModelSettings(missing_data_strategy="penalize_unknown"),
        has_missing_telemetry=True,
    )
    assert pen.factor_breakdown["control_gap"]["raw"] == 75.0
    assert pen.risk_score > mid.risk_score

    # 3. Exclude and flag (re-normalizes remaining 0.90 weights to 1.00)
    excl = calculate_finding_risk(
        resource_uid="gcp-stor-01",
        policy_code="OBS-ENC-001",
        severity="high",
        business_criticality="high",
        data_sensitivity="confidential",
        exposure_level="internal",
        control_coverage_gap=None,
        settings=RiskModelSettings(missing_data_strategy="exclude_and_flag"),
        has_missing_telemetry=True,
    )
    assert excl.factor_breakdown["control_gap"]["weight"] == 0.0
    assert excl.factor_breakdown["missing_data_applied"] is True
    renorm_weights = (
        excl.factor_breakdown["severity"]["weight"]
        + excl.factor_breakdown["business_criticality"]["weight"]
        + excl.factor_breakdown["data_sensitivity"]["weight"]
        + excl.factor_breakdown["exposure"]["weight"]
    )
    assert pytest.approx(renorm_weights, abs=1e-3) == 1.0


def test_deduplication_prevents_risk_inflation() -> None:
    f1 = FindingRiskResult("aws-1", "OBS-ENC-001", 82.0, "critical", {})
    f2_dup = FindingRiskResult("aws-1", "OBS-ENC-001", 82.0, "critical", {})
    f3 = FindingRiskResult("aws-1", "OBS-LOG-001", 50.0, "high", {})

    deduped = deduplicate_findings([f1, f2_dup, f3])
    assert len(deduped) == 2

    score_dedup = aggregate_resource_risk([f.risk_score for f in deduped])
    assert score_dedup == round(min(100.0, 82.0 + 0.15 * 50.0), 2)


def test_dominant_bounded_residual_vs_probabilistic_union() -> None:
    # 10 low-severity findings (score=22 each)
    ten_low = [22.0] * 10
    dom_res = aggregate_resource_risk(ten_low, method="dominant_bounded_residual", alpha=0.15)
    prob_union = aggregate_resource_risk(ten_low, method="probabilistic_union")

    # Dominant + bounded residual stays moderate (22 + 0.15 * 198 = 51.7)
    assert dom_res == round(22.0 + 0.15 * (22.0 * 9), 2)
    # Probabilistic union saturates sharply toward Critical (~91.7) due to independence assumption
    assert prob_union > 90.0
    assert dom_res < prob_union


def test_posture_score_weights_critical_assets_higher() -> None:
    # Two resources with identical average unweighted risk (50.0),
    # but critical resource has high risk vs low resource having high risk
    posture_crit_risky, _ = calculate_posture_score(
        {"r1": 90.0, "r2": 10.0},
        {"r1": "critical", "r2": "low"},
    )
    posture_low_risky, _ = calculate_posture_score(
        {"r1": 10.0, "r2": 90.0},
        {"r1": "critical", "r2": "low"},
    )
    assert posture_crit_risky < posture_low_risky
