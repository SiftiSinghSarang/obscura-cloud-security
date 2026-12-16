from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

import yaml
from jsonschema import Draft202012Validator, ValidationError

PolicyOutcome = Literal["pass", "fail", "not_applicable", "unknown"]

def _resolve_repo_root() -> Path:
    here = Path(__file__).resolve()
    for candidate in (here.parents[2], here.parents[3]):
        if (candidate / "policies" / "defensive_policies.yaml").exists():
            return candidate
    return here.parents[3]


REPO_ROOT = _resolve_repo_root()
DEFAULT_POLICY_FILE = REPO_ROOT / "policies" / "defensive_policies.yaml"
DEFAULT_SCHEMA_FILE = REPO_ROOT / "policies" / "policy.schema.json"


@dataclass(frozen=True)
class PolicyDefinition:
    policy_code: str
    title: str
    description: str
    category: str
    severity: str
    applicability: dict[str, Any]
    expected_state: dict[str, Any]
    remediation_guidance: str
    effort_hours: float
    control_refs: list[dict[str, str]]
    enabled: bool = True
    version: str = "1.0.0"


@dataclass(frozen=True)
class PolicyEvaluationResult:
    resource_uid: str
    policy_code: str
    outcome: PolicyOutcome
    expected_state: dict[str, Any]
    actual_state: dict[str, Any]
    reason: str
    missing_attribute: bool = False
    control_refs: list[dict[str, str]] = field(default_factory=list)


def validate_policy_catalog(
    raw_catalog: dict[str, Any],
    schema_path: Path = DEFAULT_SCHEMA_FILE,
) -> None:
    """Validate raw policy YAML dictionary against the JSON Schema."""
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    validator = Draft202012Validator(schema)
    errors = sorted(validator.iter_errors(raw_catalog), key=lambda err: list(err.path))
    if errors:
        first = errors[0]
        location = ".".join(str(p) for p in first.path) or "<root>"
        raise ValidationError(f"Policy schema validation failed at {location}: {first.message}")

    # Enforce unique policy codes
    seen: set[str] = set()
    for item in raw_catalog.get("policies", []):
        code = str(item["policy_code"])
        if code in seen:
            raise ValueError(f"Duplicate policy_code detected in policy catalog: '{code}'")
        seen.add(code)


