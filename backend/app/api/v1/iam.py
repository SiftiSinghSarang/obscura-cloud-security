from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import AuthPrincipal, get_current_principal
from app.db.models import CloudResource, IAMIdentity
from app.db.session import get_db
from app.engines.pipeline import resolve_scenario

router = APIRouter(prefix="/iam", tags=["Identity & Access Management"])

AccessLevel = Literal["none", "read", "write", "admin"]
ACCESS_RANK: dict[str, int] = {"none": 0, "read": 1, "write": 2, "admin": 3}

ROLE_TO_DEPARTMENT: dict[str, str] = {
    "CloudReadOnly": "FinOps & Operations",
    "PlatformEngineer": "Cloud Platform Engineering",
    "DataSteward": "Data Governance & Analytics",
    "SecurityAuditor": "Information Security",
    "ReleaseAutomation": "CI/CD Release Engineering",
    "DatabaseOperator": "Database Reliability",
}

PRIVILEGED_ROLES = {"PlatformEngineer", "DatabaseOperator", "ReleaseAutomation"}

RESOURCE_CATEGORIES: list[tuple[str, str]] = [
    ("compute", "Compute / VMs"),
    ("storage", "Storage Buckets"),
    ("databases", "Managed Databases"),
    ("networks", "Virtual Networks"),
    ("iam", "IAM & Identities"),
    ("keys_logs", "Keys & Audit Logs"),
]

# Defined least-privilege business requirement baseline per fictional role
ROLE_BUSINESS_REQUIREMENTS: dict[str, dict[str, AccessLevel]] = {
    "CloudReadOnly": {
        "compute": "read",
        "storage": "read",
        "databases": "none",
        "networks": "read",
        "iam": "none",
        "keys_logs": "read",
    },
    "SecurityAuditor": {
        "compute": "read",
        "storage": "read",
        "databases": "read",
        "networks": "read",
        "iam": "read",
        "keys_logs": "read",
    },
    "PlatformEngineer": {
        "compute": "write",
        "storage": "write",
        "databases": "read",
        "networks": "write",
        "iam": "read",
        "keys_logs": "read",
    },
    "DataSteward": {
        "compute": "none",
        "storage": "write",
        "databases": "write",
        "networks": "none",
        "iam": "none",
        "keys_logs": "read",
    },
    "ReleaseAutomation": {
        "compute": "write",
        "storage": "write",
        "databases": "none",
        "networks": "read",
        "iam": "none",
        "keys_logs": "none",
    },
    "DatabaseOperator": {
        "compute": "read",
        "storage": "write",
        "databases": "admin",
        "networks": "read",
        "iam": "none",
        "keys_logs": "read",
    },
}


class AccessReviewHistoryEntry(BaseModel):
    review_date: str
    reviewer: str
    outcome: str
    notes: str


class IAMIdentityProfile(BaseModel):
    id: int
    identity_uid: str
    name: str
    department: str
    identity_type: str
    provider: str
    environment: str
    assigned_role: str
    roles: list[str]
    permissions: list[str]
    unnecessary_permissions: list[str]
    mfa_enabled: bool | None
    status: str
    is_privileged: bool
    review_overdue: bool
    governance_status: str
    created_at: str
    last_activity_at: str | None
    last_access_review_at: str | None
    linked_resource_uid: str | None
    review_history: list[AccessReviewHistoryEntry]


class RoleDistributionItem(BaseModel):
    role: str
    count: int
    privileged: bool
    over_entitled_count: int


class IAMSummaryMetrics(BaseModel):
    total_identities: int
    active_accounts: int
    inactive_accounts: int
    mfa_adoption_pct: float
    privileged_accounts: int
    service_identities: int
    pending_access_reviews: int
    least_privilege_compliance_pct: float


class IAMOverviewResponse(BaseModel):
    scenario_slug: str
    scenario_name: str
    metrics: IAMSummaryMetrics
    role_distribution: list[RoleDistributionItem]
    items: list[IAMIdentityProfile]
    total: int
    page: int
    page_size: int
    total_pages: int


