import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { toPng } from "html-to-image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Download,
  Expand,
  HeartPulse,
  Layers,
  Minimize2,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { ProviderIcon, type CloudProvider } from "@/components/brand/ProviderIcon";
import { MAP_NODE_TYPES } from "@/components/map/CustomNodes";
import { ExplainableRiskBreakdown } from "@/components/risk/ExplainableRiskBreakdown";
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorAlert,
  Skeleton,
} from "@/components/ui/primitives";
import { useApp } from "@/context/AppContext";
import { api, type InfrastructureGraphResponse } from "@/lib/api";
import { cn } from "@/lib/utils";

const RESOURCE_TYPES = [
  { value: "all", label: "All Types" },
  { value: "virtual_machine", label: "Virtual Machines" },
  { value: "virtual_network", label: "Virtual Networks" },
  { value: "storage_bucket", label: "Storage Buckets" },
  { value: "managed_database", label: "Managed Databases" },
  { value: "application", label: "Applications" },
  { value: "identity_account", label: "User Identities" },
  { value: "service_identity", label: "Service Identities" },
  { value: "encryption_key", label: "Encryption Keys" },
  { value: "logging_service", label: "Logging Services" },
  { value: "backup_resource", label: "Backup Resources" },
];

const EDGE_COLORS: Record<string, string> = {
  contains: "#D5B4C2",
  member_of: "#C99AE5",
  reads_from: "#7B2465",
  connects_to: "#501B3D",
  encrypts: "#216944",
  backs_up: "#8B5E0B",
  logs_to: "#93788A",
  accesses: "#FFAB65",
  replicates_backup: "#216944",
  recovery_dependency: "#7B2465",
};

function computeEditorialLayout(
  data: InfrastructureGraphResponse,
  focusedNodeId: string | null,
  connectedNodeIds: Set<string>,
  selectedResourceUid: string | null,
  showResilience: boolean,
  onToggleExpand: (groupKey: string) => void,
): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [];
  const providerOrder = data.provider_nodes.map((p) => p.provider);
  const colSpacing = 540;

  // 1. Place Provider Hub Nodes along the top row
  data.provider_nodes.forEach((hub, provIdx) => {
    const xBase = provIdx * colSpacing;
    const dimmed = Boolean(focusedNodeId && !connectedNodeIds.has(hub.id));
    nodes.push({
      id: hub.id,
      type: "providerHub",
      position: { x: xBase + 130, y: 20 },
      data: { ...hub, dimmed },
    });

    // 2. Place Resource Group Clusters in a crisp 2-column grid beneath each Provider
    const provGroups = data.group_nodes.filter((g) => g.provider === hub.provider);
    let currentY = 165;
    const groupRowHeight = showResilience ? 116 : 94;
    let expandedRowY = showResilience ? 710 : 580;

    provGroups.forEach((grp, gIdx) => {
      const col = gIdx % 2;
      const row = Math.floor(gIdx / 2);
      const gx = xBase + col * 245;
      const gy = currentY + row * groupRowHeight;
      const gDimmed = Boolean(focusedNodeId && !connectedNodeIds.has(grp.id));

      nodes.push({
        id: grp.id,
        type: "groupCluster",
        position: { x: gx, y: gy },
        data: { ...grp, dimmed: gDimmed, showResilience, onToggleExpand },
      });

      // 3. Place Expanded Individual Synthetic Resource Nodes cleanly below the clusters
      if (grp.expanded) {
        const children = data.resource_nodes.filter((r) => r.group_key === grp.group_key);
        const rowH = showResilience ? 142 : 102;
        children.forEach((res, rIdx) => {
          const rCol = rIdx % 2;
          const rRow = Math.floor(rIdx / 2);
          const rx = xBase + rCol * 225;
          const ry = expandedRowY + rRow * rowH;
          const rDimmed = Boolean(focusedNodeId && !connectedNodeIds.has(res.id));
          nodes.push({
            id: res.id,
            type: "resourceLeaf",
            position: { x: rx, y: ry },
            data: {
              ...res,
              showResilience,
              selected: selectedResourceUid === res.resource_uid,
              dimmed: rDimmed,
            },
          });
        });
        expandedRowY += Math.ceil(children.length / 2) * rowH + 36;
      }
    });
    // Guarantee non-zero spacing when provider has >0 groups
    if (provGroups.length > 0 && currentY === 165) {
      currentY = 165;
    }
  });

  // 4. Build styled React Flow edges with relationship highlighting
  const edges: Edge[] = data.edges.map((e) => {
    const isConnected =
      !focusedNodeId || e.source === focusedNodeId || e.target === focusedNodeId;
    const stroke = EDGE_COLORS[e.relationship_type] ?? "#7B2465";
    const isStructural = e.relationship_type === "contains" || e.relationship_type === "member_of";

    return {
      id: e.id,
      source: e.source,
      target: e.target,
      animated: e.animated && isConnected,
      label:
        !isStructural && (isConnected || e.edge_count > 1)
          ? `${e.relationship_type.replace("_", " ")}${e.edge_count > 1 ? ` (${e.edge_count})` : ""}`
          : undefined,
      labelStyle: {
        fill: "#501B3D",
        fontSize: 9.5,
        fontFamily: "IBM Plex Mono, monospace",
        fontWeight: 500,
      },
      labelBgStyle: {
        fill: "#FCF5EF",
        fillOpacity: 0.9,
      },
      style: {
        stroke,
        strokeWidth: isConnected && !isStructural ? 1.8 : 1.1,
        opacity: isConnected ? (isStructural ? 0.6 : 0.85) : 0.12,
        strokeDasharray: isStructural ? "4 4" : undefined,
      },
      markerEnd: isStructural
        ? undefined
        : {
            type: MarkerType.ArrowClosed,
            color: stroke,
            width: 14,
            height: 14,
          },
    };
  });

  // Preserve stable ordering by providerOrder
  void providerOrder;
  return { nodes, edges };
}

