from __future__ import annotations

import math
import random
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import yaml


def _resolve_repo_root() -> Path:
    here = Path(__file__).resolve()
    for candidate in (here.parents[2], here.parents[3]):
        if (candidate / "synthetic-data" / "scenarios.yaml").exists():
            return candidate
    return here.parents[3]


REPO_ROOT = _resolve_repo_root()
DEFAULT_SCENARIOS_FILE = REPO_ROOT / "synthetic-data" / "scenarios.yaml"

RESOURCE_TYPES: tuple[str, ...] = (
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
)

# Balanced realistic distribution across all 10 resource types (sums to 1.00)
RESOURCE_TYPE_WEIGHTS: dict[str, float] = {
    "virtual_machine": 0.16,
    "storage_bucket": 0.14,
    "managed_database": 0.10,
    "virtual_network": 0.08,
    "identity_account": 0.14,
    "service_identity": 0.10,
    "application": 0.10,
    "encryption_key": 0.06,
    "logging_service": 0.06,
    "backup_resource": 0.06,
}

PROVIDER_REGIONS: dict[str, list[str]] = {
    "aws": ["us-east-1", "us-west-2", "ca-central-1", "eu-central-1"],
    "azure": ["eastus", "canadacentral", "westeurope", "westus2"],
    "gcp": ["us-central1", "northamerica-northeast1", "europe-west1", "us-east4"],
}

TYPE_PREFIXES: dict[str, str] = {
    "virtual_machine": "compute-node",
    "storage_bucket": "vault-bucket",
    "managed_database": "ledger-db",
    "virtual_network": "core-vnet",
    "identity_account": "user-id",
    "service_identity": "svc-bot",
    "application": "edge-app",
    "encryption_key": "kms-key",
    "logging_service": "audit-sink",
    "backup_resource": "backup-vault",
}

SYNTHETIC_OWNERS: list[str] = [
    "platform-security@synth.obscura",
    "cloud-foundation@synth.obscura",
    "data-platform@synth.obscura",
    "checkout-engineering@synth.obscura",
    "identity-governance@synth.obscura",
    "finops-core@synth.obscura",
    "reliability-sre@synth.obscura",
]

IAM_ROLES: list[str] = [
    "CloudReadOnly",
    "PlatformEngineer",
    "DataSteward",
    "SecurityAuditor",
    "ReleaseAutomation",
    "DatabaseOperator",
]

PII_CATEGORIES: list[tuple[str, list[str]]] = [
    ("Synthetic Customer Profiles", ["full_name", "email_address", "phone_number", "postal_code"]),
    ("Synthetic Billing Records", ["account_reference", "billing_address", "last4_token"]),
    ("Synthetic HR Directory", ["employee_id", "work_email", "department_code"]),
    ("Synthetic Identity Verification", ["synthetic_doc_ref", "date_of_birth_token", "region"]),
]


@dataclass(frozen=True)
class ScenarioProfile:
    slug: str
    name: str
    description: str
    seed: int
    target_resource_count: int
    provider_weights: dict[str, float]
    environment_weights: dict[str, float]
    maturity_bias: float
    missing_telemetry_rate: float


@dataclass(frozen=True)
class SyntheticEnvironment:
    profile: ScenarioProfile
    seed: int
    resources: list[dict[str, Any]]
    relationships: list[dict[str, Any]]
    iam_identities: list[dict[str, Any]]
    privacy_assets: list[dict[str, Any]]


def load_scenario_profiles(
    scenarios_path: Path = DEFAULT_SCENARIOS_FILE,
) -> dict[str, ScenarioProfile]:
    raw = yaml.safe_load(scenarios_path.read_text(encoding="utf-8"))
    profiles: dict[str, ScenarioProfile] = {}
    for item in raw["scenarios"]:
        prof = ScenarioProfile(
            slug=str(item["slug"]),
            name=str(item["name"]),
            description=str(item["description"]),
            seed=int(item["seed"]),
            target_resource_count=int(item["target_resource_count"]),
            provider_weights={k: float(v) for k, v in item["provider_weights"].items()},
            environment_weights={k: float(v) for k, v in item["environment_weights"].items()},
            maturity_bias=float(item["maturity_bias"]),
            missing_telemetry_rate=float(item["missing_telemetry_rate"]),
        )
        profiles[prof.slug] = prof
    return profiles


def _allocate_type_counts(total: int) -> list[tuple[str, int]]:
    """Allocate deterministic exact counts across all 10 resource types (each >= 1)."""
    counts: dict[str, int] = {
        rt: max(1, int(round(total * RESOURCE_TYPE_WEIGHTS[rt]))) for rt in RESOURCE_TYPES
    }
    diff = total - sum(counts.values())
    idx = 0
    while diff != 0:
        rt = RESOURCE_TYPES[idx % len(RESOURCE_TYPES)]
        if diff > 0:
            counts[rt] += 1
            diff -= 1
        elif counts[rt] > 1:
            counts[rt] -= 1
            diff += 1
        idx += 1
    return [(rt, counts[rt]) for rt in RESOURCE_TYPES]


