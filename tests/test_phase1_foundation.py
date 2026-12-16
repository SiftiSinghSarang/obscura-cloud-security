from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import hash_password, verify_password
from app.db.models import CloudResource, Policy, PolicyEvaluation, Scenario


def test_health_and_security_headers(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["application"] == "OBSCURA"
    assert body["database_connected"] is True
    assert body["database_dialect"] == "sqlite"
    assert "synthetic" in body["simulated_environment_notice"].lower()

    # Verify defensive HTTP headers
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert "default-src 'self'" in response.headers["content-security-policy"]
    assert "strict-origin" in response.headers["referrer-policy"]


def test_argon2id_hashing_and_verification() -> None:
    raw = "Obscura-Strong-Passphrase-99!"
    hashed = hash_password(raw)
    assert hashed.startswith("$argon2id$")
    assert verify_password(raw, hashed) is True
    assert verify_password("wrong-password", hashed) is False


def test_demo_readonly_mode_and_rbac_enforcement(
    client: TestClient,
    test_settings: Settings,
) -> None:
    # Unauthenticated visitor receives read-only viewer principal
    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["role"] == "viewer"
    assert me.json()["is_demo_readonly"] is True

    # Viewer can read scenarios and risk model defaults
    scenarios = client.get("/api/v1/scenarios")
    assert scenarios.status_code == 200
    assert len(scenarios.json()) == 4

    risk_model = client.get("/api/v1/settings/risk-model")
    assert risk_model.status_code == 200
    rm = risk_model.json()
    assert rm["missing_data_strategy"] == "conservative_midpoint"
    assert rm["aggregation_method"] == "dominant_bounded_residual"
    assert pytest.approx(
        rm["w_severity"]
        + rm["w_criticality"]
        + rm["w_sensitivity"]
        + rm["w_exposure"]
        + rm["w_control_gap"]
    ) == 1.0

    # Viewer cannot mutate scenario or risk model
    assert client.post("/api/v1/scenarios/startup/activate").status_code == 403
    assert (
        client.put(
            "/api/v1/settings/risk-model",
            json={
                "w_severity": 0.30,
                "w_criticality": 0.25,
                "w_sensitivity": 0.20,
                "w_exposure": 0.15,
                "w_control_gap": 0.10,
                "missing_data_strategy": "conservative_midpoint",
                "aggregation_method": "dominant_bounded_residual",
                "residual_alpha": 0.15,
            },
        ).status_code
        == 403
    )

    # Failed login returns 401 and writes audit entry
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"username": "analyst", "password": "InvalidPassword123!"},
    )
    assert bad_login.status_code == 401

    # Analyst sign-in allows scenario switch, still blocks admin-only risk model update
    analyst_login = client.post(
        "/api/v1/auth/login",
        json={"username": "analyst", "password": test_settings.demo_analyst_password},
    )
    assert analyst_login.status_code == 200
    analyst_token = analyst_login.json()["access_token"]
    analyst_headers = {"Authorization": f"Bearer {analyst_token}"}

    switch = client.post("/api/v1/scenarios/financial/activate", headers=analyst_headers)
    assert switch.status_code == 200
    assert switch.json()["slug"] == "financial"
    assert switch.json()["is_active"] is True

    forbidden_update = client.put(
        "/api/v1/settings/risk-model",
        headers=analyst_headers,
        json={
            "w_severity": 0.30,
            "w_criticality": 0.25,
            "w_sensitivity": 0.20,
            "w_exposure": 0.15,
            "w_control_gap": 0.10,
            "missing_data_strategy": "conservative_midpoint",
            "aggregation_method": "probabilistic_union",
            "residual_alpha": 0.15,
        },
    )
    assert forbidden_update.status_code == 403

    # Admin sign-in permits risk model update with valid weights and rejects invalid sum
    admin_login = client.post(
        "/api/v1/auth/login",
        json={"username": "admin", "password": test_settings.demo_admin_password},
    )
    assert admin_login.status_code == 200
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    invalid_weights = client.put(
        "/api/v1/settings/risk-model",
        headers=admin_headers,
        json={
            "w_severity": 0.50,
            "w_criticality": 0.50,
            "w_sensitivity": 0.20,
            "w_exposure": 0.15,
            "w_control_gap": 0.10,
            "missing_data_strategy": "conservative_midpoint",
            "aggregation_method": "dominant_bounded_residual",
            "residual_alpha": 0.15,
        },
    )
    assert invalid_weights.status_code == 422

    valid_update = client.put(
        "/api/v1/settings/risk-model",
        headers=admin_headers,
        json={
            "w_severity": 0.35,
            "w_criticality": 0.25,
            "w_sensitivity": 0.15,
            "w_exposure": 0.15,
            "w_control_gap": 0.10,
            "missing_data_strategy": "penalize_unknown",
            "aggregation_method": "probabilistic_union",
            "residual_alpha": 0.20,
        },
    )
    assert valid_update.status_code == 200
    updated = valid_update.json()
    assert updated["w_severity"] == 0.35
    assert updated["aggregation_method"] == "probabilistic_union"
    assert updated["updated_by"] == "admin"

    # Audit log captured login and settings mutation events
    logs = client.get("/api/v1/audit-logs")
    assert logs.status_code == 200
    event_types = {item["event_type"] for item in logs.json()["items"]}
    assert "system.bootstrap" in event_types
    assert "auth.login_failed" in event_types
    assert "scenario.activated" in event_types
    assert "settings.risk_model_updated" in event_types


