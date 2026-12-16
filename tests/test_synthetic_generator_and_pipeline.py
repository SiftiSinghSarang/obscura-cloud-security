from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.engines.synthetic_generator import (
    RESOURCE_TYPES,
    generate_posture_history,
    generate_synthetic_environment,
)


def test_generator_is_strictly_deterministic_and_seed_sensitive() -> None:
    run_a = generate_synthetic_environment("enterprise", seed=42)
    run_b = generate_synthetic_environment("enterprise", seed=42)
    run_diff = generate_synthetic_environment("enterprise", seed=99)

    assert run_a.resources == run_b.resources
    assert run_a.relationships == run_b.relationships
    assert run_a.iam_identities == run_b.iam_identities
    assert run_a.privacy_assets == run_b.privacy_assets
    assert run_a.resources != run_diff.resources


@pytest.mark.parametrize(
    ("slug", "expected_count"),
    [
        ("startup", 300),
        ("ecommerce", 380),
        ("financial", 450),
        ("enterprise", 540),
    ],
)
def test_all_four_scenarios_meet_scale_and_diversity_requirements(
    slug: str,
    expected_count: int,
) -> None:
    env = generate_synthetic_environment(slug)
    assert len(env.resources) == expected_count
    assert len(env.resources) >= 300

    providers = {r["provider"] for r in env.resources}
    assert providers == {"aws", "azure", "gcp"}

    rtypes = {r["resource_type"] for r in env.resources}
    assert rtypes == set(RESOURCE_TYPES)

    envs = {r["environment"] for r in env.resources}
    assert envs == {"dev", "test", "prod"}

    assert len(env.relationships) > 100
    assert len(env.iam_identities) > 20
    assert len(env.privacy_assets) > 10
    assert all(r["attributes_json"]["synthetic"] is True for r in env.resources)

    # Confirm controlled missing telemetry exists to exercise 'unknown' policy states
    has_missing = any(r["encryption_at_rest"] is None for r in env.resources)
    assert has_missing


def test_90_day_posture_history_is_deterministic() -> None:
    h1 = generate_posture_history(
        current_posture=76.5,
        current_compliance=79.0,
        current_encryption=81.0,
        current_mfa=84.0,
        seed=42,
        days=90,
    )
    h2 = generate_posture_history(
        current_posture=76.5,
        current_compliance=79.0,
        current_encryption=81.0,
        current_mfa=84.0,
        seed=42,
        days=90,
    )
    assert len(h1) == 90
    assert h1 == h2
    assert h1[-1]["posture_score"] == 76.5


def test_phase2_policies_toggle_and_scenario_switch_api(
    client: TestClient,
    test_settings: Settings,
) -> None:
    # 1. Policies endpoint returns all 28 YAML policies with live evaluation counts
    resp = client.get("/api/v1/policies")
    assert resp.status_code == 200
    policies = resp.json()
    assert len(policies) == 28
    assert any(p["fail_count"] > 0 for p in policies)
    assert any(p["unknown_count"] > 0 for p in policies)

    # Overview reflects full 540-resource Enterprise scenario
    ov_before = client.get("/api/v1/overview").json()
    assert ov_before["total_resources"] == 540
    assert ov_before["scenario_slug"] == "enterprise"

    # 2. Viewer cannot toggle policies
    assert client.patch("/api/v1/policies/OBS-ENC-001", json={"enabled": False}).status_code == 403

    # 3. Sign in as analyst, disable OBS-ENC-001, verify findings drop and posture updates
    login = client.post(
        "/api/v1/auth/login",
        json={"username": "analyst", "password": test_settings.demo_analyst_password},
    )
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    toggled = client.patch(
        "/api/v1/policies/OBS-ENC-001",
        headers=headers,
        json={"enabled": False},
    )
    assert toggled.status_code == 200
    assert toggled.json()["enabled"] is False
    assert toggled.json()["fail_count"] == 0

    ov_after_disable = client.get("/api/v1/overview").json()
    assert (
        ov_after_disable["severity_counts"]["total_open"]
        < ov_before["severity_counts"]["total_open"]
    )

    # Re-enable OBS-ENC-001
    client.patch("/api/v1/policies/OBS-ENC-001", headers=headers, json={"enabled": True})

    # 4. Activate Small Startup scenario -> dynamically seeds 300 synthetic resources
    sw = client.post("/api/v1/scenarios/startup/activate", headers=headers)
    assert sw.status_code == 200
    ov_startup = client.get("/api/v1/overview").json()
    assert ov_startup["scenario_slug"] == "startup"
    assert ov_startup["total_resources"] == 300

    # 5. Reseed startup deterministically reproduces exact same posture score
    reseed = client.post("/api/v1/scenarios/startup/reseed", headers=headers)
    assert reseed.status_code == 200
    ov_reseeded = client.get("/api/v1/overview").json()
    assert ov_reseeded["posture_score"] == ov_startup["posture_score"]
    assert ov_reseeded["severity_counts"] == ov_startup["severity_counts"]
