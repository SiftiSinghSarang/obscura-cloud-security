from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.db.models import AuditLog

SENSITIVE_KEY_FRAGMENTS = (
    "password",
    "passwd",
    "secret",
    "token",
    "api_key",
    "apikey",
    "authorization",
    "cookie",
    "ssn",
    "sin",
    "credit_card",
    "email",
    "raw_pii",
    "full_name",
)


def sanitize_audit_details(details: dict[str, Any] | None) -> dict[str, Any]:
    """Recursively strip or redact any potentially sensitive keys before persisting audit logs."""
    if not details:
        return {}
    clean: dict[str, Any] = {}
    for key, val in details.items():
        lowered = str(key).lower()
        if any(frag in lowered for frag in SENSITIVE_KEY_FRAGMENTS):
            clean[str(key)] = "[REDACTED]"
        elif isinstance(val, dict):
            clean[str(key)] = sanitize_audit_details(val)
        elif isinstance(val, list):
            clean[str(key)] = [
                sanitize_audit_details(item) if isinstance(item, dict) else item
                for item in val[:25]
            ]
        else:
            clean[str(key)] = val
    return clean


def record_audit_event(
    db: Session,
    *,
    actor_username: str,
    actor_role: str,
    event_type: str,
    entity_type: str,
    entity_id: str | None = None,
    summary: str,
    details: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    """Persist a sanitized audit log entry into the platform audit trail."""
    entry = AuditLog(
        actor_username=actor_username[:64],
        actor_role=actor_role[:24],
        event_type=event_type[:64],
        entity_type=entity_type[:48],
        entity_id=entity_id[:64] if entity_id else None,
        summary=summary[:255],
        details_json=sanitize_audit_details(details),
        ip_address=ip_address[:64] if ip_address else None,
    )
    db.add(entry)
    return entry
