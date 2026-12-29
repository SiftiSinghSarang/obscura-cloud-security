from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import hash_password
from app.db.models import (
    AuditLog,
    ResilienceModelConfig,
    RiskModelConfig,
    Scenario,
    User,
)

DEFAULT_SCENARIOS: list[dict[str, object]] = [
    {
        "slug": "startup",
        "name": "Small Startup",
        "description": (
            "Simulated early-stage SaaS startup operating ~300 synthetic resources "
            "across AWS and GCP with fast-moving development practices."
        ),
        "seed": 101,
        "target_resource_count": 300,
    },
    {
        "slug": "ecommerce",
        "name": "Growing E-Commerce Company",
        "description": (
            "Simulated high-growth digital retail platform with ~380 synthetic "
            "multi-cloud assets handling synthetic customer and payment metadata."
        ),
        "seed": 202,
        "target_resource_count": 380,
    },
    {
        "slug": "financial",
        "name": "Regulated Financial Organization",
        "description": (
            "Simulated regulated financial institution with ~450 synthetic cloud "
            "resources, stricter baseline controls, and sensitive synthetic data stores."
        ),
        "seed": 303,
        "target_resource_count": 450,
    },
    {
        "slug": "enterprise",
        "name": "Enterprise Multi-Cloud Environment",
        "description": (
            "Simulated global enterprise spanning ~540 synthetic AWS, Azure, and GCP "
            "resources across development, testing, and production environments."
        ),
        "seed": 42,
        "target_resource_count": 540,
    },
]


def record_audit_event(
    db: Session,
    *,
    actor_username: str,
    actor_role: str,
    event_type: str,
    entity_type: str,
    summary: str,
    entity_id: str | None = None,
    details: dict | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    entry = AuditLog(
        actor_username=actor_username,
        actor_role=actor_role,
        event_type=event_type,
        entity_type=entity_type,
        entity_id=entity_id,
        summary=summary,
        details_json=details or {},
        ip_address=ip_address,
    )
    db.add(entry)
    return entry


def bootstrap_initial_data(db: Session, settings: Settings) -> None:
    """Idempotently seed baseline scenarios, default risk model, and demo RBAC accounts."""
    # 1. Default risk scoring configuration (experimental weighted model)
    existing_model = db.scalar(select(RiskModelConfig).where(RiskModelConfig.is_active.is_(True)))
    if existing_model is None:
        db.add(
            RiskModelConfig(
                name="default-experimental-v1",
                w_severity=0.30,
                w_criticality=0.25,
                w_sensitivity=0.20,
                w_exposure=0.15,
                w_control_gap=0.10,
                missing_data_strategy="conservative_midpoint",
                aggregation_method="dominant_bounded_residual",
                residual_alpha=0.15,
                is_active=True,
                updated_by="system",
            )
        )

    # 1b. Default experimental resilience scoring weights (strictly separate from security risk)
    existing_resilience_model = db.scalar(
        select(ResilienceModelConfig).where(ResilienceModelConfig.is_active.is_(True))
    )
    if existing_resilience_model is None:
        db.add(
            ResilienceModelConfig(
                name="OBSCURA Experimental Resilience Model",
                w_backup_coverage=0.20,
                w_rto_compliance=0.20,
                w_rpo_compliance=0.20,
                w_redundancy=0.15,
                w_restoration_testing=0.15,
                w_dependency_resilience=0.10,
                is_active=True,
                updated_by="system",
            )
        )

    # 2. Selectable synthetic organization scenarios
    existing_slugs = set(db.scalars(select(Scenario.slug)).all())
    for item in DEFAULT_SCENARIOS:
        slug = str(item["slug"])
        if slug not in existing_slugs:
            db.add(
                Scenario(
                    slug=slug,
                    name=str(item["name"]),
                    description=str(item["description"]),
                    seed=int(item["seed"]),  # type: ignore[arg-type]
                    target_resource_count=int(item["target_resource_count"]),  # type: ignore[arg-type]
                    is_active=(slug == settings.default_scenario_slug),
                    is_seeded=False,
                )
            )

    # Ensure at least one scenario is marked active
    db.flush()
    active_scenario = db.scalar(select(Scenario).where(Scenario.is_active.is_(True)))
    if active_scenario is None:
        fallback = db.scalar(select(Scenario).order_by(Scenario.id.asc()))
        if fallback is not None:
            fallback.is_active = True

    # 3. Demo RBAC accounts (Argon2id hashed)
    if settings.seed_demo_accounts:
        demo_users = [
            (
                "analyst",
                "analyst@obscura.local",
                "Alex Rivera (Security Analyst)",
                settings.demo_analyst_password,
                "analyst",
            ),
            (
                "admin",
                "admin@obscura.local",
                "Morgan Chen (Cloud Security Architect)",
                settings.demo_admin_password,
                "admin",
            ),
        ]
        for username, email, full_name, plain_pw, role in demo_users:
            if db.scalar(select(User).where(User.username == username)) is None:
                db.add(
                    User(
                        username=username,
                        email=email,
                        full_name=full_name,
                        password_hash=hash_password(plain_pw),
                        role=role,
                        is_active=True,
                    )
                )

    if db.scalar(select(AuditLog.id).limit(1)) is None:
        record_audit_event(
            db,
            actor_username="system",
            actor_role="admin",
            event_type="system.bootstrap",
            entity_type="platform",
            summary=(
                "Initialized OBSCURA baseline schema, risk model defaults, "
                "and synthetic scenarios."
            ),
            details={"default_scenario": settings.default_scenario_slug},
        )

    db.commit()
