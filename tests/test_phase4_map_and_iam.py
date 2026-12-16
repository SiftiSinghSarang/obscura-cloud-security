from __future__ import annotations

import time

from fastapi.testclient import TestClient


def test_infrastructure_graph_filtering_relationships_and_500plus_performance(
    client: TestClient,
) -> None:
    # Warm seed Enterprise scenario (540 resources)
    first = client.get("/api/v1/infrastructure/graph?scenario=enterprise")
    assert first.status_code == 200
    body = first.json()
    assert body["stats"]["total_scenario_resources"] == 540
    assert body["stats"]["matching_resources"] == 540
    assert body["stats"]["total_relationships"] > 200
    assert len(body["provider_nodes"]) == 3
    assert len(body["group_nodes"]) >= 15

    # Measure steady-state graph construction latency on 540 synthetic resources
    t0 = time.perf_counter()
    expanded = client.get(
        "/api/v1/infrastructure/graph?scenario=enterprise"
        "&expanded_groups=aws:managed_database,azure:storage_bucket,gcp:application"
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assert expanded.status_code == 200
    exp_body = expanded.json()
    assert len(exp_body["resource_nodes"]) > 0
    assert exp_body["stats"]["compute_ms"] < 1000.0
    assert elapsed_ms < 2000.0

    # Verify every edge references an existing node in the graph (relationship consistency)
    node_ids = (
        {n["id"] for n in exp_body["provider_nodes"]}
        | {n["id"] for n in exp_body["group_nodes"]}
        | {n["id"] for n in exp_body["resource_nodes"]}
    )
    for edge in exp_body["edges"]:
        assert edge["source"] in node_ids
        assert edge["target"] in node_ids

    # Filter by provider + control_coverage
    filtered = client.get(
        "/api/v1/infrastructure/graph?scenario=enterprise&provider=aws&control_coverage=unencrypted"
    )
    assert filtered.status_code == 200
    f_body = filtered.json()
    assert 0 < f_body["stats"]["matching_resources"] < 540
    assert len(f_body["provider_nodes"]) == 1
    assert f_body["provider_nodes"][0]["provider"] == "aws"

    # Resource explorer returns detail + related synthetic neighbors
    sample_uid = exp_body["resource_nodes"][0]["resource_uid"]
    explorer = client.get(f"/api/v1/infrastructure/resource/{sample_uid}?scenario=enterprise")
    assert explorer.status_code == 200
    ex_body = explorer.json()
    assert ex_body["detail"]["resource"]["resource_uid"] == sample_uid
    assert isinstance(ex_body["related_resources"], list)


def test_iam_overview_matrix_and_scenario_switching(client: TestClient) -> None:
    ent = client.get("/api/v1/iam/overview?scenario=enterprise")
    assert ent.status_code == 200
    ent_data = ent.json()
    m = ent_data["metrics"]
    assert m["total_identities"] > 50
    assert m["active_accounts"] + m["inactive_accounts"] == m["total_identities"]
    assert 0.0 <= m["mfa_adoption_pct"] <= 100.0
    assert 0.0 <= m["least_privilege_compliance_pct"] <= 100.0
    assert len(ent_data["role_distribution"]) >= 4
    assert len(ent_data["items"]) > 0
    assert len(ent_data["items"][0]["review_history"]) >= 1

    # Scenario switch dynamically updates IAM counts
    startup = client.get("/api/v1/iam/overview?scenario=startup")
    assert startup.status_code == 200
    assert startup.json()["metrics"]["total_identities"] != m["total_identities"]

    # Role-Permission Matrix accuracy
    mat_resp = client.get("/api/v1/iam/matrix?scenario=enterprise")
    assert mat_resp.status_code == 200
    mat = mat_resp.json()
    assert len(mat["categories"]) == 6
    assert len(mat["rows"]) == 6
    for row in mat["rows"]:
        assert len(row["cells"]) == 6
        for cell in row["cells"]:
            assert cell["assigned_level"] in {"none", "read", "write", "admin"}
            assert cell["required_level"] in {"none", "read", "write", "admin"}
            assert cell["tooltip"]


def test_zero_trust_decisions_allow_step_up_and_deny(client: TestClient) -> None:
    iam_items = client.get("/api/v1/iam/overview?scenario=enterprise&page_size=50").json()["items"]
    res_items = client.get("/api/v1/inventory?scenario=enterprise&page_size=50").json()["items"]

    # Find an active identity without excess perms and a low/medium non-prod or low-risk resource
    active_ident = next(
        (i for i in iam_items if i["status"] == "active" and not i["unnecessary_permissions"]),
        iam_items[0],
    )
    low_risk_res = next(
        (r for r in res_items if r["risk_score"] < 75.0 and r["data_sensitivity"] != "restricted"),
        res_items[-1],
    )
    prod_res = next(
        (r for r in res_items if r["environment"] == "prod"),
        res_items[0],
    )

    # 1. Allow case: compliant device + MFA + trusted network + read + business hours
    allow = client.post(
        "/api/v1/iam/zero-trust/evaluate",
        json={
            "scenario": "enterprise",
            "identity_uid": active_ident["identity_uid"],
            "resource_uid": low_risk_res["resource_uid"],
            "device_compliance": "compliant",
            "mfa_verified": True,
            "location_trust": "corporate_trusted",
            "requested_access": "read",
            "access_time": "business_hours",
        },
    )
    assert allow.status_code == 200
    assert allow.json()["decision"] == "allow"
    assert len(allow.json()["policy_checks"]) == 7

    # 2. Require Additional Verification case: untrusted external location + read on non-restricted
    step_up = client.post(
        "/api/v1/iam/zero-trust/evaluate",
        json={
            "scenario": "enterprise",
            "identity_uid": active_ident["identity_uid"],
            "resource_uid": low_risk_res["resource_uid"],
            "device_compliance": "compliant",
            "mfa_verified": True,
            "location_trust": "untrusted_external",
            "requested_access": "read",
            "access_time": "business_hours",
        },
    )
    assert step_up.status_code == 200
    assert step_up.json()["decision"] == "require_additional_verification"

    # 3. Deny case: non-compliant device + missing MFA + admin access on prod resource
    deny = client.post(
        "/api/v1/iam/zero-trust/evaluate",
        json={
            "scenario": "enterprise",
            "identity_uid": active_ident["identity_uid"],
            "resource_uid": prod_res["resource_uid"],
            "device_compliance": "non_compliant",
            "mfa_verified": False,
            "location_trust": "untrusted_external",
            "requested_access": "admin",
            "access_time": "after_hours",
        },
    )
    assert deny.status_code == 200
    assert deny.json()["decision"] == "deny"
    assert "educational" in deny.json()["educational_disclaimer"].lower()


def test_iam_improvement_simulation_is_reversible_and_isolated(client: TestClient) -> None:
    before = client.get("/api/v1/iam/overview?scenario=enterprise").json()["metrics"]

    sim = client.post(
        "/api/v1/iam/simulate-improvements",
        json={
            "scenario": "enterprise",
            "enable_mfa": True,
            "complete_access_reviews": True,
            "remove_unnecessary_permissions": True,
            "deactivate_dormant_accounts": True,
        },
    )
    assert sim.status_code == 200
    s = sim.json()
    assert s["simulated"]["iam_governance_score"] >= s["current"]["iam_governance_score"]
    assert s["simulated"]["mfa_adoption_pct"] == 100.0
    assert s["simulated"]["least_privilege_compliance_pct"] == 100.0
    assert s["simulated"]["pending_access_reviews"] == 0
    assert s["simulated"]["dormant_active_risk_count"] == 0

    # Baseline database metrics must remain 100% unchanged after simulation
    after = client.get("/api/v1/iam/overview?scenario=enterprise").json()["metrics"]
    assert after == before
