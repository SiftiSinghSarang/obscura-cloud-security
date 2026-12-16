from __future__ import annotations

import pathlib
import re
import subprocess
import sys

import pytest
from pydantic import ValidationError

from app.core.config import Settings, get_settings
from app.core.csv_safety import sanitize_csv_cell, sanitize_csv_row


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("=CMD|' /C calc'!A0", "'=CMD|' /C calc'!A0"),
        ("+SUM(A1:A10)", "'+SUM(A1:A10)"),
        ("@SUM(1+1)*cmd|' /C calc'!A0", "'@SUM(1+1)*cmd|' /C calc'!A0"),
        ("-2+3+cmd|' /C calc'!A0", "'-2+3+cmd|' /C calc'!A0"),
        ("\t=1+1", "'\t=1+1"),
        ("  =HYPERLINK(\"http://evil\")", "'  =HYPERLINK(\"http://evil\")"),
        ("-12.5", "-12.5"),
        (-49, -49),
        (86.4, 86.4),
        ("aws-stor-prod-001", "aws-stor-prod-001"),
        (None, None),
    ],
)
def test_csv_formula_injection_sanitization(raw, expected):
    assert sanitize_csv_cell(raw) == expected


def test_csv_row_sanitization_neutralizes_mixed_payloads():
    row = sanitize_csv_row(["FND-0001", "=1+1", -7.5, "+cmd", "normal text"])
    assert row == ["FND-0001", "'=1+1", -7.5, "'+cmd", "normal text"]


def test_public_demo_mode_restricts_heavy_research_experiments(client, monkeypatch):
    monkeypatch.setenv("OBSCURA_PUBLIC_DEMO_MODE", "true")
    get_settings.cache_clear()
    try:
        # Oversized 30-seed or 1,000-resource experiment MUST be blocked in public demo mode
        blocked = client.post(
            "/api/v1/research/runs",
            json={
                "name": "Oversized Public Demo Attempt",
                "mode": "full",
                "scenarios": ["enterprise"],
                "dataset_sizes": [1000],
                "budget_mode": "fixed_cad",
                "budgets": [5000.0],
                "algorithms": ["severity_first", "knapsack_01"],
                "num_seeds": 30,
                "seed_start": 1000,
                "run_sync": True,
            },
        )
        assert blocked.status_code == 403
        assert "public demo mode" in blocked.json()["detail"].lower()
    finally:
        monkeypatch.delenv("OBSCURA_PUBLIC_DEMO_MODE", raising=False)
        get_settings.cache_clear()