export function InfrastructureMapPage() {
  const { selectedScenarioSlug } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLDivElement>(null);

  const [provider, setProvider] = useState("all");
  const [environment, setEnvironment] = useState("all");
  const [resourceType, setResourceType] = useState("all");
  const [riskTier, setRiskTier] = useState("all");
  const [criticality, setCriticality] = useState("all");
  const [controlCoverage, setControlCoverage] = useState("all");
  const [search, setSearch] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<string[]>([
    "aws:managed_database",
    "azure:storage_bucket",
    "gcp:application",
  ]);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [selectedResourceUid, setSelectedResourceUid] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [showResilience, setShowResilience] = useState(false);

  // Reset selected node when switching organization scenarios
  useEffect(() => {
    setSelectedResourceUid(null);
    setFocusedNodeId(null);
  }, [selectedScenarioSlug]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (selectedResourceUid) {
          setSelectedResourceUid(null);
        } else if (isFullscreen) {
          setIsFullscreen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedResourceUid, isFullscreen]);

  const graphQuery = useQuery({
    queryKey: [
      "infra-graph",
      selectedScenarioSlug,
      provider,
      environment,
      resourceType,
      riskTier,
      criticality,
      controlCoverage,
      search.trim(),
      expandedGroups.join(","),
      showResilience,
    ],
    queryFn: () =>
      api.infrastructureGraph({
        scenario: selectedScenarioSlug,
        provider,
        environment,
        resource_type: resourceType,
        risk_tier: riskTier,
        criticality,
        control_coverage: controlCoverage,
        search: search.trim() || undefined,
        expanded_groups: expandedGroups.join(",") || undefined,
        max_per_group: 8,
        include_resilience: showResilience,
      }),
  });

  const explorerQuery = useQuery({
    queryKey: ["infra-explorer", selectedScenarioSlug, selectedResourceUid],
    queryFn: () =>
      api.infrastructureResourceExplorer(selectedResourceUid!, selectedScenarioSlug),
    enabled: Boolean(selectedResourceUid),
  });

  const toggleGroup = useCallback((groupKey: string) => {
    setExpandedGroups((prev) =>
      prev.includes(groupKey) ? prev.filter((k) => k !== groupKey) : [...prev, groupKey],
    );
  }, []);

  const connectedNodeIds = useMemo(() => {
    const set = new Set<string>();
    if (!focusedNodeId || !graphQuery.data) return set;
    set.add(focusedNodeId);
    for (const e of graphQuery.data.edges) {
      if (e.source === focusedNodeId) set.add(e.target);
      if (e.target === focusedNodeId) set.add(e.source);
    }
    return set;
  }, [focusedNodeId, graphQuery.data]);

  const { nodes, edges } = useMemo(() => {
    if (!graphQuery.data) return { nodes: [], edges: [] };
    return computeEditorialLayout(
      graphQuery.data,
      focusedNodeId,
      connectedNodeIds,
      selectedResourceUid,
      showResilience,
      toggleGroup,
    );
  }, [graphQuery.data, focusedNodeId, connectedNodeIds, selectedResourceUid, showResilience, toggleGroup]);

  const handleNodeClick = (_: React.MouseEvent, node: Node) => {
    setFocusedNodeId((prev) => (prev === node.id ? null : node.id));
    if (node.type === "resourceLeaf") {
      const uid = String((node.data as { resource_uid?: string }).resource_uid ?? "");
      if (uid) setSelectedResourceUid(uid);
    } else if (node.type === "groupCluster") {
      const gk = String((node.data as { group_key?: string }).group_key ?? "");
      if (gk) toggleGroup(gk);
    }
  };

  const handleExportPng = async () => {
    if (!canvasRef.current) return;
    setIsExporting(true);
    try {
      const dataUrl = await toPng(canvasRef.current, {
        backgroundColor: "#FCF5EF",
        pixelRatio: 2,
      });
      const link = document.createElement("a");
      link.download = `obscura-infrastructure-map-${selectedScenarioSlug}.png`;
      link.href = dataUrl;
      link.click();
    } finally {
      setIsExporting(false);
    }
  };

  const resetFilters = () => {
    setProvider("all");
    setEnvironment("all");
    setResourceType("all");
    setRiskTier("all");
    setCriticality("all");
    setControlCoverage("all");
    setSearch("");
    setFocusedNodeId(null);
    setSelectedResourceUid(null);
    setExpandedGroups([
      "aws:managed_database",
      "azure:storage_bucket",
      "gcp:application",
    ]);
  };

  const stats = graphQuery.data?.stats;

  return (
    <div className="space-y-5">
      {/* Infrastructure Filter Bar */}
      <Card>
        <CardContent className="space-y-3.5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[230px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
              <input
                type="text"
                aria-label="Search infrastructure map resources"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search resource name, UID, region, or owner..."
                className="w-full rounded-lg border border-border-subtle bg-bg-primary py-2 pl-9 pr-3 text-xs text-text-primary placeholder:text-text-muted focus:border-brand-burgundy focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={showResilience ? "primary" : "secondary"}
                onClick={() => setShowResilience((prev) => !prev)}
              >
                <HeartPulse className="h-3.5 w-3.5" />
                {showResilience ? "Resilience Overlay: ON" : "Resilience & SPOF Overlay"}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (!graphQuery.data) return;
                  if (expandedGroups.length > 0) {
                    setExpandedGroups([]);
                  } else {
                    setExpandedGroups(
                      graphQuery.data.group_nodes.slice(0, 6).map((g) => g.group_key),
                    );
                  }
                }}
              >
                <Layers className="h-3.5 w-3.5" />
                {expandedGroups.length > 0 ? "Collapse All" : "Expand Top Groups"}
              </Button>
              <Button size="sm" variant="ghost" onClick={resetFilters}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Filters
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void handleExportPng()}
                disabled={isExporting}
              >
                <Download className="h-3.5 w-3.5" />
                {isExporting ? "Exporting..." : "Export PNG"}
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => setIsFullscreen((prev) => !prev)}
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    Exit Full Screen
                  </>
                ) : (
                  <>
                    <Expand className="h-3.5 w-3.5" />
                    Full Screen
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <select
              aria-label="Filter map by cloud provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary"
            >
              <option value="all">All Providers</option>
              <option value="aws">AWS</option>
              <option value="azure">Azure</option>
              <option value="gcp">GCP</option>
            </select>

            <select
              aria-label="Filter map by environment"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary"
            >
              <option value="all">All Environments</option>
              <option value="prod">Production</option>
              <option value="test">Testing</option>
              <option value="dev">Development</option>
            </select>

            <select
              aria-label="Filter map by resource type"
              value={resourceType}
              onChange={(e) => setResourceType(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary"
            >
              {RESOURCE_TYPES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter map by risk severity"
              value={riskTier}
              onChange={(e) => setRiskTier(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary"
            >
              <option value="all">All Risk Tiers</option>
              <option value="critical">Critical Risk</option>
              <option value="high">High Risk</option>
              <option value="medium">Medium Risk</option>
              <option value="low">Low Risk</option>
            </select>

            <select
              aria-label="Filter map by business criticality"
              value={criticality}
              onChange={(e) => setCriticality(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary"
            >
              <option value="all">All Criticality</option>
              <option value="critical">Critical Business</option>
              <option value="high">High Business</option>
              <option value="medium">Medium Business</option>
              <option value="low">Low Business</option>
            </select>

            <select
              aria-label="Filter map by security control coverage"
              value={controlCoverage}
              onChange={(e) => setControlCoverage(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary"
            >
              <option value="all">All Controls</option>
              <option value="encrypted_only">Encrypted at Rest</option>
              <option value="unencrypted">Unencrypted at Rest</option>
              <option value="missing_logging">Missing Logging</option>
              <option value="missing_backup">Missing Backups</option>
            </select>
          </div>

          {/* Live Telemetry & Relationship Legend */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3 text-[11px] text-text-secondary">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#9F1D35]" /> Critical
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#FFAB65]" /> High
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#E4C067]" /> Medium
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#216944]" /> Low / Secure
              </span>
              <span className="text-text-muted">·</span>
              <span>Click any cluster to expand/collapse; click any resource to inspect.</span>
            </div>
            {stats && (
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <Badge variant="blush">
                  {stats.matching_resources} / {stats.total_scenario_resources} assets
                </Badge>
                <Badge variant="neutral">{stats.total_relationships} relationships</Badge>
                <Badge variant="secondary">{stats.compute_ms} ms</Badge>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* React Flow Interactive Canvas */}
      <div
        ref={canvasRef}
        className={cn(
          "relative overflow-hidden rounded-2xl border border-border-subtle bg-bg-primary shadow-editorial",
          isFullscreen ? "fixed inset-4 z-50 h-auto" : "h-[640px]",
        )}
      >
        {isFullscreen && (
          <div className="absolute right-4 top-4 z-20 flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => void handleExportPng()}>
              <Download className="h-3.5 w-3.5" />
              Export PNG
            </Button>
            <Button size="sm" variant="primary" onClick={() => setIsFullscreen(false)}>
              <Minimize2 className="h-3.5 w-3.5" />
              Exit Full Screen
            </Button>
          </div>
        )}

        {graphQuery.isError ? (
          <div className="p-8">
            <ErrorAlert
              title="Unable to render infrastructure topology"
              message={
                graphQuery.error instanceof Error
                  ? graphQuery.error.message
                  : "Request failed."
              }
              onRetry={() => void graphQuery.refetch()}
            />
          </div>
        ) : graphQuery.isLoading ? (
          <div className="flex h-full items-center justify-center p-10">
            <Skeleton className="h-[460px] w-full" />
          </div>
        ) : nodes.length === 0 ? (
          <div className="flex h-full items-center justify-center p-8">
            <EmptyState
              title="No synthetic resources match these graph filters"
              description="Reset your provider, environment, or control coverage filters to explore the multi-cloud graph."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  Reset Graph Filters
                </Button>
              }
            />
          </div>
        ) : (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={MAP_NODE_TYPES}
            onNodeClick={handleNodeClick}
            onPaneClick={() => setFocusedNodeId(null)}
            fitView
            fitViewOptions={{ padding: 0.14 }}
            minZoom={0.25}
            maxZoom={1.75}
            proOptions={{ hideAttribution: true }}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={22}
              size={1.25}
              color="#D9BEC9"
            />
            <Controls
              className="!rounded-xl !border !border-border-subtle !bg-[#FFFAF8] !shadow-editorial"
              showInteractive={false}
            />
            <MiniMap
              nodeColor={(n) => {
                if (n.type === "providerHub") return "#3D0C2E";
                if (n.type === "groupCluster") return "#7B2465";
                const tier = (n.data as { risk_tier?: string }).risk_tier;
                if (tier === "critical") return "#9F1D35";
                if (tier === "high") return "#FFAB65";
                return "#C99AE5";
              }}
              maskColor="rgba(252, 245, 239, 0.72)"
              className="!rounded-xl !border !border-border-subtle !bg-[#FFFAF8] !shadow-editorial"
            />
          </ReactFlow>
        )}
      </div>

      {/* Interactive Resource Explorer Slide-Over Panel */}
      <AnimatePresence>
        {selectedResourceUid && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div
              className="fixed inset-0 bg-brand-plum/35 backdrop-blur-xs"
              onClick={() => setSelectedResourceUid(null)}
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Interactive resource explorer"
              initial={prefersReducedMotion ? false : { x: "100%" }}
              animate={{ x: 0 }}
              exit={prefersReducedMotion ? undefined : { x: "100%" }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-border-subtle bg-bg-primary shadow-plum"
            >
              <div className="flex items-start justify-between gap-4 border-b border-border-subtle bg-bg-card px-6 py-5">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Interactive Resource Explorer
                  </p>
                  <h2 className="mt-1 truncate font-serif text-2xl font-semibold text-text-primary">
                    {explorerQuery.data?.detail.resource.name ?? selectedResourceUid}
                  </h2>
                  <p className="mt-0.5 font-mono text-xs text-text-secondary">
                    {selectedResourceUid}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedResourceUid(null)}
                  aria-label="Close resource explorer"
                  className="rounded-full border border-border-subtle bg-bg-primary p-2 text-text-secondary hover:border-border-strong hover:text-brand-burgundy"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {explorerQuery.isLoading ? (
                  <div className="space-y-4">
                    <Skeleton className="h-28 w-full" />
                    <Skeleton className="h-36 w-full" />
                    <Skeleton className="h-36 w-full" />
                  </div>
                ) : explorerQuery.isError ? (
                  <ErrorAlert
                    title="Unable to inspect resource"
                    message={
                      explorerQuery.error instanceof Error
                        ? explorerQuery.error.message
                        : "Request failed."
                    }
                    onRetry={() => void explorerQuery.refetch()}
                  />
                ) : explorerQuery.data ? (
                  <>
                    {/* Deep Plum Security Posture Card + Direct Inventory/Findings Links */}
                    <div className="rounded-2xl bg-brand-plum p-5 text-white shadow-plum space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand-blush/80">
                            Security Posture Score
                          </p>
                          <p className="mt-1 font-serif text-4xl font-semibold">
                            {explorerQuery.data.detail.resource.posture_score.toFixed(1)}
                            <span className="ml-1 text-base font-normal text-brand-blush/70">
                              / 100
                            </span>
                          </p>
                        </div>
                        <Badge
                          variant={explorerQuery.data.detail.resource.risk_tier}
                          className="capitalize"
                        >
                          {explorerQuery.data.detail.resource.risk_tier} Risk (
                          {explorerQuery.data.detail.resource.risk_score.toFixed(1)})
                        </Badge>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Link
                          to={`/inventory?resource=${encodeURIComponent(
                            explorerQuery.data.detail.resource.resource_uid,
                          )}`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-brand-plum hover:bg-brand-blush transition-colors"
                        >
                          Open in Cloud Inventory <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                        <Link
                          to={`/findings?resource_uid=${encodeURIComponent(
                            explorerQuery.data.detail.resource.resource_uid,
                          )}&status=all`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-brand-lavender/45 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors"
                        >
                          View Resource Findings <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>

                    {/* Resource Context Metadata */}
                    <div className="rounded-xl border border-border-subtle bg-bg-card p-5">
                      <h3 className="font-serif text-base font-semibold text-text-primary">
                        Cloud Configuration
                      </h3>
                      <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2.5 text-xs">
                        <div>
                          <dt className="text-text-muted">Provider &amp; Region</dt>
                          <dd className="mt-0.5 flex items-center gap-1.5 font-mono text-text-primary">
                            <ProviderIcon
                              provider={
                                explorerQuery.data.detail.resource.provider as CloudProvider
                              }
                            />
                            {explorerQuery.data.detail.resource.provider.toUpperCase()} ·{" "}
                            {explorerQuery.data.detail.resource.region}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Business Criticality</dt>
                          <dd className="mt-0.5 capitalize font-semibold text-text-primary">
                            {explorerQuery.data.detail.resource.business_criticality}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Data Sensitivity</dt>
                          <dd className="mt-0.5 capitalize font-semibold text-text-primary">
                            {explorerQuery.data.detail.resource.data_sensitivity}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Encryption at Rest</dt>
                          <dd className="mt-0.5 font-mono text-text-primary">
                            {explorerQuery.data.detail.resource.encryption_at_rest === null
                              ? "Unknown (telemetry gap)"
                              : explorerQuery.data.detail.resource.encryption_at_rest
                                ? "Enabled (KMS)"
                                : "Disabled"}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* Related Synthetic Resources */}
                    <div className="rounded-xl border border-border-subtle bg-bg-card p-5">
                      <h3 className="font-serif text-base font-semibold text-text-primary">
                        Related Synthetic Resources ({explorerQuery.data.related_resources.length})
                      </h3>
                      {explorerQuery.data.related_resources.length > 0 ? (
                        <div className="mt-3 space-y-2">
                          {explorerQuery.data.related_resources.map((rel) => (
                            <button
                              key={`${rel.resource_uid}-${rel.relationship_type}-${rel.direction}`}
                              type="button"
                              onClick={() => setSelectedResourceUid(rel.resource_uid)}
                              className="flex w-full items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-primary/65 px-3.5 py-2.5 text-left text-xs transition-colors hover:border-brand-burgundy"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <ProviderIcon provider={rel.provider as CloudProvider} />
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-text-primary">
                                    {rel.name}
                                  </p>
                                  <p className="font-mono text-[10px] text-text-muted">
                                    {rel.direction === "outgoing" ? "→" : "←"}{" "}
                                    {rel.relationship_type.replace("_", " ")} · {rel.resource_uid}
                                  </p>
                                </div>
                              </div>
                              <Badge variant={rel.risk_tier} className="capitalize">
                                {rel.risk_score.toFixed(0)}
                              </Badge>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-text-secondary">
                          No direct topology links recorded for this synthetic node.
                        </p>
                      )}
                    </div>

                    {/* Associated Security Policies */}
                    <div className="rounded-xl border border-border-subtle bg-bg-card p-5">
                      <h3 className="font-serif text-base font-semibold text-text-primary">
                        Associated Policies ({explorerQuery.data.detail.applicable_policies.length})
                      </h3>
                      <div className="mt-3 divide-y divide-border-subtle">
                        {explorerQuery.data.detail.applicable_policies.map((pol) => (
                          <div key={pol.policy_code} className="py-2.5 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold text-text-primary">{pol.title}</p>
                                <p className="font-mono text-[10.5px] text-text-muted">
                                  {pol.policy_code}
                                </p>
                              </div>
                              <Badge
                                variant={
                                  pol.outcome === "pass"
                                    ? "secure"
                                    : pol.outcome === "unknown"
                                      ? "blush"
                                      : pol.severity
                                }
                                className="uppercase"
                              >
                                {pol.outcome}
                              </Badge>
                            </div>
                            {pol.outcome !== "pass" && (
                              <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-brand-burgundy">
                                <Sparkles className="mt-0.5 h-3 w-3 shrink-0" />
                                {pol.remediation_guidance}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Existing Findings & Explainable Risk Breakdown */}
                    {explorerQuery.data.detail.findings.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="font-serif text-base font-semibold text-text-primary">
                          Existing Findings ({explorerQuery.data.detail.findings.length})
                        </h3>
                        {explorerQuery.data.detail.findings.map((f) => (
                          <div
                            key={f.id}
                            className="space-y-3 rounded-xl border border-border-subtle bg-bg-card p-4"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-xs font-semibold text-text-primary">{f.title}</p>
                                <p className="font-mono text-[10.5px] text-text-muted">
                                  {f.finding_uid} · {f.policy_code}
                                </p>
                              </div>
                              <Badge variant={f.severity} className="capitalize">
                                {f.severity}
                              </Badge>
                            </div>
                            <ExplainableRiskBreakdown
                              riskScore={f.risk_score}
                              factorBreakdown={f.factor_breakdown}
                              whyThisScore={f.why_this_score}
                              compact
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : null}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
