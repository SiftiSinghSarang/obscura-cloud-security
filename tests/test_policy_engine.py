from __future__ import annotations

from copy import deepcopy
from typing import Any

import pytest
from jsonschema import ValidationError

from app.engines.policy_engine import (
    PolicyDefinition,
    evaluate_policy,
    evaluate_resources,
    load_policies,
    validate_policy_catalog,
)

ALL_POLICIES = load_policies()
POLICIES_BY_CODE = {p.policy_code: p for p in ALL_POLICIES}


def _make_resource_for_policy(
    policy: PolicyDefinition,
    *,
    compliant: bool,
    missing: bool = False,
) -> dict[str, Any]:
    """Construct a synthetic resource tailored to trigger pass, fail, or unknown for a policy."""
    app = policy.applicability
    rtype = app["resource_types"][0]
    env = app.get("environments", ["prod"])[0]
    sens = app.get("data_sensitivities", ["confidential"])[0]
    provider = app.get("providers", ["aws"])[0]

    resource: dict[str, Any] = {
        "resource_uid": f"{provider}-test-0001",
        "name": "test-synth-resource",
        "provider": provider,
        "resource_type": rtype,
        "region": "us-east-1",
        "environment": env,
        "owner": "platform-security@synth.obscura",
        "business_criticality": "high",
        "data_sensitivity": sens,
        "exposure_level": "private",
        "encryption_at_rest": True,
        "encryption_in_transit": True,
        "logging_enabled": True,
        "backup_enabled": True,
        "retention_days": 180,
        "data_classified": True,
        "attributes_json": {},
    }

    attr = policy.expected_state["attribute"]
    op = policy.expected_state["operator"]
    target = policy.expected_state["value"]

    if missing:
        val: Any = None
    elif op == "equals":
        val = target if compliant else (not target if isinstance(target, bool) else "non-matching")
    elif op == "not_equals":
        val = "private" if (compliant and target == "public") else (
            "confidential" if compliant else target
        )
    elif op == "gte":
        val = target if compliant else target - 30
    elif op == "lte":
        val = target if compliant else target + 60
    elif op == "not_empty":
        val = "owner@synth.obscura" if compliant else ""
    elif op == "in":
        val = target[0] if compliant else "outside"
    else:
        val = "allowed" if compliant else target[0]

    if attr.startswith("attributes."):
        key = attr.split(".", 1)[1]
        resource["attributes_json"][key] = val
    else:
        resource[attr] = val

    return resource


def test_policy_catalog_meets_minimum_and_covers_all_11_domains() -> None:
    assert len(ALL_POLICIES) == 28
    categories = {p.category for p in ALL_POLICIES}
    expected_categories = {
        "encryption",
        "mfa",
        "backup",
        "data_classification",
        "logging",
        "access_review",
        "least_privilege",
        "ownership",
        "retention",
        "environment_separation",
        "governance",
    }
    assert categories == expected_categories


def test_policy_schema_validation_rejects_invalid_catalog() -> None:
    invalid_catalog = {"schema_version": "1.0", "policies": []}
    with pytest.raises(ValidationError):
        validate_policy_catalog(invalid_catalog)

    # Duplicate policy code must raise ValueError
    dup = deepcopy(
        {
            "schema_version": "1.0",
            "policies": [
                {
                    "policy_code": p.policy_code,
                    "title": p.title,
                    "description": p.description,
                    "category": p.category,
                    "severity": p.severity,
                    "applicability": p.applicability,
                    "expected_state": p.expected_state,
                    "remediation_guidance": p.remediation_guidance,
                    "effort_hours": p.effort_hours,
                    "control_refs": p.control_refs,
                    "enabled": p.enabled,
                    "version": p.version,
                }
                for p in ALL_POLICIES
            ],
        }
    )
    dup["policies"][1]["policy_code"] = dup["policies"][0]["policy_code"]
    with pytest.raises(ValueError, match="Duplicate policy_code"):
        validate_policy_catalog(dup)


@pytest.mark.parametrize("policy_code", sorted(POLICIES_BY_CODE.keys()))
def test_each_policy_pass_fail_not_applicable_and_unknown(policy_code: str) -> None:
    policy = POLICIES_BY_CODE[policy_code]

    # 1. Pass case
    passing_res = _make_resource_for_policy(policy, compliant=True)
    pass_result = evaluate_policy(passing_res, policy)
    assert pass_result.outcome == "pass", pass_result.reason

    # 2. Fail case
    failing_res = _make_resource_for_policy(policy, compliant=False)
    fail_result = evaluate_policy(failing_res, policy)
    assert fail_result.outcome == "fail", fail_result.reason

    # 3. Not applicable case (use a resource_type outside policy applicability)
    all_types = {
        "virtual_machine",
        "storage_bucket",
        "managed_database",
        "virtual_network",
        "identity_account",
        "service_identity",
        "application",
        "encryption_key",
        "logging_service",
        "backup_resource",
    }
    excluded = sorted(all_types - set(policy.applicability["resource_types"]))
    assert excluded, f"Expected at least one non-applicable type for {policy_code}"
    na_res = deepcopy(passing_res)
    na_res["resource_type"] = excluded[0]
    na_result = evaluate_policy(na_res, policy)
    assert na_result.outcome == "not_applicable"

    # 4. Unknown / Missing attribute case
    missing_res = _make_resource_for_policy(policy, compliant=False, missing=True)
    missing_result = evaluate_policy(missing_res, policy)
    if policy.expected_state["operator"] == "not_empty":
        assert missing_result.outcome == "fail"
    else:
        assert missing_result.outcome == "unknown"
        assert missing_result.missing_attribute is True


def test_evaluate_resources_deduplicates_and_respects_enabled_flag() -> None:
    p1 = POLICIES_BY_CODE["OBS-ENC-001"]
    p2 = PolicyDefinition(**{**POLICIES_BY_CODE["OBS-ENC-002"].__dict__, "enabled": False})
    res = _make_resource_for_policy(p1, compliant=True)

    # Duplicate resources in input should still produce only one result per (resource_uid, policy)
    results = evaluate_resources([res, deepcopy(res)], [p1, p2], enabled_only=True)
    assert len(results) == 1
    assert results[0].policy_code == "OBS-ENC-001"