def test_alembic_clean_migration_upgrade_head(tmp_path):
    backend_dir = pathlib.Path(__file__).resolve().parents[1] / "backend"
    db_file = tmp_path / "alembic_clean.db"
    env_vars = {
        "DATABASE_URL": f"sqlite:///{db_file}",
        "PATH": str(pathlib.Path(sys.executable).parent) + ":/usr/bin:/bin",
    }
    proc = subprocess.run(  # noqa: S603 - fixed local alembic invocation
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=backend_dir,
        env=env_vars,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"Alembic upgrade failed: {proc.stderr}"
    assert db_file.exists() and db_file.stat().st_size > 0


def test_remediation_applies_diverse_control_categories_cleanly(client):
    board = client.get("/api/v1/remediation/board?scenario=startup&limit=150").json()
    seen_cats: set[str] = set()
    applied = 0
    for item in board["columns"]["open"]:
        cat = item["category"]
        if cat in seen_cats:
            continue
        resp = client.post(
            f"/api/v1/remediation/findings/{item['id']}/apply-fix",
            json={"assignee": "Priya Nair (IAM Engineering)", "note": f"Verify {cat} fix"},
        )
        assert resp.status_code == 200, f"Failed on {cat} ({item['policy_code']}): {resp.text}"
        assert resp.json()["re_evaluation_outcome"] == "pass"
        seen_cats.add(cat)
        applied += 1
        if applied >= 8:
            break
    assert applied >= 6
    # Cleanly restore baseline after multi-category fix verification
    reset = client.post("/api/v1/remediation/reset?scenario=startup")
    assert reset.status_code == 200


def test_repository_contains_no_real_cloud_keys_or_private_pems():
    repo_root = pathlib.Path(__file__).resolve().parents[1]
    aws_key_re = re.compile(r"\bAKIA[0-9A-Z]{16}\b")
    pem_re = re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")
    scan_dirs = [
        repo_root / "backend" / "app",
        repo_root / "frontend" / "src",
        repo_root / "policies",
    ]

    for root in scan_dirs:
        for fp in root.rglob("*"):
            if fp.is_file() and fp.suffix in {".py", ".ts", ".tsx", ".yaml", ".yml", ".json"}:
                txt = fp.read_text(encoding="utf-8", errors="ignore")
                assert not aws_key_re.search(txt), f"Potential AWS key found in {fp}"
                assert not pem_re.search(txt), f"Potential private key found in {fp}"


def test_production_mode_rejects_default_jwt_secret():
    with pytest.raises(ValidationError, match="JWT_SECRET_KEY"):
        Settings(
            _env_file=None,
            OBSCURA_ENV="production",
            SEED_DEMO_ACCOUNTS=False,
        )


def test_production_mode_rejects_default_demo_passwords():
    strong_jwt = "9f8e7d6c5b4a39281716151413121110aabbccddeeff00112233445566778899"
    with pytest.raises(ValidationError, match="DEMO_ANALYST_PASSWORD"):
        Settings(
            _env_file=None,
            OBSCURA_ENV="production",
            JWT_SECRET_KEY=strong_jwt,
            SEED_DEMO_ACCOUNTS=True,
        )
    with pytest.raises(ValidationError, match="DEMO_ADMIN_PASSWORD"):
        Settings(
            _env_file=None,
            OBSCURA_ENV="production",
            JWT_SECRET_KEY=strong_jwt,
            SEED_DEMO_ACCOUNTS=True,
            DEMO_ANALYST_PASSWORD="Unique-Analyst-Passphrase-9941!",
        )


def test_production_mode_rejects_debug_and_accepts_hardened_config():
    strong_jwt = "9f8e7d6c5b4a39281716151413121110aabbccddeeff00112233445566778899"
    with pytest.raises(ValidationError, match="OBSCURA_DEBUG"):
        Settings(
            _env_file=None,
            OBSCURA_ENV="production",
            OBSCURA_DEBUG=True,
            JWT_SECRET_KEY=strong_jwt,
            SEED_DEMO_ACCOUNTS=False,
        )

    hardened = Settings(
        _env_file=None,
        OBSCURA_ENV="production",
        OBSCURA_DEBUG=False,
        JWT_SECRET_KEY=strong_jwt,
        SEED_DEMO_ACCOUNTS=True,
        DEMO_ANALYST_PASSWORD="Unique-Analyst-Passphrase-9941!",
        DEMO_ADMIN_PASSWORD="Unique-Admin-Passphrase-7732!",
    )
    assert hardened.obscura_env == "production"
    assert hardened.jwt_secret_key == strong_jwt


def test_public_demo_mode_keeps_shared_db_immutable_while_allowing_simulations(
    client,
    test_settings,
    monkeypatch,
):
    monkeypatch.setenv("OBSCURA_PUBLIC_DEMO_MODE", "true")
    monkeypatch.setattr(test_settings, "public_demo_mode", True)
    get_settings.cache_clear()
    try:
        health = client.get("/api/v1/health").json()
        assert health["public_demo_mode"] is True

        # Interactive What-If simulation MUST still succeed without mutating shared DB
        sim = client.post(
            "/api/v1/simulator/run",
            json={
                "scenario": "startup",
                "encryption_target_pct": 95.0,
                "mfa_target_pct": 95.0,
                "backup_target_pct": None,
                "logging_target_pct": None,
                "data_classification_target_pct": None,
                "ownership_target_pct": None,
                "complete_access_reviews": False,
                "reduce_unnecessary_permissions": False,
                "deactivate_inactive_accounts": False,
            },
        )
        assert sim.status_code == 200
        assert sim.json()["simulated"]["posture_score"] >= sim.json()["current"]["posture_score"]

        # Persistent scenario saves MUST be blocked in public demo mode
        save_resp = client.post(
            "/api/v1/simulator/scenarios",
            json={
                "scenario": "startup",
                "name": "Should Not Persist",
                "encryption_target_pct": 90.0,
                "mfa_target_pct": None,
                "backup_target_pct": None,
                "logging_target_pct": None,
                "data_classification_target_pct": None,
                "ownership_target_pct": None,
            },
        )
        assert save_resp.status_code == 403

        # Remediation apply-fix MUST evaluate PASS in memory without mutating shared DB
        board_before = client.get("/api/v1/remediation/board?scenario=startup&limit=10").json()
        first_open = board_before["columns"]["open"][0]
        fix_resp = client.post(
            f"/api/v1/remediation/findings/{first_open['id']}/apply-fix",
            json={"note": "Public demo simulation test"},
        )
        assert fix_resp.status_code == 200
        fix_body = fix_resp.json()
        assert fix_body["re_evaluation_outcome"] == "pass"
        assert fix_body["simulated_only"] is True

        # Verify finding is STILL open in the shared database
        hist = client.get(f"/api/v1/remediation/findings/{first_open['id']}/history").json()
        assert hist["status"] == "open"
    finally:
        monkeypatch.delenv("OBSCURA_PUBLIC_DEMO_MODE", raising=False)
        get_settings.cache_clear()


def test_single_service_spa_serving_handles_direct_refresh_api_404_and_traversal(tmp_path):
    from fastapi.testclient import TestClient

    from app.main import create_app

    static_dir = tmp_path / "static"
    assets_dir = static_dir / "assets"
    assets_dir.mkdir(parents=True)
    (static_dir / "index.html").write_text("<!doctype html><div id='root'>OBSCURA SPA</div>")
    (assets_dir / "bundle.js").write_text("console.log('obscura');")
    secret_outside = tmp_path / "outside.txt"
    secret_outside.write_text("DO_NOT_SERVE")

    cfg = Settings(
        _env_file=None,
        OBSCURA_ENV="test",
        DATABASE_URL=f"sqlite:///{tmp_path / 'spa_test.db'}",
        STATIC_DIR=str(static_dir),
    )
    spa_app = create_app(settings_override=cfg)
    with TestClient(spa_app) as spa_client:
        # Root and deep client-side routes return index.html (200 OK)
        for route in ("/", "/inventory", "/risk-simulator", "/research-lab", "/settings"):
            r = spa_client.get(route)
            assert r.status_code == 200
            assert "OBSCURA SPA" in r.text
            assert "script-src 'self'" in r.headers.get("content-security-policy", "")

        # Hashed asset bundle served without API rate-limit header
        asset_r = spa_client.get("/assets/bundle.js")
        assert asset_r.status_code == 200
        assert "console.log('obscura')" in asset_r.text
        assert "x-ratelimit-limit" not in asset_r.headers

        # Unknown API route returns JSON 404 (never index.html)
        bad_api = spa_client.get("/api/v1/does-not-exist")
        assert bad_api.status_code == 404
        assert bad_api.headers["content-type"].startswith("application/json")

        # Path traversal attempt never leaks outside static_dir
        trav = spa_client.get("/../outside.txt")
        assert "DO_NOT_SERVE" not in trav.text