def generate_synthetic_environment(
    scenario_slug: str = "enterprise",
    *,
    seed: int | None = None,
    target_resource_count: int | None = None,
    reference_now: datetime | None = None,
) -> SyntheticEnvironment:
    """
    Deterministically generate a complete synthetic multi-cloud environment.

    Identical (scenario_slug, seed, target_resource_count, reference_now) inputs
    always produce bit-for-bit identical resources, relationships, IAM, and PII assets.
    """
    profiles = load_scenario_profiles()
    if scenario_slug not in profiles:
        raise ValueError(f"Unknown synthetic scenario slug: '{scenario_slug}'")
    profile = profiles[scenario_slug]

    eff_seed = profile.seed if seed is None else seed
    eff_count = max(
        10,
        profile.target_resource_count if target_resource_count is None else target_resource_count,
    )
    now = reference_now or datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC)

    rng = random.Random(eff_seed)  # noqa: S311 - intentional deterministic research seed
    providers = list(profile.provider_weights.keys())
    prov_weights = [profile.provider_weights[p] for p in providers]
    environments = list(profile.environment_weights.keys())
    env_weights = [profile.environment_weights[e] for e in environments]
    bias = profile.maturity_bias
    missing_rate = profile.missing_telemetry_rate

    def prob_bool(base_true: float, allow_missing: bool = False) -> bool | None:
        if allow_missing and rng.random() < missing_rate:
            return None
        threshold = max(0.12, min(0.96, base_true + bias))
        return rng.random() < threshold

    resources: list[dict[str, Any]] = []
    iam_identities: list[dict[str, Any]] = []
    privacy_assets: list[dict[str, Any]] = []

    seq = 0
    for rtype, type_count in _allocate_type_counts(eff_count):
        for local_i in range(1, type_count + 1):
            seq += 1
            # Guarantee every provider and environment is represented early
            if local_i <= len(providers):
                provider = providers[local_i - 1]
            else:
                provider = rng.choices(providers, weights=prov_weights)[0]

            if local_i <= len(environments):
                env = environments[local_i - 1]
            else:
                env = rng.choices(environments, weights=env_weights)[0]

            region = rng.choice(PROVIDER_REGIONS[provider])
            uid = f"{provider}-{rtype[:4]}-{profile.slug[:3]}-{seq:04d}"
            name = f"{TYPE_PREFIXES[rtype]}-{env}-{local_i:03d}"

            crit_weights = [12, 28, 36, 24] if env == "prod" else [38, 36, 20, 6]
            criticality = rng.choices(["low", "medium", "high", "critical"], weights=crit_weights)[
                0
            ]

            if rtype in {"managed_database", "storage_bucket", "backup_resource"}:
                sens_weights = [10, 26, 36, 28] if env == "prod" else [28, 42, 22, 8]
            else:
                sens_weights = [24, 46, 22, 8]
            sensitivity = rng.choices(
                ["public", "internal", "confidential", "restricted"],
                weights=sens_weights,
            )[0]

            if rtype in {"application", "storage_bucket", "virtual_machine"}:
                exp_weights = [40, 28, 16, 16]
            else:
                exp_weights = [58, 26, 10, 6]
            exposure = rng.choices(
                ["private", "internal", "partner", "public"],
                weights=exp_weights,
            )[0]

            # Controlled unassigned owner gap (~9% minus maturity bias)
            owner: str | None = (
                None
                if rng.random() < max(0.03, 0.10 - bias * 0.4)
                else rng.choice(SYNTHETIC_OWNERS)
            )

            enc_at_rest = prob_bool(0.77, allow_missing=True)
            enc_in_transit = prob_bool(0.81, allow_missing=True)
            logging_on = prob_bool(0.75, allow_missing=True)
            backup_on = prob_bool(0.73, allow_missing=True)
            data_classified = prob_bool(0.79, allow_missing=True)

            if rtype in {"logging_service", "backup_resource"}:
                retention_days: int | None = (
                    None
                    if rng.random() < missing_rate * 0.6
                    else rng.choice([30, 60, 90, 180, 365])
                )
            elif sensitivity == "restricted":
                retention_days = rng.choice([90, 180, 365, 540, 730])
            else:
                retention_days = rng.choice([90, 180, 365])

            # Rich resource-type attributes used by the 28 YAML policies
            mfa_enabled = prob_bool(0.78, allow_missing=True)
            phishing_resistant = bool(mfa_enabled) and bool(prob_bool(0.64))
            excessive_perms = not bool(prob_bool(0.76))
            review_days_ago = (
                None
                if rng.random() < missing_rate * 0.6
                else rng.randint(5, 165)
            )
            inactive_days = rng.randint(1, 145)
            key_age_days = rng.randint(15, 520)

            attrs: dict[str, Any] = {
                "synthetic": True,
                "scenario_slug": profile.slug,
                "seed": eff_seed,
                "key_rotation_enabled": prob_bool(0.74, allow_missing=True),
                "key_age_days": key_age_days,
                "hsm_backed": prob_bool(0.76),
                "mfa_enabled": mfa_enabled,
                "phishing_resistant_mfa": phishing_resistant,
                "backup_tested": prob_bool(0.68, allow_missing=True),
                "immutable_backup": prob_bool(0.65),
                "dlp_enabled": prob_bool(0.62, allow_missing=True),
                "log_immutable": prob_bool(0.72),
                "siem_forwarding": prob_bool(0.74),
                "access_review_days_ago": review_days_ago,
                "inactive_days": inactive_days,
                "excessive_permissions": excessive_perms,
                "cost_center_documented": prob_bool(0.80),
                "prod_isolated": prob_bool(0.78),
                "governance_approved": prob_bool(0.76),
                "network_segmented": prob_bool(0.74),
            }

            created_at = now - timedelta(days=rng.randint(10, 420), hours=rng.randint(0, 23))

            resource_dict = {
                "resource_uid": uid,
                "name": name,
                "provider": provider,
                "resource_type": rtype,
                "region": region,
                "environment": env,
                "owner": owner,
                "business_criticality": criticality,
                "data_sensitivity": sensitivity,
                "exposure_level": exposure,
                "encryption_at_rest": enc_at_rest,
                "encryption_in_transit": enc_in_transit,
                "logging_enabled": logging_on,
                "backup_enabled": backup_on,
                "retention_days": retention_days,
                "data_classified": data_classified,
                "attributes_json": attrs,
                "created_at": created_at,
            }
            resources.append(resource_dict)

            # Populate fictional IAM identity records for identity/service resources
            if rtype in {"identity_account", "service_identity"}:
                id_type = "user" if rtype == "identity_account" else "service_identity"
                base_perms = ["cloud:read", "storage:list", "metrics:view"]
                extra_perms = (
                    ["iam:admin:*", "kms:decrypt:*"] if excessive_perms else []
                )
                iam_identities.append(
                    {
                        "identity_uid": f"iam-{uid}",
                        "name": name,
                        "identity_type": id_type,
                        "provider": provider,
                        "environment": env,
                        "mfa_enabled": True if id_type == "service_identity" else mfa_enabled,
                        "status": "inactive" if inactive_days > 90 else "active",
                        "last_activity_at": now - timedelta(days=inactive_days),
                        "last_access_review_at": (
                            None
                            if review_days_ago is None
                            else now - timedelta(days=review_days_ago)
                        ),
                        "permissions_json": base_perms + extra_perms,
                        "unnecessary_permissions_json": extra_perms,
                        "roles_json": [rng.choice(IAM_ROLES)],
                        "linked_resource_uid": uid,
                    }
                )

            # Populate fictional PII privacy assets for confidential/restricted data stores
            if rtype in {"storage_bucket", "managed_database"} and sensitivity in {
                "confidential",
                "restricted",
            }:
                cat_name, fields = rng.choice(PII_CATEGORIES)
                policy_days = 365 if sensitivity == "restricted" else 730
                actual_days = retention_days or 365
                privacy_assets.append(
                    {
                        "resource_uid": uid,
                        "data_category": cat_name,
                        "pii_fields_json": fields,
                        "synthetic_record_count": rng.randint(500, 120_000),
                        "retention_policy_days": policy_days,
                        "actual_retention_days": actual_days,
                        "minimization_compliant": actual_days <= policy_days,
                        "masking_applied": bool(prob_bool(0.58)),
                        "pseudonymized": bool(prob_bool(0.52)),
                        "pia_status": rng.choice(["approved", "in_review", "pending"]),
                    }
                )

    # Generate realistic directed topology relationships within matching provider/environment
    relationships = _build_relationships(resources, rng)

    return SyntheticEnvironment(
        profile=profile,
        seed=eff_seed,
        resources=resources,
        relationships=relationships,
        iam_identities=iam_identities,
        privacy_assets=privacy_assets,
    )