class MatrixCell(BaseModel):
    category_key: str
    category_label: str
    assigned_level: AccessLevel
    required_level: AccessLevel
    over_privileged: bool
    affected_identities: int
    tooltip: str


class MatrixRoleRow(BaseModel):
    role: str
    department: str
    identity_count: int
    over_entitled_identities: int
    cells: list[MatrixCell]


class RolePermissionMatrixResponse(BaseModel):
    scenario_slug: str
    categories: list[dict[str, str]]
    rows: list[MatrixRoleRow]


class ZeroTrustRequest(BaseModel):
    scenario: str | None = None
    identity_uid: str
    resource_uid: str
    device_compliance: Literal["compliant", "non_compliant", "unmanaged"]
    mfa_verified: bool
    location_trust: Literal["corporate_trusted", "known_remote", "untrusted_external"]
    requested_access: Literal["read", "write", "admin"]
    access_time: Literal["business_hours", "after_hours", "maintenance_window"]


class ZeroTrustPolicyCheck(BaseModel):
    rule_id: str
    rule_name: str
    outcome: Literal["pass", "step_up", "block"]
    explanation: str


class ZeroTrustResponse(BaseModel):
    decision: Literal["allow", "require_additional_verification", "deny"]
    decision_label: str
    contextual_risk_score: float
    identity_name: str
    identity_role: str
    resource_name: str
    resource_sensitivity: str
    resource_environment: str
    policy_checks: list[ZeroTrustPolicyCheck]
    summary: str
    educational_disclaimer: str


class IAMImprovementRequest(BaseModel):
    scenario: str | None = None
    enable_mfa: bool = True
    complete_access_reviews: bool = True
    remove_unnecessary_permissions: bool = True
    deactivate_dormant_accounts: bool = True


class IAMSimulationMetrics(BaseModel):
    mfa_adoption_pct: float
    pending_access_reviews: int
    least_privilege_compliance_pct: float
    dormant_active_risk_count: int
    over_privileged_accounts: int
    iam_governance_score: float


class IAMImprovementResponse(BaseModel):
    scenario_slug: str
    current: IAMSimulationMetrics
    simulated: IAMSimulationMetrics
    governance_score_delta: float
    affected_identities: int
    estimated_effort_hours: float
    actions_applied: list[str]
    reversible_notice: str


def _is_review_overdue(last_review: datetime | None, reference_now: datetime) -> bool:
    if last_review is None:
        return True
    lr = last_review if last_review.tzinfo else last_review.replace(tzinfo=UTC)
    return (reference_now - lr).days > 90


def _is_privileged_identity(ident: IAMIdentity) -> bool:
    role = ident.roles_json[0] if ident.roles_json else "CloudReadOnly"
    return role in PRIVILEGED_ROLES or len(ident.unnecessary_permissions_json) > 0