def test_policy_evaluation_deduplication_constraint(db_session: Session) -> None:
    scenario = db_session.query(Scenario).first()
    assert scenario is not None

    resource = CloudResource(
        scenario_id=scenario.id,
        resource_uid="aws-s3-synth-0001",
        name="synth-customer-archive",
        provider="aws",
        resource_type="storage_bucket",
        region="us-east-1",
        environment="prod",
        owner="platform-sec",
        business_criticality="high",
        data_sensitivity="restricted",
        exposure_level="private",
        encryption_at_rest=False,
    )
    policy = Policy(
        policy_code="OBS-ENC-TEST-001",
        title="Storage buckets must enable encryption at rest",
        description="Synthetic test policy for deduplication verification.",
        category="encryption",
        severity="high",
        remediation_guidance="Enable server-side encryption.",
    )
    db_session.add_all([resource, policy])
    db_session.flush()

    db_session.add(
        PolicyEvaluation(
            scenario_id=scenario.id,
            resource_id=resource.id,
            policy_id=policy.id,
            outcome="fail",
            reason="Encryption at rest disabled.",
        )
    )
    db_session.commit()

    # Attempting to insert a duplicate (scenario_id, resource_id, policy_id) must fail
    db_session.add(
        PolicyEvaluation(
            scenario_id=scenario.id,
            resource_id=resource.id,
            policy_id=policy.id,
            outcome="fail",
            reason="Duplicate evaluation should be rejected.",
        )
    )
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_dynamic_overview_and_non_mutating_quick_simulation(client: TestClient) -> None:
    overview = client.get("/api/v1/overview")
    assert overview.status_code == 200
    data = overview.json()
    assert data["total_resources"] > 0
    assert 0.0 <= data["posture_score"] <= 100.0
    assert len(data["history"]) == 30
    assert len(data["provider_summaries"]) == 3
    assert len(data["priority_findings"]) > 0

    # Filter by provider dynamically narrows total resources
    aws_only = client.get("/api/v1/overview?provider=aws")
    assert aws_only.status_code == 200
    assert 0 < aws_only.json()["total_resources"] < data["total_resources"]

    # Quick simulation calculates improvement without mutating stored dataset
    sim = client.post(
        "/api/v1/overview/quick-simulation",
        json={
            "environment": "all",
            "provider": "all",
            "enable_encryption": True,
            "enable_mfa": True,
            "restrict_public_exposure": True,
            "enable_logging": True,
        },
    )
    assert sim.status_code == 200
    sim_body = sim.json()
    assert sim_body["simulated"]["posture_score"] >= sim_body["current"]["posture_score"]
    assert sim_body["simulated"]["open_findings"] <= sim_body["current"]["open_findings"]

    # Confirm baseline overview posture is completely unchanged after simulation
    after = client.get("/api/v1/overview").json()
    assert after["posture_score"] == data["posture_score"]
    assert after["severity_counts"]["total_open"] == data["severity_counts"]["total_open"]

