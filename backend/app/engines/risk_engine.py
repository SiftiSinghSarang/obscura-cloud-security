from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

MissingDataStrategy = Literal[
    "conservative_midpoint",
    "penalize_unknown",
    "exclude_and_flag",
]
AggregationMethod = Literal[
    "dominant_bounded_residual",
    "probabilistic_union",
]
RiskTier = Literal["low", "medium", "high", "critical"]

EXPERIMENTAL_MODEL_DISCLAIMER = (
    "Proposed experimental weighted risk scoring model for defensive prioritization "
    "and academic evaluation; not an industry-certified risk formula."
)

SEVERITY_SCALE: dict[str, float] = {
    "low": 25.0,
    "medium": 50.0,
    "high": 78.0,
    "critical": 96.0,
}

CRITICALITY_SCALE: dict[str, float] = {
    "low": 20.0,
    "medium": 48.0,
    "high": 76.0,
    "critical": 95.0,
}

SENSITIVITY_SCALE: dict[str, float] = {
    "public": 15.0,
    "internal": 42.0,
    "confidential": 74.0,
    "restricted": 95.0,
}

EXPOSURE_SCALE: dict[str, float] = {
    "private": 15.0,
    "internal": 38.0,
    "partner": 68.0,
    "public": 95.0,
}

CRITICALITY_POSTURE_WEIGHT: dict[str, float] = {
    "low": 0.75,
    "medium": 1.0,
    "high": 1.35,
    "critical": 1.75,
}


@dataclass(frozen=True)
class RiskModelSettings:
    w_severity: float = 0.30
    w_criticality: float = 0.25
    w_sensitivity: float = 0.20
    w_exposure: float = 0.15
    w_control_gap: float = 0.10
    missing_data_strategy: MissingDataStrategy = "conservative_midpoint"
    aggregation_method: AggregationMethod = "dominant_bounded_residual"
    residual_alpha: float = 0.15

    def __post_init__(self) -> None:
        weights = (
            self.w_severity,
            self.w_criticality,
            self.w_sensitivity,
            self.w_exposure,
            self.w_control_gap,
        )
        if any(w < 0.0 or w > 1.0 for w in weights):
            raise ValueError("All risk weights must lie between 0.0 and 1.0.")
        total = sum(weights)
        if abs(total - 1.0) > 1e-4:
            raise ValueError(f"Risk weights must sum to 1.00 (got {total:.4f}).")
        if not (0.05 <= self.residual_alpha <= 0.50):
            raise ValueError("residual_alpha must lie between 0.05 and 0.50.")
        if self.missing_data_strategy not in {
            "conservative_midpoint",
            "penalize_unknown",
            "exclude_and_flag",
        }:
            raise ValueError(f"Unsupported missing_data_strategy: {self.missing_data_strategy}")
        if self.aggregation_method not in {
            "dominant_bounded_residual",
            "probabilistic_union",
        }:
            raise ValueError(f"Unsupported aggregation_method: {self.aggregation_method}")


@dataclass(frozen=True)
class FindingRiskResult:
    resource_uid: str
    policy_code: str
    risk_score: float
    risk_tier: RiskTier
    factor_breakdown: dict[str, Any]


def classify_risk_tier(score: float) -> RiskTier:
    """Classify a normalized 0-100 risk score into Low / Medium / High / Critical."""
    if score >= 75.0:
        return "critical"
    if score >= 50.0:
        return "high"
    if score >= 25.0:
        return "medium"
    return "low"


