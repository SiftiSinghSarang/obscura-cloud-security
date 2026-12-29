from __future__ import annotations

import time

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.v1.inventory import ResourceDetailResponse, get_resource_detail
from app.core.security import AuthPrincipal, get_current_principal
from app.db.models import (
    CloudResource,
    Finding,
    ResourceRelationship,
    ResourceResilienceProfile,
)
from app.db.session import get_db
from app.engines.pipeline import resolve_scenario
from app.engines.risk_engine import classify_risk_tier

router = APIRouter(prefix="/infrastructure", tags=["Infrastructure Map"])

PROVIDER_LABELS = {
    "aws": "Amazon Web Services",
    "azure": "Microsoft Azure",
    "gcp": "Google Cloud Platform",
}

RESOURCE_TYPE_LABELS = {
    "virtual_machine": "Virtual Machines",
    "virtual_network": "Virtual Networks",
    "storage_bucket": "Storage Buckets",
    "managed_database": "Managed Databases",
    "application": "Applications",
    "identity_account": "User Identities",
    "service_identity": "Service Identities",
    "encryption_key": "Encryption Keys",
    "logging_service": "Logging Services",
    "backup_resource": "Backup Resources",
}


class ProviderHubNode(BaseModel):
    id: str
    provider: str
    label: str
    resource_count: int
    open_findings: int
    avg_posture_score: float
    critical_count: int


class GroupClusterNode(BaseModel):
    id: str
    group_key: str
    provider: str
    resource_type: str
    label: str
    resource_count: int
    open_findings: int
    avg_risk_score: float
    avg_posture_score: float
    highest_risk_tier: str
    expanded: bool
    sample_uids: list[str]
    spof_count: int = 0
    redundant_count: int = 0


class GraphResourceNode(BaseModel):
    id: str
    group_key: str
    resource_uid: str
    name: str
    provider: str
    resource_type: str
    region: str
    environment: str
    business_criticality: str
    data_sensitivity: str
    encryption_at_rest: bool | None
    logging_enabled: bool | None
    backup_enabled: bool | None
    risk_score: float
    posture_score: float
    risk_tier: str
    open_findings_count: int
    availability_model: str | None = None
    primary_zone: str | None = None
    secondary_zone: str | None = None
    replica_count: int = 1
    is_single_point_of_failure: bool = False
    spof_reason: str | None = None
    backup_location: str | None = None
    measured_availability_pct: float | None = None


class GraphEdgeItem(BaseModel):
    id: str
    source: str
    target: str
    relationship_type: str
    edge_count: int = 1
    animated: bool = False


class GraphStats(BaseModel):
    total_scenario_resources: int
    matching_resources: int
    visible_nodes: int
    visible_edges: int
    total_relationships: int
    compute_ms: float


class InfrastructureGraphResponse(BaseModel):
    scenario_slug: str
    scenario_name: str
    scenario_seed: int
    provider_nodes: list[ProviderHubNode]
    group_nodes: list[GroupClusterNode]
    resource_nodes: list[GraphResourceNode]
    edges: list[GraphEdgeItem]
    stats: GraphStats


class RelatedResourceItem(BaseModel):
    resource_uid: str
    name: str
    provider: str
    resource_type: str
    environment: str
    relationship_type: str
    direction: str
    risk_score: float
    risk_tier: str


class InfrastructureResourceExplorerResponse(BaseModel):
    detail: ResourceDetailResponse
    related_resources: list[RelatedResourceItem]


