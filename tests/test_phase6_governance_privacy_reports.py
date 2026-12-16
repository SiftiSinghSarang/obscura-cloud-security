from __future__ import annotations

import pytest

from app.core.audit_helper import sanitize_audit_details
from app.engines.compliance_engine import CONTROL_CATALOG, FRAMEWORKS
from app.engines.privacy_engine import (
    generate_fictional_customers,
    run_differential_privacy_opendp,
    run_k_anonymity,
    run_privacy_transformation,
    run_privacy_utility_sweep,
)
from app.engines.report_engine import REPORT_CATALOG


def test_compliance_six_frameworks_mapping_and_csv_export(client):
    resp = client.get("/api/v1/compliance/overview?scenario=startup&framework=nist_csf_2")
    assert resp.status_code == 200
    body = resp.json()

    assert body["scenario_slug"] == "startup"
    assert "NOT a formal compliance audit" in body["disclaimer"]
    assert len(body["frameworks"]) == len(FRAMEWORKS) == 6
    slugs = {fw["slug"] for fw in body["frameworks"]}
    assert slugs == {"nist_csf_2", "cis_v8", "iso_27001", "soc2", "gdpr", "pipeda"}

    for fw in body["frameworks"]:
        assert 0.0 <= fw["coverage_pct"] <= 100.0
        assert (
            fw["passed_controls"]
            + fw["failed_controls"]
            + fw["unknown_controls"]
            + fw["not_applicable_controls"]
            == fw["total_controls"]
        )
        assert fw["source_url"].startswith("https://")
        assert len(fw["historical_trend"]) >= 5

    # Cross-framework matrix consistency: every catalog control is represented
    assert len(body["all_controls"]) == len(CONTROL_CATALOG)
    matrix = body["cross_framework_matrix"]
    assert len(matrix) >= 8
    # Encryption must map to all 6 governance frameworks
    enc_row = next(row for row in matrix if row["category"] == "encryption")
    assert enc_row["frameworks_supported_count"] >= 4

    # Searchable matrix endpoint
    m_resp = client.get("/api/v1/compliance/matrix?scenario=startup&framework=pipeda&q=Safeguards")
    assert m_resp.status_code == 200
    assert m_resp.json()["total"] >= 1

    # CSV export
    csv_resp = client.get("/api/v1/compliance/export?scenario=startup&framework=gdpr")
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    assert "Concept Ref" in csv_resp.text
    assert "GDPR" in csv_resp.text


@pytest.mark.parametrize("k_target", [3, 5, 10])
def test_k_anonymity_equivalence_classes_and_utility(k_target: int):
    records = generate_fictional_customers(dataset_size=200, seed=42)
    res = run_k_anonymity(records, k=k_target)
    assert res["k_satisfied"] is True
    assert res["k_achieved"] >= k_target
    assert res["equivalence_class_count"] >= 1
    assert 0.0 <= res["information_loss_pct"] <= 100.0
    assert 0.0 <= res["data_utility_pct"] <= 100.0
    assert len(res["limitations"]) >= 3


def test_differential_privacy_opendp_budget_and_sensitivity():
    records = generate_fictional_customers(dataset_size=200, seed=42)
    dp_res = run_differential_privacy_opendp(records, epsilon=1.0)
    assert "OpenDP" in dp_res["library"]
    assert dp_res["epsilon_verified"] == pytest.approx(1.0, abs=0.01)
    assert len(dp_res["queries"]) == 4
    assert len(dp_res["sensitivity_assumptions"]) >= 4
    # Sum of per-query verified epsilons equals total verified epsilon (sequential composition)
    sum_eps = sum(q["epsilon_spent"] for q in dp_res["queries"])
    assert sum_eps == pytest.approx(dp_res["epsilon_verified"], abs=0.01)