def load_policies(
    policy_path: Path = DEFAULT_POLICY_FILE,
    schema_path: Path = DEFAULT_SCHEMA_FILE,
) -> list[PolicyDefinition]:
    """Load and schema-validate OBSCURA defensive security policies from YAML."""
    raw = yaml.safe_load(policy_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError("Policy file must parse to a YAML mapping.")
    validate_policy_catalog(raw, schema_path=schema_path)

    return [
        PolicyDefinition(
            policy_code=str(p["policy_code"]),
            title=str(p["title"]),
            description=str(p["description"]),
            category=str(p["category"]),
            severity=str(p["severity"]),
            applicability=dict(p["applicability"]),
            expected_state=dict(p["expected_state"]),
            remediation_guidance=str(p["remediation_guidance"]),
            effort_hours=float(p["effort_hours"]),
            control_refs=list(p["control_refs"]),
            enabled=bool(p["enabled"]),
            version=str(p["version"]),
        )
        for p in raw["policies"]
    ]


def _resolve_attribute(resource: dict[str, Any], path: str) -> Any:
    """Resolve top-level or dot-separated nested attributes (e.g. attributes.mfa_enabled)."""
    if "." not in path:
        return resource.get(path)
    parts = path.split(".")
    current: Any = resource
    for part in parts:
        if part == "attributes" and isinstance(current, dict) and "attributes" not in current:
            current = current.get("attributes_json")
        elif isinstance(current, dict):
            current = current.get(part)
        else:
            return None
    return current


def _is_applicable(resource: dict[str, Any], applicability: dict[str, Any]) -> tuple[bool, str]:
    r_type = resource.get("resource_type")
    allowed_types = applicability.get("resource_types")
    if allowed_types and r_type not in allowed_types:
        return False, f"Not applicable: resource_type '{r_type}' not in {allowed_types}."

    allowed_envs = applicability.get("environments")
    if allowed_envs and resource.get("environment") not in allowed_envs:
        return (
            False,
            f"Not applicable: environment '{resource.get('environment')}' not in {allowed_envs}.",
        )

    allowed_sens = applicability.get("data_sensitivities")
    if allowed_sens and resource.get("data_sensitivity") not in allowed_sens:
        return (
            False,
            f"Not applicable: data_sensitivity '{resource.get('data_sensitivity')}' "
            f"not in {allowed_sens}.",
        )

    allowed_providers = applicability.get("providers")
    if allowed_providers and resource.get("provider") not in allowed_providers:
        return (
            False,
            f"Not applicable: provider '{resource.get('provider')}' not in {allowed_providers}.",
        )

    return True, "Applicable."


def evaluate_policy(
    resource: dict[str, Any],
    policy: PolicyDefinition,
) -> PolicyEvaluationResult:
    """Evaluate a single declarative security policy against one synthetic cloud resource."""
    resource_uid = str(resource.get("resource_uid", "unknown-resource"))
    applicable, app_reason = _is_applicable(resource, policy.applicability)
    if not applicable:
        return PolicyEvaluationResult(
            resource_uid=resource_uid,
            policy_code=policy.policy_code,
            outcome="not_applicable",
            expected_state=policy.expected_state,
            actual_state={},
            reason=app_reason,
            missing_attribute=False,
            control_refs=policy.control_refs,
        )

    attr_path = str(policy.expected_state["attribute"])
    operator = str(policy.expected_state["operator"])
    expected_val = policy.expected_state["value"]
    actual_val = _resolve_attribute(resource, attr_path)
    actual_state = {attr_path: actual_val}

    # Explicit handling of missing telemetry (except not_empty where None is a genuine fail)
    if actual_val is None and operator != "not_empty":
        return PolicyEvaluationResult(
            resource_uid=resource_uid,
            policy_code=policy.policy_code,
            outcome="unknown",
            expected_state=policy.expected_state,
            actual_state=actual_state,
            reason=(
                f"Unknown state: synthetic attribute '{attr_path}' is missing (None); "
                f"expected {operator} {expected_val!r}."
            ),
            missing_attribute=True,
            control_refs=policy.control_refs,
        )

    passed = False
    if operator == "equals":
        passed = actual_val == expected_val
    elif operator == "not_equals":
        passed = actual_val != expected_val
    elif operator == "gte":
        passed = (
            isinstance(actual_val, int | float)
            and not isinstance(actual_val, bool)
            and actual_val >= expected_val
        )
    elif operator == "lte":
        passed = (
            isinstance(actual_val, int | float)
            and not isinstance(actual_val, bool)
            and actual_val <= expected_val
        )
    elif operator == "not_empty":
        if isinstance(actual_val, str):
            passed = len(actual_val.strip()) > 0
        else:
            passed = actual_val is not None and bool(actual_val)
    elif operator == "in":
        passed = isinstance(expected_val, list) and actual_val in expected_val
    elif operator == "not_in":
        passed = isinstance(expected_val, list) and actual_val not in expected_val
    else:
        raise ValueError(f"Unsupported policy operator: '{operator}'")

    if passed:
        reason = (
            f"Pass: synthetic attribute '{attr_path}'={actual_val!r} satisfies "
            f"{operator} {expected_val!r}."
        )
        outcome: PolicyOutcome = "pass"
    else:
        reason = (
            f"Fail: synthetic attribute '{attr_path}'={actual_val!r} does not satisfy "
            f"{operator} {expected_val!r}."
        )
        outcome = "fail"

    return PolicyEvaluationResult(
        resource_uid=resource_uid,
        policy_code=policy.policy_code,
        outcome=outcome,
        expected_state=policy.expected_state,
        actual_state=actual_state,
        reason=reason,
        missing_attribute=False,
        control_refs=policy.control_refs,
    )


def evaluate_resources(
    resources: list[dict[str, Any]],
    policies: list[PolicyDefinition],
    *,
    enabled_only: bool = True,
) -> list[PolicyEvaluationResult]:
    """Evaluate all (enabled) policies across resources with strict key deduplication."""
    active_policies = [p for p in policies if (p.enabled or not enabled_only)]
    results_by_key: dict[tuple[str, str], PolicyEvaluationResult] = {}

    for resource in resources:
        for policy in active_policies:
            res = evaluate_policy(resource, policy)
            results_by_key[(res.resource_uid, res.policy_code)] = res

    return list(results_by_key.values())