def _build_relationships(
    resources: list[dict[str, Any]],
    rng: random.Random,
) -> list[dict[str, Any]]:
    by_type: dict[str, list[dict[str, Any]]] = {rt: [] for rt in RESOURCE_TYPES}
    for res in resources:
        by_type[res["resource_type"]].append(res)

    edges: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str]] = set()

    def add_edge(src_uid: str, dst_uid: str, rel_type: str) -> None:
        if src_uid == dst_uid:
            return
        key = (src_uid, dst_uid, rel_type)
        if key not in seen:
            seen.add(key)
            edges.append(
                {
                    "source_uid": src_uid,
                    "target_uid": dst_uid,
                    "relationship_type": rel_type,
                    "metadata_json": {"synthetic": True},
                }
            )

    def pick_matching(
        candidates: list[dict[str, Any]],
        res: dict[str, Any],
    ) -> dict[str, Any] | None:
        if not candidates:
            return None
        same_pe = [
            c
            for c in candidates
            if c["provider"] == res["provider"] and c["environment"] == res["environment"]
        ]
        if same_pe:
            return rng.choice(same_pe)
        same_p = [c for c in candidates if c["provider"] == res["provider"]]
        return rng.choice(same_p) if same_p else rng.choice(candidates)

    for app in by_type["application"]:
        db_target = pick_matching(by_type["managed_database"], app)
        if db_target:
            add_edge(app["resource_uid"], db_target["resource_uid"], "reads_from")
        bucket_target = pick_matching(by_type["storage_bucket"], app)
        if bucket_target:
            add_edge(app["resource_uid"], bucket_target["resource_uid"], "reads_from")
        vnet = pick_matching(by_type["virtual_network"], app)
        if vnet:
            add_edge(app["resource_uid"], vnet["resource_uid"], "connects_to")

    for vm in by_type["virtual_machine"]:
        vnet = pick_matching(by_type["virtual_network"], vm)
        if vnet:
            add_edge(vm["resource_uid"], vnet["resource_uid"], "connects_to")
        log_svc = pick_matching(by_type["logging_service"], vm)
        if log_svc:
            add_edge(vm["resource_uid"], log_svc["resource_uid"], "logs_to")

    for store in by_type["storage_bucket"] + by_type["managed_database"]:
        key = pick_matching(by_type["encryption_key"], store)
        if key:
            add_edge(key["resource_uid"], store["resource_uid"], "encrypts")
        bkp = pick_matching(by_type["backup_resource"], store)
        if bkp:
            add_edge(bkp["resource_uid"], store["resource_uid"], "backs_up")
        log_svc = pick_matching(by_type["logging_service"], store)
        if log_svc:
            add_edge(store["resource_uid"], log_svc["resource_uid"], "logs_to")

    for ident in by_type["identity_account"] + by_type["service_identity"]:
        target_pool = (
            by_type["application"] + by_type["managed_database"] + by_type["storage_bucket"]
        )
        target = pick_matching(target_pool, ident)
        if target:
            add_edge(ident["resource_uid"], target["resource_uid"], "accesses")

    return edges


