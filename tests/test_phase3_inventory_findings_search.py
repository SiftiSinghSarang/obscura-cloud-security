from __future__ import annotations

import csv
import io

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import CloudResource, Finding, Scenario


def test_inventory_filtering_sorting_pagination_csv_and_detail(client: TestClient) -> None:
    # Base inventory for Enterprise Multi-Cloud (540 resources)
    resp = client.get("/api/v1/inventory?scenario=enterprise&page=1&page_size=15")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 540
    assert len(body["items"]) == 15
    assert body["total_pages"] == 36

    # Verify descending risk_score sorting
    scores = [item["risk_score"] for item in body["items"]]
    assert scores == sorted(scores, reverse=True)

    # Multi-facet filter: AWS + Production + Unencrypted
    filtered = client.get(
        "/api/v1/inventory?scenario=enterprise&provider=aws&environment=prod"
        "&encryption_status=disabled"
    )
    assert filtered.status_code == 200
    f_body = filtered.json()
    assert f_body["total"] > 0
    for item in f_body["items"]:
        assert item["provider"] == "aws"
        assert item["environment"] == "prod"
        assert item["encryption_at_rest"] is False

    # CSV export matches exact filtered total
    csv_resp = client.get(
        "/api/v1/inventory/export.csv?scenario=enterprise&provider=aws&environment=prod"
        "&encryption_status=disabled"
    )
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    rows = list(csv.DictReader(io.StringIO(csv_resp.text)))
    assert len(rows) == f_body["total"]
    assert all(row["provider"] == "aws" and row["environment"] == "prod" for row in rows)

    # Inspect single resource detail side-panel payload
    sample_uid = body["items"][0]["resource_uid"]
    detail = client.get(f"/api/v1/inventory/{sample_uid}?scenario=enterprise")
    assert detail.status_code == 200
    d = detail.json()
    assert d["resource"]["resource_uid"] == sample_uid
    assert len(d["applicable_policies"]) > 0
    if d["findings"]:
        assert "risk score" in d["findings"][0]["why_this_score"].lower()


def test_findings_filtering_explainability_and_no_duplicates(
    client: TestClient,
    db_session: Session,
) -> None:
    resp = client.get("/api/v1/findings?scenario=enterprise&status=open&page=1&page_size=25")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] > 0
    assert data["severity_counts"]["total"] == data["total"]
    assert (
        data["severity_counts"]["critical"]
        + data["severity_counts"]["high"]
        + data["severity_counts"]["medium"]
        + data["severity_counts"]["low"]
    ) == data["total"]

    first = data["items"][0]
    assert first["finding_uid"].startswith("FND-")
    assert first["policy_code"].startswith("OBS-")
    assert isinstance(first["expected_state"], dict)
    assert isinstance(first["actual_state"], dict)
    assert first["remediation_guidance"]
    assert "risk score" in first["why_this_score"].lower()

    # Cross-check against DB records directly & guarantee zero duplicate findings
    sc = db_session.scalar(select(Scenario).where(Scenario.slug == "enterprise"))
    assert sc is not None
    db_open_count = int(
        db_session.scalar(
            select(func.count(Finding.id)).where(
                Finding.scenario_id == sc.id,
                Finding.status == "open",
            )
        )
        or 0
    )
    assert data["total"] == db_open_count

    db_all_pairs = db_session.execute(
        select(Finding.resource_id, Finding.policy_id).where(Finding.scenario_id == sc.id)
    ).all()
    assert len(db_all_pairs) == len(set(db_all_pairs))

    # Overview stats must match DB records identically
    ov = client.get("/api/v1/overview?scenario=enterprise").json()
    db_res_count = int(
        db_session.scalar(
            select(func.count(CloudResource.id)).where(CloudResource.scenario_id == sc.id)
        )
        or 0
    )
    assert ov["total_resources"] == db_res_count
    assert ov["severity_counts"]["total_open"] == db_open_count


def test_scenario_query_switching_and_global_search(client: TestClient) -> None:
    expected = {
        "startup": 300,
        "ecommerce": 380,
        "financial": 450,
        "enterprise": 540,
    }
    for slug, count in expected.items():
        ov = client.get(f"/api/v1/overview?scenario={slug}")
        assert ov.status_code == 200
        assert ov.json()["total_resources"] == count

        inv = client.get(f"/api/v1/inventory?scenario={slug}&page_size=5")
        assert inv.status_code == 200
        assert inv.json()["total"] == count

    # Global search finds resources, findings, and policies
    search = client.get("/api/v1/search?q=encryption&scenario=enterprise")
    assert search.status_code == 200
    s_body = search.json()
    assert len(s_body["policies"]) > 0
    assert len(s_body["findings"]) > 0