def _build_identity_profile(
    ident: IAMIdentity,
    linked_res: CloudResource | None,
    reference_now: datetime,
) -> IAMIdentityProfile:
    role = ident.roles_json[0] if ident.roles_json else "CloudReadOnly"
    dept = ROLE_TO_DEPARTMENT.get(role, "Cloud Engineering")
    overdue = _is_review_overdue(ident.last_access_review_at, reference_now)
    privileged = _is_privileged_identity(ident)
    has_excess = len(ident.unnecessary_permissions_json) > 0
    mfa_gap = ident.identity_type == "user" and ident.mfa_enabled is not True

    if has_excess or mfa_gap:
        gov_status = "non_compliant"
    elif overdue or ident.status == "inactive":
        gov_status = "review_required"
    else:
        gov_status = "compliant"

    created = (
        linked_res.created_at.isoformat()
        if linked_res is not None
        else (reference_now - timedelta(days=180)).isoformat()
    )

    review_history: list[AccessReviewHistoryEntry] = []
    if ident.last_access_review_at is not None:
        lr = (
            ident.last_access_review_at
            if ident.last_access_review_at.tzinfo
            else ident.last_access_review_at.replace(tzinfo=UTC)
        )
        review_history.append(
            AccessReviewHistoryEntry(
                review_date=lr.strftime("%Y-%m-%d"),
                reviewer="identity-governance@synth.obscura",
                outcome="Approved with findings" if has_excess else "Certified",
                notes=(
                    "Flagged wildcard entitlements for least-privilege cleanup."
                    if has_excess
                    else "Role entitlements verified against department baseline."
                ),
            )
        )
        prior_date = lr - timedelta(days=90)
        review_history.append(
            AccessReviewHistoryEntry(
                review_date=prior_date.strftime("%Y-%m-%d"),
                reviewer="security-ops@synth.obscura",
                outcome="Certified",
                notes="Quarterly synthetic entitlement attestation completed.",
            )
        )
    else:
        review_history.append(
            AccessReviewHistoryEntry(
                review_date="Pending",
                reviewer="Unassigned",
                outcome="Overdue",
                notes="No documented access review recorded in synthetic telemetry.",
            )
        )

    return IAMIdentityProfile(
        id=ident.id,
        identity_uid=ident.identity_uid,
        name=ident.name,
        department=dept,
        identity_type=ident.identity_type,
        provider=ident.provider,
        environment=ident.environment,
        assigned_role=role,
        roles=list(ident.roles_json),
        permissions=list(ident.permissions_json),
        unnecessary_permissions=list(ident.unnecessary_permissions_json),
        mfa_enabled=ident.mfa_enabled,
        status=ident.status,
        is_privileged=privileged,
        review_overdue=overdue,
        governance_status=gov_status,
        created_at=created,
        last_activity_at=ident.last_activity_at.isoformat() if ident.last_activity_at else None,
        last_access_review_at=(
            ident.last_access_review_at.isoformat() if ident.last_access_review_at else None
        ),
        linked_resource_uid=linked_res.resource_uid if linked_res else None,
        review_history=review_history,
    )


