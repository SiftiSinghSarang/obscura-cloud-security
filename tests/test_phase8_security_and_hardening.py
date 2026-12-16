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