def test_privacy_overview_lab_all_techniques_and_utility_sweep(client):
    ov_resp = client.get("/api/v1/privacy/overview?scenario=startup")
    assert ov_resp.status_code == 200
    ov = ov_resp.json()
    assert ov["summary"]["total_pii_assets"] > 0
    assert ov["summary"]["total_synthetic_records"] > 0
    assert len(ov["geographic_distribution"]) >= 1

    for tech in (
        "masking",
        "pseudonymization",
        "tokenization",
        "generalization",
        "k_anonymity",
        "differential_privacy",
    ):
        resp = client.post(
            "/api/v1/privacy/lab/transform",
            json={
                "technique": tech,
                "dataset_size": 150,
                "seed": 42,
                "generalization_level": 2,
                "k_value": 5,
                "epsilon": 1.0,
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["technique"] == tech
        assert len(body["original_sample"]) == 12
        assert len(body["transformed_sample"]) >= 1
        assert body["anonymity_warning"]

    # Dynamic sweep separates k-anonymity from OpenDP differential privacy
    sweep_resp = client.post(
        "/api/v1/privacy/lab/utility-sweep",
        json={"dataset_size": 150, "seed": 42},
    )
    assert sweep_resp.status_code == 200
    sweep = sweep_resp.json()
    assert len(sweep["k_anonymity_sweep"]) == 6
    assert len(sweep["differential_privacy_sweep"]) == 6
    assert len(sweep["technique_comparison"]) == 5

    # Unsupported technique raises ValueError inside engine
    with pytest.raises(ValueError, match="Unsupported privacy technique"):
        run_privacy_transformation(technique="unknown_algo")

    direct_sweep = run_privacy_utility_sweep(dataset_size=100, seed=7)
    assert direct_sweep["dataset_size"] == 100


def test_security_analytics_windows_and_internal_consistency(client):
    for days in (7, 30, 90):
        resp = client.get(f"/api/v1/analytics/overview?scenario=startup&days={days}")
        assert resp.status_code == 200
        body = resp.json()
        assert body["window_days"] == days
        assert len(body["time_series"]) == days
        assert 0.0 <= body["summary"]["recurrence_rate_pct"] <= 100.0
        assert body["summary"]["avg_mttr_hours"] > 0.0
        # Provider resources sum to total startup resources (300)
        assert sum(p["resource_count"] for p in body["findings_by_provider"]) == 300
        assert len(body["mttr_by_severity"]) == 4
        assert len(body["improvement_effectiveness"]) >= 5


def test_remediation_workflow_policy_reevaluation_gate_and_reset(client):
    board_resp = client.get("/api/v1/remediation/board?scenario=startup")
    assert board_resp.status_code == 200
    board = board_resp.json()
    open_items = board["columns"]["open"]
    assert len(open_items) > 0

    target = open_items[0]
    fid = target["id"]

    # 1. Attempting to mark resolved directly while policy still fails MUST be rejected (400)
    bad_resolve = client.patch(
        f"/api/v1/remediation/findings/{fid}",
        json={"status": "resolved"},
    )
    assert bad_resolve.status_code == 400
    assert "re-evaluate" in bad_resolve.json()["detail"].lower()

    # 2. Assign owner, deadline, notes, and move to in_progress
    upd = client.patch(
        f"/api/v1/remediation/findings/{fid}",
        json={
            "status": "in_progress",
            "assignee": "Maya Lin (Cloud Security)",
            "due_date": "2026-12-31",
            "notes": "Scheduled defensive control remediation.",
        },
    )
    assert upd.status_code == 200
    assert upd.json()["status"] == "in_progress"
    assert upd.json()["assignee"] == "Maya Lin (Cloud Security)"

    # 3. Apply fix in isolated demo environment & verify live policy re-evaluation passes
    fix = client.post(
        f"/api/v1/remediation/findings/{fid}/apply-fix",
        json={"assignee": "Maya Lin (Cloud Security)", "note": "Applied fix via Phase 6 test"},
    )
    assert fix.status_code == 200
    fix_body = fix.json()
    assert fix_body["re_evaluation_outcome"] == "pass"
    assert fix_body["status"] == "resolved"
    assert fix_body["posture_after"] >= fix_body["posture_before"]

    # 4. Inspect remediation history trail
    hist = client.get(f"/api/v1/remediation/findings/{fid}/history")
    assert hist.status_code == 200
    assert len(hist.json()["events"]) >= 2

    # 5. Reset demo environment back to deterministic baseline
    reset = client.post("/api/v1/remediation/reset?scenario=startup")
    assert reset.status_code == 200
    assert reset.json()["scenario_slug"] == "startup"


def test_audit_log_redaction_search_category_and_csv_export(client):
    clean = sanitize_audit_details(
        {
            "password": "super-secret-value",
            "api_token": "tok_12345",
            "nested": {"email": "person@example.com", "safe_metric": 42},
            "scenario_slug": "startup",
        }
    )
    assert clean["password"] == "[REDACTED]"
    assert clean["api_token"] == "[REDACTED]"
    assert clean["nested"]["email"] == "[REDACTED]"
    assert clean["nested"]["safe_metric"] == 42

    resp = client.get("/api/v1/audit-logs?category=privacy&limit=20")
    assert resp.status_code == 200
    body = resp.json()
    assert "category_counts" in body
    assert "items" in body

    csv_resp = client.get("/api/v1/audit-logs/export")
    assert csv_resp.status_code == 200
    assert "Timestamp (UTC)" in csv_resp.text


@pytest.mark.parametrize("report_type", [item["report_type"] for item in REPORT_CATALOG])
def test_all_eight_reports_preview_pdf_and_csv(client, report_type: str):
    prev = client.get(f"/api/v1/reports/preview?report_type={report_type}&scenario=startup")
    assert prev.status_code == 200
    p_body = prev.json()
    assert p_body["report_type"] == report_type
    assert len(p_body["kpis"]) == 4
    assert p_body["disclaimer"]

    csv_resp = client.get(
        f"/api/v1/reports/download?report_type={report_type}&format=csv&scenario=startup"
    )
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    assert "OBSCURA Report" in csv_resp.text

    pdf_resp = client.get(
        f"/api/v1/reports/download?report_type={report_type}&format=pdf&scenario=startup"
    )
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert pdf_resp.content.startswith(b"%PDF-")
    assert len(pdf_resp.content) > 2500
