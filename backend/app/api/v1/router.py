from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import (
    analytics,
    audit,
    auth,
    compliance,
    findings,
    health,
    iam,
    infrastructure,
    inventory,
    overview,
    policies,
    privacy,
    remediation,
    reports,
    research,
    resilience,
    scenarios,
    search,
    settings,
    simulator,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(overview.router)
api_router.include_router(inventory.router)
api_router.include_router(infrastructure.router)
api_router.include_router(iam.router)
api_router.include_router(simulator.router)
api_router.include_router(compliance.router)
api_router.include_router(privacy.router)
api_router.include_router(analytics.router)
api_router.include_router(remediation.router)
api_router.include_router(reports.router)
api_router.include_router(research.router)
api_router.include_router(resilience.router)
api_router.include_router(findings.router)
api_router.include_router(policies.router)
api_router.include_router(search.router)
api_router.include_router(scenarios.router)
api_router.include_router(settings.router)
api_router.include_router(audit.router)