def calculate_finding_risk(
    *,
    resource_uid: str,
    policy_code: str,
    severity: str,
    business_criticality: str | None,
    data_sensitivity: str | None,
    exposure_level: str | None,
    control_coverage_gap: float | None,
    settings: RiskModelSettings | None = None,
    has_missing_telemetry: bool = False,
) -> FindingRiskResult:
    """
    Calculate an explainable finding risk score on [0, 100]:
        Risk = w_sev*Sev + w_crit*Crit + w_sens*Sens + w_exp*Exp + w_gap*Gap

    Missing factors are explicitly tracked and handled according to
    settings.missing_data_strategy (default: conservative_midpoint = 50.0).
    """
    cfg = settings or RiskModelSettings()
    midpoint_val = 50.0 if cfg.missing_data_strategy == "conservative_midpoint" else 75.0

    raw_factors: dict[str, tuple[float | None, float]] = {
        "severity": (SEVERITY_SCALE.get(severity.lower()) if severity else None, cfg.w_severity),
        "business_criticality": (
            CRITICALITY_SCALE.get(business_criticality.lower())
            if business_criticality
            else None,
            cfg.w_criticality,
        ),
        "data_sensitivity": (
            SENSITIVITY_SCALE.get(data_sensitivity.lower()) if data_sensitivity else None,
            cfg.w_sensitivity,
        ),
        "exposure": (
            EXPOSURE_SCALE.get(exposure_level.lower()) if exposure_level else None,
            cfg.w_exposure,
        ),
        "control_gap": (
            None
            if (control_coverage_gap is None or has_missing_telemetry)
            else max(0.0, min(100.0, float(control_coverage_gap))),
            cfg.w_control_gap,
        ),
    }

    missing_keys = [k for k, (val, _) in raw_factors.items() if val is None]
    any_missing = bool(missing_keys) or has_missing_telemetry

    breakdown: dict[str, Any] = {}
    total_score = 0.0

    if cfg.missing_data_strategy == "exclude_and_flag" and missing_keys:
        known_weight_sum = sum(w for k, (_, w) in raw_factors.items() if k not in missing_keys)
        scale = (1.0 / known_weight_sum) if known_weight_sum > 0 else 1.0
        for key, (val, orig_w) in raw_factors.items():
            if val is None:
                breakdown[key] = {
                    "raw": None,
                    "weight": 0.0,
                    "original_weight": orig_w,
                    "weighted": 0.0,
                    "missing": True,
                }
            else:
                eff_w = round(orig_w * scale, 4)
                contrib = round(val * eff_w, 2)
                total_score += val * eff_w
                breakdown[key] = {
                    "raw": round(val, 2),
                    "weight": eff_w,
                    "original_weight": orig_w,
                    "weighted": contrib,
                    "missing": False,
                }
    else:
        for key, (val, weight) in raw_factors.items():
            effective_val = midpoint_val if val is None else val
            contrib = round(effective_val * weight, 2)
            total_score += effective_val * weight
            breakdown[key] = {
                "raw": round(effective_val, 2),
                "weight": weight,
                "weighted": contrib,
                "missing": val is None,
            }

    final_score = round(max(0.0, min(100.0, total_score)), 2)
    breakdown["missing_data_applied"] = any_missing
    breakdown["missing_factors"] = missing_keys
    breakdown["missing_data_strategy"] = cfg.missing_data_strategy
    breakdown["formula"] = (
        f"{cfg.w_severity:.2f}*Severity + {cfg.w_criticality:.2f}*Criticality + "
        f"{cfg.w_sensitivity:.2f}*Sensitivity + {cfg.w_exposure:.2f}*Exposure + "
        f"{cfg.w_control_gap:.2f}*ControlGap"
    )
    breakdown["disclaimer"] = EXPERIMENTAL_MODEL_DISCLAIMER

    return FindingRiskResult(
        resource_uid=resource_uid,
        policy_code=policy_code,
        risk_score=final_score,
        risk_tier=classify_risk_tier(final_score),
        factor_breakdown=breakdown,
    )


def deduplicate_findings(findings: list[FindingRiskResult]) -> list[FindingRiskResult]:
    """
    Prevent duplicate (resource_uid, policy_code) findings from inflating risk scores.
    Retains the single highest-risk evaluation per unique pair.
    """
    deduped: dict[tuple[str, str], FindingRiskResult] = {}
    for item in findings:
        key = (item.resource_uid, item.policy_code)
        existing = deduped.get(key)
        if existing is None or item.risk_score > existing.risk_score:
            deduped[key] = item
    return list(deduped.values())


def aggregate_resource_risk(
    finding_scores: list[float],
    *,
    method: AggregationMethod = "dominant_bounded_residual",
    alpha: float = 0.15,
) -> float:
    """
    Aggregate deduplicated finding scores on a single cloud resource into [0, 100].

    - dominant_bounded_residual (default):
          R = min(100, r_max + alpha * sum(r_other))
      Highlights the worst risk driver while adding bounded residual weight for
      compounding misconfigurations without linear runaway.

    - probabilistic_union (experimental comparison):
          R = 100 * (1 - prod(1 - r_i / 100))
      Assumes conditional independence across findings; can saturate near 100
      when many low-severity findings coexist.
    """
    if not finding_scores:
        return 0.0
    ordered = sorted((max(0.0, min(100.0, float(s))) for s in finding_scores), reverse=True)

    if method == "probabilistic_union":
        survival = 1.0
        for s in ordered:
            survival *= 1.0 - (s / 100.0)
        return round(max(0.0, min(100.0, 100.0 * (1.0 - survival))), 2)

    dominant = ordered[0]
    residual = sum(ordered[1:]) * alpha
    return round(min(100.0, dominant + residual), 2)


def calculate_posture_score(
    resource_risks: dict[str, float],
    resource_criticalities: dict[str, str] | None = None,
) -> tuple[float, float]:
    """
    Calculate overall risk index and overall security posture score (0-100).

    Uses business-criticality-weighted average resource risk so high/critical
    production resources contribute proportionally more than low-criticality dev assets.
    Returns (posture_score, overall_risk_score).
    """
    if not resource_risks:
        return 100.0, 0.0

    weighted_sum = 0.0
    total_weight = 0.0
    for uid, risk in resource_risks.items():
        crit = (resource_criticalities or {}).get(uid, "medium").lower()
        w = CRITICALITY_POSTURE_WEIGHT.get(crit, 1.0)
        weighted_sum += max(0.0, min(100.0, risk)) * w
        total_weight += w

    overall_risk = round(weighted_sum / max(1e-9, total_weight), 1)
    posture = round(max(0.0, min(100.0, 100.0 - overall_risk)), 1)
    return posture, overall_risk