@router.get(
    "/graph",
    response_model=InfrastructureGraphResponse,
    summary="Grouped multi-cloud infrastructure graph for React Flow",
)
def get_infrastructure_graph(
    scenario: str | None = Query(default=None),
    provider: str = Query(default="all", pattern="^(all|aws|azure|gcp)$"),
    environment: str = Query(default="all", pattern="^(all|prod|test|dev)$"),
    resource_type: str = Query(default="all"),
    risk_tier: str = Query(default="all", pattern="^(all|critical|high|medium|low)$"),
    criticality: str = Query(default="all", pattern="^(all|critical|high|medium|low)$"),
    control_coverage: str = Query(
        default="all",
        pattern="^(all|encrypted_only|unencrypted|missing_logging|missing_backup)$",
    ),
    search: str | None = Query(default=None, max_length=120),
    expanded_groups: str | None = Query(default=None, max_length=600),
    max_per_group: int = Query(default=10, ge=3, le=30),
    include_resilience: bool = Query(default=False),
    _principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> InfrastructureGraphResponse:
    t0 = time.perf_counter()
    sc = resolve_scenario(db, scenario)
    if sc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic scenario not found.",
        )

    all_resources = list(
        db.scalars(select(CloudResource).where(CloudResource.scenario_id == sc.id)).all()
    )
    total_scenario_resources = len(all_resources)

    needle = search.strip().lower() if search and search.strip() else None
    matched: list[CloudResource] = []
    for r in all_resources:
        if provider != "all" and r.provider != provider:
            continue
        if environment != "all" and r.environment != environment:
            continue
        if resource_type != "all" and r.resource_type != resource_type:
            continue
        if criticality != "all" and r.business_criticality != criticality:
            continue
        if risk_tier != "all" and classify_risk_tier(r.risk_score) != risk_tier:
            continue
        if control_coverage == "encrypted_only" and r.encryption_at_rest is not True:
            continue
        if control_coverage == "unencrypted" and r.encryption_at_rest is not False:
            continue
        if control_coverage == "missing_logging" and r.logging_enabled is not False:
            continue
        if control_coverage == "missing_backup" and r.backup_enabled is not False:
            continue
        if needle:
            haystack = f"{r.name} {r.resource_uid} {r.region} {r.resource_type} {r.owner or ''}"
            if needle not in haystack.lower():
                continue
        matched.append(r)

    matched_by_id = {r.id: r for r in matched}
    matched_ids = set(matched_by_id.keys())

    # Open finding counts per matched resource
    open_map: dict[int, int] = {}
    resilience_map: dict[int, ResourceResilienceProfile] = {}
    if matched_ids:
        open_rows = db.execute(
            select(Finding.resource_id, func.count(Finding.id))
            .where(
                Finding.scenario_id == sc.id,
                Finding.resource_id.in_(matched_ids),
                Finding.status.notin_(["resolved", "accepted_risk"]),
            )
            .group_by(Finding.resource_id)
        ).all()
        open_map = {int(rid): int(cnt) for rid, cnt in open_rows}
        prof_rows = list(
            db.scalars(
                select(ResourceResilienceProfile).where(
                    ResourceResilienceProfile.scenario_id == sc.id,
                    ResourceResilienceProfile.resource_id.in_(matched_ids),
                )
            ).all()
        )
        resilience_map = {p.resource_id: p for p in prof_rows}

    # Build provider hubs & resource-type cluster groups
    expanded_set = {g.strip() for g in (expanded_groups or "").split(",") if g.strip()}
    # Auto-expand groups if user searched or narrowed to <= 18 matching resources
    auto_expand_all = bool(needle) or (0 < len(matched) <= 18)

    by_provider: dict[str, list[CloudResource]] = {}
    by_group: dict[str, list[CloudResource]] = {}
    for r in matched:
        by_provider.setdefault(r.provider, []).append(r)
        g_key = f"{r.provider}:{r.resource_type}"
        by_group.setdefault(g_key, []).append(r)

    provider_nodes: list[ProviderHubNode] = []
    for prov in ("aws", "azure", "gcp"):
        plist = by_provider.get(prov, [])
        if not plist:
            continue
        avg_risk = sum(r.risk_score for r in plist) / len(plist)
        provider_nodes.append(
            ProviderHubNode(
                id=f"provider:{prov}",
                provider=prov,
                label=PROVIDER_LABELS[prov],
                resource_count=len(plist),
                open_findings=sum(open_map.get(r.id, 0) for r in plist),
                avg_posture_score=round(max(0.0, 100.0 - avg_risk), 1),
                critical_count=sum(1 for r in plist if r.risk_score >= 75.0),
            )
        )

    group_nodes: list[GroupClusterNode] = []
    resource_nodes: list[GraphResourceNode] = []
    visible_res_ids: set[int] = set()

    for g_key in sorted(by_group.keys()):
        glist = sorted(by_group[g_key], key=lambda item: (-item.risk_score, item.resource_uid))
        prov, rtype = g_key.split(":", 1)
        avg_risk = sum(r.risk_score for r in glist) / len(glist)
        max_risk = max(r.risk_score for r in glist)
        is_expanded = auto_expand_all or (g_key in expanded_set)

        group_nodes.append(
            GroupClusterNode(
                id=f"group:{g_key}",
                group_key=g_key,
                provider=prov,
                resource_type=rtype,
                label=RESOURCE_TYPE_LABELS.get(rtype, rtype.replace("_", " ").title()),
                resource_count=len(glist),
                open_findings=sum(open_map.get(r.id, 0) for r in glist),
                avg_risk_score=round(avg_risk, 1),
                avg_posture_score=round(max(0.0, 100.0 - avg_risk), 1),
                highest_risk_tier=classify_risk_tier(max_risk),
                expanded=is_expanded,
                sample_uids=[r.resource_uid for r in glist[:4]],
                spof_count=sum(
                    1
                    for r in glist
                    if resilience_map.get(r.id) is not None
                    and resilience_map[r.id].is_single_point_of_failure
                ),
                redundant_count=sum(
                    1
                    for r in glist
                    if resilience_map.get(r.id) is not None
                    and resilience_map[r.id].replica_count >= 2
                ),
            )
        )

        if is_expanded:
            for r in glist[:max_per_group]:
                visible_res_ids.add(r.id)
                prof = resilience_map.get(r.id)
                resource_nodes.append(
                    GraphResourceNode(
                        id=f"res:{r.resource_uid}",
                        group_key=g_key,
                        resource_uid=r.resource_uid,
                        name=r.name,
                        provider=r.provider,
                        resource_type=r.resource_type,
                        region=r.region,
                        environment=r.environment,
                        business_criticality=r.business_criticality,
                        data_sensitivity=r.data_sensitivity,
                        encryption_at_rest=r.encryption_at_rest,
                        logging_enabled=r.logging_enabled,
                        backup_enabled=r.backup_enabled,
                        risk_score=round(r.risk_score, 1),
                        posture_score=round(max(0.0, 100.0 - r.risk_score), 1),
                        risk_tier=classify_risk_tier(r.risk_score),
                        open_findings_count=open_map.get(r.id, 0),
                        availability_model=prof.availability_model if prof else None,
                        primary_zone=prof.primary_zone if prof else None,
                        secondary_zone=prof.secondary_zone if prof else None,
                        replica_count=prof.replica_count if prof else 1,
                        is_single_point_of_failure=prof.is_single_point_of_failure
                        if prof
                        else False,
                        spof_reason=prof.spof_reason if prof else None,
                        backup_location=prof.backup_location if prof else None,
                        measured_availability_pct=prof.measured_availability_pct if prof else None,
                    )
                )

    # Build hierarchy + real synthetic relationship edges from DB
    edges: list[GraphEdgeItem] = []

    # 1. Provider -> Group cluster containment edges
    for g in group_nodes:
        edges.append(
            GraphEdgeItem(
                id=f"edge:prov:{g.provider}:{g.group_key}",
                source=f"provider:{g.provider}",
                target=g.id,
                relationship_type="contains",
                edge_count=g.resource_count,
                animated=False,
            )
        )

    # 2. Expanded Group -> Visible Resource containment edges
    for rn in resource_nodes:
        edges.append(
            GraphEdgeItem(
                id=f"edge:grp:{rn.group_key}:{rn.resource_uid}",
                source=f"group:{rn.group_key}",
                target=rn.id,
                relationship_type="member_of",
                edge_count=1,
                animated=False,
            )
        )

    # 3. Real synthetic ResourceRelationship edges (collapsed to group-level or resource-level)
    all_rels = list(
        db.scalars(
            select(ResourceRelationship).where(ResourceRelationship.scenario_id == sc.id)
        ).all()
    )

    rel_bucket: dict[tuple[str, str, str], int] = {}
    for rel in all_rels:
        src_r = matched_by_id.get(rel.source_resource_id)
        dst_r = matched_by_id.get(rel.target_resource_id)
        if src_r is None or dst_r is None:
            continue

        src_node = (
            f"res:{src_r.resource_uid}"
            if src_r.id in visible_res_ids
            else f"group:{src_r.provider}:{src_r.resource_type}"
        )
        dst_node = (
            f"res:{dst_r.resource_uid}"
            if dst_r.id in visible_res_ids
            else f"group:{dst_r.provider}:{dst_r.resource_type}"
        )
        if src_node == dst_node:
            continue
        key = (src_node, dst_node, rel.relationship_type)
        rel_bucket[key] = rel_bucket.get(key, 0) + 1

    for (src_node, dst_node, rel_type), count in sorted(rel_bucket.items()):
        edges.append(
            GraphEdgeItem(
                id=f"rel:{src_node}->{dst_node}:{rel_type}",
                source=src_node,
                target=dst_node,
                relationship_type=rel_type,
                edge_count=count,
                animated=rel_type in {"reads_from", "accesses", "encrypts"},
            )
        )

    # 4. Optional Resilience Overlay edges (backup vault links & multi-zone redundancy paths)
    if include_resilience:
        backup_group_by_prov = {
            g.provider: g.id for g in group_nodes if g.resource_type == "backup_resource"
        }
        for rn in resource_nodes:
            if (
                rn.backup_location
                and rn.provider in backup_group_by_prov
                and rn.resource_type != "backup_resource"
            ):
                edges.append(
                    GraphEdgeItem(
                        id=f"resilience:backup:{rn.resource_uid}",
                        source=rn.id,
                        target=backup_group_by_prov[rn.provider],
                        relationship_type="replicates_backup",
                        edge_count=1,
                        animated=True,
                    )
                )
        for g in group_nodes:
            if (
                g.redundant_count > 0
                and g.provider in backup_group_by_prov
                and g.id != backup_group_by_prov[g.provider]
            ):
                edges.append(
                    GraphEdgeItem(
                        id=f"resilience:ha:{g.group_key}",
                        source=g.id,
                        target=backup_group_by_prov[g.provider],
                        relationship_type="recovery_dependency",
                        edge_count=g.redundant_count,
                        animated=False,
                    )
                )

    compute_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    visible_node_count = len(provider_nodes) + len(group_nodes) + len(resource_nodes)

    return InfrastructureGraphResponse(
        scenario_slug=sc.slug,
        scenario_name=sc.name,
        scenario_seed=sc.seed,
        provider_nodes=provider_nodes,
        group_nodes=group_nodes,
        resource_nodes=resource_nodes,
        edges=edges,
        stats=GraphStats(
            total_scenario_resources=total_scenario_resources,
            matching_resources=len(matched),
            visible_nodes=visible_node_count,
            visible_edges=len(edges),
            total_relationships=len(all_rels),
            compute_ms=compute_ms,
        ),
    )