@router.get(
    "/overview",
    response_model=IAMOverviewResponse,
    summary="Fictional IAM governance dashboard metrics, role breakdown, and searchable profiles",
)
def get_iam_overview(
    scenario: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    provider: str = Query(default="all", pattern="^(all|aws|azure|gcp)$"),
    environment: str = Query(default="all", pattern="^(all|prod|test|dev)$"),
    identity_type: str = Query(default="all", pattern="^(all|user|service_identity)$"),
    account_status: str = Query(
        default="all",
        alias="status",
        pattern="^(all|active|inactive|disabled)$",
    ),
    mfa_status: str = Query(default="all", pattern="^(all|enabled|disabled|unknown)$"),
    privileged_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=5, le=100),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> IAMOverviewResponse:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    identities = list(
        db.scalars(
            select(IAMIdentity)
            .where(IAMIdentity.scenario_id == sc.id)
            .order_by(IAMIdentity.identity_uid.asc())
        ).all()
    )
    resources_by_id = {
        r.id: r
        for r in db.scalars(select(CloudResource).where(CloudResource.scenario_id == sc.id)).all()
    }

    now = datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC)

    # Compute scenario-wide IAM metrics dynamically
    total_all = len(identities)
    human_ids = [i for i in identities if i.identity_type == "user"]
    mfa_pct = (
        round((sum(1 for i in human_ids if i.mfa_enabled is True) / len(human_ids)) * 100.0, 1)
        if human_ids
        else 100.0
    )
    lp_ok = sum(1 for i in identities if len(i.unnecessary_permissions_json) == 0)
    lp_pct = round((lp_ok / total_all) * 100.0, 1) if total_all else 100.0

    metrics = IAMSummaryMetrics(
        total_identities=total_all,
        active_accounts=sum(1 for i in identities if i.status == "active"),
        inactive_accounts=sum(1 for i in identities if i.status != "active"),
        mfa_adoption_pct=mfa_pct,
        privileged_accounts=sum(1 for i in identities if _is_privileged_identity(i)),
        service_identities=sum(1 for i in identities if i.identity_type == "service_identity"),
        pending_access_reviews=sum(
            1 for i in identities if _is_review_overdue(i.last_access_review_at, now)
        ),
        least_privilege_compliance_pct=lp_pct,
    )

    role_counts: dict[str, list[IAMIdentity]] = {}
    for ident in identities:
        role_name = ident.roles_json[0] if ident.roles_json else "CloudReadOnly"
        role_counts.setdefault(role_name, []).append(ident)

    role_distribution = [
        RoleDistributionItem(
            role=role,
            count=len(members),
            privileged=role in PRIVILEGED_ROLES,
            over_entitled_count=sum(
                1 for m in members if len(m.unnecessary_permissions_json) > 0
            ),
        )
        for role, members in sorted(role_counts.items(), key=lambda kv: (-len(kv[1]), kv[0]))
    ]

    # Filter table rows
    needle = search.strip().lower() if search and search.strip() else None
    filtered: list[IAMIdentityProfile] = []
    for ident in identities:
        if provider != "all" and ident.provider != provider:
            continue
        if environment != "all" and ident.environment != environment:
            continue
        if identity_type != "all" and ident.identity_type != identity_type:
            continue
        if account_status != "all" and ident.status != account_status:
            continue
        if mfa_status == "enabled" and ident.mfa_enabled is not True:
            continue
        if mfa_status == "disabled" and ident.mfa_enabled is not False:
            continue
        if mfa_status == "unknown" and ident.mfa_enabled is not None:
            continue
        if privileged_only and not _is_privileged_identity(ident):
            continue

        profile = _build_identity_profile(
            ident,
            resources_by_id.get(ident.linked_resource_id) if ident.linked_resource_id else None,
            now,
        )
        if needle:
            hay = (
                f"{profile.name} {profile.identity_uid} {profile.department} "
                f"{profile.assigned_role} {profile.provider}"
            ).lower()
            if needle not in hay:
                continue
        filtered.append(profile)

    # Sort non-compliant / privileged accounts to top for visibility
    gov_order = {"non_compliant": 0, "review_required": 1, "compliant": 2}
    filtered.sort(key=lambda p: (gov_order.get(p.governance_status, 3), p.identity_uid))

    total = len(filtered)
    total_pages = max(1, (total + page_size - 1) // page_size)
    safe_page = min(page, total_pages)
    start = (safe_page - 1) * page_size

    return IAMOverviewResponse(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        metrics=metrics,
        role_distribution=role_distribution,
        items=filtered[start : start + page_size],
        total=total,
        page=safe_page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get(
    "/matrix",
    response_model=RolePermissionMatrixResponse,
    summary="Interactive Role-Permission Matrix comparing assigned vs required privileges",
)
def get_role_permission_matrix(
    scenario: str | None = Query(default=None),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> RolePermissionMatrixResponse:
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Synthetic scenario not found.")

    identities = list(
        db.scalars(select(IAMIdentity).where(IAMIdentity.scenario_id == sc.id)).all()
    )
    by_role: dict[str, list[IAMIdentity]] = {role: [] for role in ROLE_BUSINESS_REQUIREMENTS}
    for ident in identities:
        role = ident.roles_json[0] if ident.roles_json else "CloudReadOnly"
        by_role.setdefault(role, []).append(ident)

    rows: list[MatrixRoleRow] = []
    for role, req_map in ROLE_BUSINESS_REQUIREMENTS.items():
        members = by_role.get(role, [])
        over_entitled = [m for m in members if len(m.unnecessary_permissions_json) > 0]
        has_iam_wildcard = any("iam:admin:*" in m.unnecessary_permissions_json for m in members)
        has_kms_wildcard = any("kms:decrypt:*" in m.unnecessary_permissions_json for m in members)

        cells: list[MatrixCell] = []
        for cat_key, cat_label in RESOURCE_CATEGORIES:
            required = req_map[cat_key]
            assigned: AccessLevel = required
            affected = len(members)

            # Reflect real excessive permissions found in the active scenario's identities
            if cat_key == "iam" and has_iam_wildcard:
                assigned = "admin"
                affected = len(over_entitled)
            elif cat_key == "keys_logs" and has_kms_wildcard and required != "admin":
                assigned = "write"
                affected = len(over_entitled)
            elif (
                cat_key == "databases"
                and role in {"PlatformEngineer", "ReleaseAutomation"}
                and len(over_entitled) > 0
            ):
                assigned = "write"
                affected = len(over_entitled)

            over_priv = ACCESS_RANK[assigned] > ACCESS_RANK[required]
            tooltip = (
                f"{role} on {cat_label}: Assigned '{assigned.upper()}' vs "
                f"Business Requirement '{required.upper()}'. "
                + (
                    f"Over-privileged on {affected} synthetic identities — remove wildcard grants."
                    if over_priv
                    else "Aligned with least-privilege role specification."
                )
            )
            cells.append(
                MatrixCell(
                    category_key=cat_key,
                    category_label=cat_label,
                    assigned_level=assigned,
                    required_level=required,
                    over_privileged=over_priv,
                    affected_identities=affected,
                    tooltip=tooltip,
                )
            )

        rows.append(
            MatrixRoleRow(
                role=role,
                department=ROLE_TO_DEPARTMENT.get(role, "Cloud Engineering"),
                identity_count=len(members),
                over_entitled_identities=len(over_entitled),
                cells=cells,
            )
        )

    return RolePermissionMatrixResponse(
        scenario_slug=sc.slug,
        categories=[{"key": k, "label": lbl} for k, lbl in RESOURCE_CATEGORIES],
        rows=rows,
    )


@router.post(
    "/zero-trust/evaluate",
    response_model=ZeroTrustResponse,
    summary="Educational Zero-Trust access decision simulator on synthetic data",
)
def evaluate_zero_trust_request(
    payload: ZeroTrustRequest,
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> ZeroTrustResponse:
    sc = resolve_scenario(db, payload.scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Synthetic scenario not found.")

    ident = db.scalar(
        select(IAMIdentity).where(
            IAMIdentity.scenario_id == sc.id,
            IAMIdentity.identity_uid == payload.identity_uid,
        )
    )
    if ident is None:
        raise HTTPException(
            status_code=404,
            detail=f"Fictional identity '{payload.identity_uid}' not found.",
        )

    res = db.scalar(
        select(CloudResource).where(
            CloudResource.scenario_id == sc.id,
            CloudResource.resource_uid == payload.resource_uid,
        )
    )
    if res is None:
        raise HTTPException(
            status_code=404,
            detail=f"Synthetic resource '{payload.resource_uid}' not found.",
        )

    role = ident.roles_json[0] if ident.roles_json else "CloudReadOnly"
    checks: list[ZeroTrustPolicyCheck] = []
    risk_points = 10.0

    # Rule 1: Account lifecycle status
    if ident.status != "active":
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-01",
                rule_name="Account Lifecycle Verification",
                outcome="block",
                explanation=(
                    f"Account '{ident.name}' is currently '{ident.status}'. "
                    "Dormant or disabled accounts are denied access by default."
                ),
            )
        )
        risk_points += 45.0
    else:
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-01",
                rule_name="Account Lifecycle Verification",
                outcome="pass",
                explanation=f"Account '{ident.name}' is active in the synthetic directory.",
            )
        )

    # Rule 2: Least-privilege role authorization
    is_sensitive_target = res.data_sensitivity in {"confidential", "restricted"}
    if payload.requested_access == "admin" and role in {"CloudReadOnly", "SecurityAuditor"}:
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-02",
                rule_name="Least-Privilege Role Authorization",
                outcome="block",
                explanation=(
                    f"Role '{role}' is restricted to read-only operations and cannot "
                    "perform administrative actions."
                ),
            )
        )
        risk_points += 35.0
    elif payload.requested_access in {"write", "admin"} and role == "CloudReadOnly":
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-02",
                rule_name="Least-Privilege Role Authorization",
                outcome="block",
                explanation="Role 'CloudReadOnly' does not permit write or admin modifications.",
            )
        )
        risk_points += 30.0
    elif len(ident.unnecessary_permissions_json) > 0 and payload.requested_access == "admin":
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-02",
                rule_name="Least-Privilege Role Authorization",
                outcome="step_up",
                explanation=(
                    "Identity holds unreviewed excessive permissions; just-in-time "
                    "elevation approval is required before admin access."
                ),
            )
        )
        risk_points += 18.0
    else:
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-02",
                rule_name="Least-Privilege Role Authorization",
                outcome="pass",
                explanation=f"Requested '{payload.requested_access}' aligns with role '{role}'.",
            )
        )

    # Rule 3: Device compliance posture
    if payload.device_compliance == "non_compliant":
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-03",
                rule_name="Endpoint Device Compliance",
                outcome="block",
                explanation=(
                    "Endpoint failed security posture checks (non-compliant device). "
                    "Zero-Trust policy blocks access until remediation."
                ),
            )
        )
        risk_points += 35.0
    elif payload.device_compliance == "unmanaged":
        if is_sensitive_target or payload.requested_access in {"write", "admin"}:
            checks.append(
                ZeroTrustPolicyCheck(
                    rule_id="ZT-03",
                    rule_name="Endpoint Device Compliance",
                    outcome="block",
                    explanation=(
                        "Unmanaged personal devices are blocked from writing or accessing "
                        f"{res.data_sensitivity} cloud data."
                    ),
                )
            )
            risk_points += 30.0
        else:
            checks.append(
                ZeroTrustPolicyCheck(
                    rule_id="ZT-03",
                    rule_name="Endpoint Device Compliance",
                    outcome="step_up",
                    explanation="Unmanaged device requires step-up verification for read access.",
                )
            )
            risk_points += 15.0
    else:
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-03",
                rule_name="Endpoint Device Compliance",
                outcome="pass",
                explanation="Device is managed, encrypted, and attested compliant.",
            )
        )

    # Rule 4: Multi-Factor Authentication verification
    if not payload.mfa_verified:
        if payload.requested_access == "admin" or (
            res.environment == "prod" and is_sensitive_target
        ):
            checks.append(
                ZeroTrustPolicyCheck(
                    rule_id="ZT-04",
                    rule_name="Multi-Factor Authentication Verification",
                    outcome="block",
                    explanation=(
                        "Session lacks MFA verification for a high-impact production or "
                        "administrative request."
                    ),
                )
            )
            risk_points += 30.0
        else:
            checks.append(
                ZeroTrustPolicyCheck(
                    rule_id="ZT-04",
                    rule_name="Multi-Factor Authentication Verification",
                    outcome="step_up",
                    explanation="MFA challenge required before granting session token.",
                )
            )
            risk_points += 18.0
    else:
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-04",
                rule_name="Multi-Factor Authentication Verification",
                outcome="pass",
                explanation="Strong MFA verification confirmed for this session.",
            )
        )

    # Rule 5: Network location trust
    if payload.location_trust == "untrusted_external":
        if res.data_sensitivity == "restricted" or payload.requested_access == "admin":
            checks.append(
                ZeroTrustPolicyCheck(
                    rule_id="ZT-05",
                    rule_name="Location & Network Trust Classification",
                    outcome="block",
                    explanation=(
                        "Untrusted external network blocked for restricted data or "
                        "administrative access."
                    ),
                )
            )
            risk_points += 28.0
        else:
            checks.append(
                ZeroTrustPolicyCheck(
                    rule_id="ZT-05",
                    rule_name="Location & Network Trust Classification",
                    outcome="step_up",
                    explanation=(
                        "Untrusted external network triggers adaptive step-up challenge."
                    ),
                )
            )
            risk_points += 16.0
    else:
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-05",
                rule_name="Location & Network Trust Classification",
                outcome="pass",
                explanation=f"Network origin '{payload.location_trust.replace('_', ' ')}' trusted.",
            )
        )

    # Rule 6: Contextual time-of-access window
    if payload.access_time == "after_hours" and (
        res.environment == "prod" and payload.requested_access in {"write", "admin"}
    ):
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-06",
                rule_name="Contextual Access Time Window",
                outcome="step_up",
                explanation=(
                    "After-hours production write/admin request requires change-ticket "
                    "or supervisor verification."
                ),
            )
        )
        risk_points += 14.0
    else:
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-06",
                rule_name="Contextual Access Time Window",
                outcome="pass",
                explanation=(
                    f"Access window '{payload.access_time.replace('_', ' ')}' permitted."
                ),
            )
        )

    # Rule 7: Target resource security posture check
    if res.risk_score >= 75.0 and payload.requested_access in {"write", "admin"}:
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-07",
                rule_name="Target Resource Security Posture",
                outcome="step_up",
                explanation=(
                    f"Target asset '{res.name}' currently has CRITICAL risk "
                    f"({res.risk_score:.1f}/100); elevated audit logging and approval required."
                ),
            )
        )
        risk_points += 12.0
    else:
        checks.append(
            ZeroTrustPolicyCheck(
                rule_id="ZT-07",
                rule_name="Target Resource Security Posture",
                outcome="pass",
                explanation=(
                    f"Target resource risk ({res.risk_score:.1f}/100) within acceptable guardrails."
                ),
            )
        )

    blocks = [c for c in checks if c.outcome == "block"]
    step_ups = [c for c in checks if c.outcome == "step_up"]
    risk_score = round(min(100.0, risk_points), 1)

    if blocks:
        decision: Literal["allow", "require_additional_verification", "deny"] = "deny"
        label = "Deny"
        summary = (
            f"Access denied by {len(blocks)} blocking Zero-Trust policy rule(s): "
            + ", ".join(c.rule_name for c in blocks)
            + "."
        )
    elif step_ups:
        decision = "require_additional_verification"
        label = "Require Additional Verification"
        summary = (
            f"Conditional step-up verification triggered by {len(step_ups)} contextual rule(s): "
            + ", ".join(c.rule_name for c in step_ups)
            + "."
        )
    else:
        decision = "allow"
        label = "Allow"
        summary = (
            "All 7 Zero-Trust policy checks passed. Least-privilege, compliant device, "
            "MFA, and contextual trust verified."
        )

    return ZeroTrustResponse(
        decision=decision,
        decision_label=label,
        contextual_risk_score=risk_score,
        identity_name=ident.name,
        identity_role=role,
        resource_name=res.name,
        resource_sensitivity=res.data_sensitivity,
        resource_environment=res.environment,
        policy_checks=checks,
        summary=summary,
        educational_disclaimer=(
            "Educational Zero-Trust Policy Decision Point (PDP) simulation operating "
            "exclusively on synthetic identities and resources. Not connected to live IAM."
        ),
    )