def generate_posture_history(
    *,
    current_posture: float,
    current_compliance: float,
    current_encryption: float,
    current_mfa: float,
    seed: int,
    days: int = 90,
    end_date: date | None = None,
) -> list[dict[str, Any]]:
    """Generate deterministic 90-day historical security telemetry anchored to current state."""
    rng = random.Random(seed + 7919)  # noqa: S311 - deterministic historical seed
    anchor = end_date or date.today()
    rows: list[dict[str, Any]] = []

    for offset in range(days - 1, -1, -1):
        snap_date = anchor - timedelta(days=offset)
        progress = (days - 1 - offset) / max(1, days - 1)
        wave = 0.0 if offset == 0 else math.sin(offset * 0.42) * 1.6 + rng.uniform(-0.7, 0.7)

        posture = round(
            max(10.0, min(99.0, current_posture - 8.4 * (1.0 - progress) + wave)),
            1,
        )
        risk = round(100.0 - posture, 1)
        compliance = round(
            max(15.0, min(99.0, current_compliance - 7.5 * (1.0 - progress) + wave * 0.7)),
            1,
        )
        encryption = round(
            max(20.0, min(99.0, current_encryption - 6.0 * (1.0 - progress) + wave * 0.4)),
            1,
        )
        mfa = round(
            max(25.0, min(99.0, current_mfa - 5.5 * (1.0 - progress) + wave * 0.4)),
            1,
        )

        rows.append(
            {
                "snapshot_date": snap_date,
                "provider": "all",
                "environment": "all",
                "posture_score": posture,
                "overall_risk_score": risk,
                "critical_findings": max(1, int(round(risk / 3.4))),
                "high_findings": max(2, int(round(risk / 1.2))),
                "medium_findings": max(3, int(round(risk / 1.1))),
                "low_findings": max(2, int(round(risk / 1.8))),
                "resolved_count": int(round(progress * 42)),
                "recurred_count": rng.randint(0, 3),
                "compliance_pct": compliance,
                "encryption_pct": encryption,
                "mfa_pct": mfa,
                "mttr_hours": round(max(6.0, 38.0 - progress * 12.5 + rng.uniform(-1.0, 1.0)), 1),
            }
        )
    return rows