@router.get(
    "/resource/{resource_uid}",
    response_model=InfrastructureResourceExplorerResponse,
    summary="Resource explorer details with related synthetic topology neighbors",
)
def get_infrastructure_resource_explorer(
    resource_uid: str,
    scenario: str | None = Query(default=None),
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> InfrastructureResourceExplorerResponse:
    detail = get_resource_detail(
        resource_uid=resource_uid,
        scenario=scenario,
        _principal=principal,
        db=db,
    )
    sc = resolve_scenario(db, scenario)
    assert sc is not None

    target_id = detail.resource.id
    rel_rows = list(
        db.scalars(
            select(ResourceRelationship).where(
                ResourceRelationship.scenario_id == sc.id,
                (ResourceRelationship.source_resource_id == target_id)
                | (ResourceRelationship.target_resource_id == target_id),
            )
        ).all()
    )

    neighbor_ids = {
        r.target_resource_id if r.source_resource_id == target_id else r.source_resource_id
        for r in rel_rows
    }
    neighbors_by_id: dict[int, CloudResource] = {}
    if neighbor_ids:
        neighbors_by_id = {
            r.id: r
            for r in db.scalars(
                select(CloudResource).where(CloudResource.id.in_(neighbor_ids))
            ).all()
        }

    related: list[RelatedResourceItem] = []
    seen_rel: set[tuple[str, str, str]] = set()
    for rel in rel_rows:
        is_outgoing = rel.source_resource_id == target_id
        other_id = rel.target_resource_id if is_outgoing else rel.source_resource_id
        other = neighbors_by_id.get(other_id)
        if other is None:
            continue
        direction = "outgoing" if is_outgoing else "incoming"
        dedup_key = (other.resource_uid, rel.relationship_type, direction)
        if dedup_key in seen_rel:
            continue
        seen_rel.add(dedup_key)
        related.append(
            RelatedResourceItem(
                resource_uid=other.resource_uid,
                name=other.name,
                provider=other.provider,
                resource_type=other.resource_type,
                environment=other.environment,
                relationship_type=rel.relationship_type,
                direction=direction,
                risk_score=round(other.risk_score, 1),
                risk_tier=classify_risk_tier(other.risk_score),
            )
        )

    related.sort(key=lambda item: (-item.risk_score, item.resource_uid))
    return InfrastructureResourceExplorerResponse(
        detail=detail,
        related_resources=related,
    )