@router.post(
    "/simulate-improvements",
    response_model=IAMImprovementResponse,
    summary="Reversible non-mutating IAM governance improvement simulator",
)
def simulate_iam_improvements(
    payload: IAMImprovementRequest,
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> IAMImprovementResponse:
    sc = resolve_scenario(db, payload.scenario)
    if sc is None:
        raise HTTPException(status_code=404, detail="Synthetic scenario not found.")

    identities = list(
        db.scalars(select(IAMIdentity).where(IAMIdentity.scenario_id == sc.id)).all()
    )
    now = datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC)

    def _compute_metrics(items: list[dict]) -> IAMSimulationMetrics:
        total = max(1, len(items))
        humans = [i for i in items if i["identity_type"] == "user"]
        mfa_pct = (
            round((sum(1 for i in humans if i["mfa_enabled"] is True) / len(humans)) * 100.0, 1)
            if humans
            else 100.0
        )
        pending_rev = sum(1 for i in items if i["review_overdue"])
        lp_ok = sum(1 for i in items if not i["has_excess"])
        lp_pct = round((lp_ok / total) * 100.0, 1)
        dormant = sum(1 for i in items if i["dormant_unremediated"])
        over_priv = sum(1 for i in items if i["has_excess"])
        rev_pct = round(((total - pending_rev) / total) * 100.0, 1)
        dormant_pct = round(((total - dormant) / total) * 100.0, 1)
        gov_score = round(
            0.35 * mfa_pct + 0.30 * lp_pct + 0.20 * rev_pct + 0.15 * dormant_pct,
            1,
        )
        return IAMSimulationMetrics(
            mfa_adoption_pct=mfa_pct,
            pending_access_reviews=pending_rev,
            least_privilege_compliance_pct=lp_pct,
            dormant_active_risk_count=dormant,
            over_privileged_accounts=over_priv,
            iam_governance_score=gov_score,
        )

    baseline = [
        {
            "uid": i.identity_uid,
            "identity_type": i.identity_type,
            "mfa_enabled": i.mfa_enabled,
            "review_overdue": _is_review_overdue(i.last_access_review_at, now),
            "has_excess": len(i.unnecessary_permissions_json) > 0,
            "dormant_unremediated": i.status == "inactive",
        }
        for i in identities
    ]
    current_metrics = _compute_metrics(baseline)

    # Apply idempotent, purely in-memory simulated governance controls
    simulated_items = [dict(item) for item in baseline]
    affected_uids: set[str] = set()
    effort_hours = 0.0
    actions_applied: list[str] = []

    if payload.enable_mfa:
        actions_applied.append("Enable MFA across fictional human accounts")
        for item in simulated_items:
            if item["identity_type"] == "user" and item["mfa_enabled"] is not True:
                item["mfa_enabled"] = True
                affected_uids.add(item["uid"])
                effort_hours += 0.5

    if payload.complete_access_reviews:
        actions_applied.append("Complete overdue quarterly access reviews")
        for item in simulated_items:
            if item["review_overdue"]:
                item["review_overdue"] = False
                affected_uids.add(item["uid"])
                effort_hours += 0.4

    if payload.remove_unnecessary_permissions:
        actions_applied.append("Remove unnecessary wildcard mock permissions")
        for item in simulated_items:
            if item["has_excess"]:
                item["has_excess"] = False
                affected_uids.add(item["uid"])
                effort_hours += 0.8

    if payload.deactivate_dormant_accounts:
        actions_applied.append("Deactivate fictional dormant accounts (>90d inactive)")
        for item in simulated_items:
            if item["dormant_unremediated"]:
                item["dormant_unremediated"] = False
                affected_uids.add(item["uid"])
                effort_hours += 0.3

    simulated_metrics = _compute_metrics(simulated_items)

    return IAMImprovementResponse(
        scenario_slug=sc.slug,
        current=current_metrics,
        simulated=simulated_metrics,
        governance_score_delta=round(
            simulated_metrics.iam_governance_score - current_metrics.iam_governance_score,
            1,
        ),
        affected_identities=len(affected_uids),
        estimated_effort_hours=round(effort_hours, 1),
        actions_applied=actions_applied,
        reversible_notice=(
            "Reversible in-memory simulation — baseline synthetic identities in the database "
            "remain completely untouched."
        ),
    )
