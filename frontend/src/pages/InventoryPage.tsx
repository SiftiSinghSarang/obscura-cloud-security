import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Lock,
  LockOpen,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
  UserX,
  X,
} from "lucide-react";
import { ProviderIcon, type CloudProvider } from "@/components/brand/ProviderIcon";
import { ExplainableRiskBreakdown } from "@/components/risk/ExplainableRiskBreakdown";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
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
import { api, type InventoryQueryParams, type InventoryResourceItem } from "@/lib/api";
import { cn, formatUtcTimestamp } from "@/lib/utils";

const RESOURCE_TYPE_OPTIONS = [
  { value: "all", label: "All Types" },
  { value: "virtual_machine", label: "Virtual Machine" },
  { value: "storage_bucket", label: "Storage Bucket" },
  { value: "managed_database", label: "Managed Database" },
  { value: "virtual_network", label: "Virtual Network" },
  { value: "identity_account", label: "Identity Account" },
  { value: "service_identity", label: "Service Identity" },
  { value: "application", label: "Application" },
  { value: "encryption_key", label: "Encryption Key" },
  { value: "logging_service", label: "Logging Service" },
  { value: "backup_resource", label: "Backup Resource" },
];

function formatResourceType(raw: string): string {
  return raw.replace(/_/g, " ");
}

function EncryptionBadge({ value }: { value: boolean | null }) {
  if (value === true) {
    return (
      <Badge variant="secure">
        <Lock className="h-3 w-3" />
        Encrypted
      </Badge>
    );
  }
  if (value === false) {
    return (
      <Badge variant="critical">
        <LockOpen className="h-3 w-3" />
        Unencrypted
      </Badge>
    );
  }
  return <Badge variant="blush">Unknown</Badge>;
}

export function InventoryPage() {
  const { selectedScenarioSlug, activeScenario } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const prefersReducedMotion = useReducedMotion();

  const [searchInput, setSearchInput] = useState(searchParams.get("search") ?? "");
  const [provider, setProvider] = useState(searchParams.get("provider") ?? "all");
  const [environment, setEnvironment] = useState(searchParams.get("environment") ?? "all");
  const [resourceType, setResourceType] = useState(searchParams.get("resource_type") ?? "all");
  const [riskTier, setRiskTier] = useState(searchParams.get("risk_tier") ?? "all");
  const [sensitivity, setSensitivity] = useState(searchParams.get("data_sensitivity") ?? "all");
  const [encryption, setEncryption] = useState(searchParams.get("encryption_status") ?? "all");
  const [ownerStatus, setOwnerStatus] = useState(searchParams.get("owner_status") ?? "all");
  const [sortBy, setSortBy] = useState(searchParams.get("sort_by") ?? "risk_score");
  const [sortDir, setSortDir] = useState<"asc" | "desc">(
    searchParams.get("sort_dir") === "asc" ? "asc" : "desc",
  );
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get("page") ?? 1) || 1));
  const [pageSize, setPageSize] = useState(20);
  const [selectedResourceUid, setSelectedResourceUid] = useState<string | null>(
    searchParams.get("resource"),
  );

  // Sync URL query params when filters or selected resource change
  useEffect(() => {
    const next = new URLSearchParams();
    if (searchInput.trim()) next.set("search", searchInput.trim());
    if (provider !== "all") next.set("provider", provider);
    if (environment !== "all") next.set("environment", environment);
    if (resourceType !== "all") next.set("resource_type", resourceType);
    if (riskTier !== "all") next.set("risk_tier", riskTier);
    if (sensitivity !== "all") next.set("data_sensitivity", sensitivity);
    if (encryption !== "all") next.set("encryption_status", encryption);
    if (ownerStatus !== "all") next.set("owner_status", ownerStatus);
    if (sortBy !== "risk_score") next.set("sort_by", sortBy);
    if (sortDir !== "desc") next.set("sort_dir", sortDir);
    if (page > 1) next.set("page", String(page));
    if (selectedResourceUid) next.set("resource", selectedResourceUid);
    setSearchParams(next, { replace: true });
  }, [
    searchInput,
    provider,
    environment,
    resourceType,
    riskTier,
    sensitivity,
    encryption,
    ownerStatus,
    sortBy,
    sortDir,
    page,
    selectedResourceUid,
    setSearchParams,
  ]);

  // Escape key closes the Resource Detail Side Panel
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && selectedResourceUid) {
        setSelectedResourceUid(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedResourceUid]);

  // Close resource side panel only when user switches to a DIFFERENT organization scenario
  const prevScenarioRef = useRef(selectedScenarioSlug);
  useEffect(() => {
    if (prevScenarioRef.current !== selectedScenarioSlug) {
      prevScenarioRef.current = selectedScenarioSlug;
      setPage(1);
      setSelectedResourceUid(null);
    }
  }, [selectedScenarioSlug]);

  // Sync ?resource=... if updated externally (e.g., Global Search while already on /inventory)
  const urlResourceParam = searchParams.get("resource");
  useEffect(() => {
    if (urlResourceParam && urlResourceParam !== selectedResourceUid) {
      setSelectedResourceUid(urlResourceParam);
    }
  }, [urlResourceParam]); // eslint-disable-line react-hooks/exhaustive-deps

  const queryParams: InventoryQueryParams = {
    scenario: selectedScenarioSlug,
    search: searchInput.trim() || undefined,
    provider,
    environment,
    resource_type: resourceType,
    risk_tier: riskTier,
    data_sensitivity: sensitivity,
    encryption_status: encryption,
    owner_status: ownerStatus,
    sort_by: sortBy,
    sort_dir: sortDir,
    page,
    page_size: pageSize,
  };

  const inventoryQuery = useQuery({
    queryKey: ["inventory", queryParams],
    queryFn: () => api.inventory(queryParams),
  });

  const detailQuery = useQuery({
    queryKey: ["resource-detail", selectedScenarioSlug, selectedResourceUid],
    queryFn: () => api.resourceDetail(selectedResourceUid!, selectedScenarioSlug),
    enabled: Boolean(selectedResourceUid),
  });

  const handleSort = (column: string) => {
    if (sortBy === column) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(column);
      setSortDir("desc");
    }
    setPage(1);
  };

  const resetFilters = () => {
    setSearchInput("");
    setProvider("all");
    setEnvironment("all");
    setResourceType("all");
    setRiskTier("all");
    setSensitivity("all");
    setEncryption("all");
    setOwnerStatus("all");
    setSortBy("risk_score");
    setSortDir("desc");
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    provider !== "all" ||
    environment !== "all" ||
    resourceType !== "all" ||
    riskTier !== "all" ||
    sensitivity !== "all" ||
    encryption !== "all" ||
    ownerStatus !== "all";

  const csvDownloadUrl = api.inventoryCsvUrl({
    scenario: selectedScenarioSlug,
    search: searchInput.trim() || undefined,
    provider,
    environment,
    resource_type: resourceType,
    risk_tier: riskTier,
    data_sensitivity: sensitivity,
    encryption_status: encryption,
    owner_status: ownerStatus,
  });

  const data = inventoryQuery.data;

  const renderSortIcon = (col: string) => {
    if (sortBy !== col) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-brand-burgundy" />
    ) : (
      <ArrowDown className="h-3 w-3 text-brand-burgundy" />
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Matching Cloud Assets",
            value: data?.summary.total_matching ?? 0,
            caption: activeScenario
              ? `${activeScenario.name} (Seed ${activeScenario.seed})`
              : "Synthetic multi-cloud",
            icon: Server,
            onClick: () => resetFilters(),
          },
          {
            label: "Critical Risk Assets",
            value: data?.summary.critical_risk_count ?? 0,
            caption: "Aggregated resource score ≥ 75",
            icon: ShieldAlert,
            onClick: () => {
              setRiskTier((prev) => (prev === "critical" ? "all" : "critical"));
              setPage(1);
            },
          },
          {
            label: "Unencrypted at Rest",
            value: data?.summary.unencrypted_count ?? 0,
            caption: "Encryption at rest disabled",
            icon: LockOpen,
            onClick: () => {
              setEncryption((prev) => (prev === "disabled" ? "all" : "disabled"));
              setPage(1);
            },
          },
          {
            label: "Unassigned Ownership",
            value: data?.summary.unassigned_owner_count ?? 0,
            caption: "Missing technical owner tag",
            icon: UserX,
            onClick: () => {
              setOwnerStatus((prev) => (prev === "unassigned" ? "all" : "unassigned"));
              setPage(1);
            },
          },
        ].map((metric) => {
          const Icon = metric.icon;
          return (
            <button
              key={metric.label}
              type="button"
              onClick={metric.onClick}
              className="group rounded-xl border border-border-subtle bg-bg-card p-5 text-left shadow-editorial transition-all hover:border-border-strong hover:shadow-editorial-hover"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-medium text-text-secondary">{metric.label}</p>
                  {inventoryQuery.isLoading ? (
                    <Skeleton className="mt-2 h-8 w-16" />
                  ) : (
                    <AnimatedCounter
                      value={metric.value}
                      className="mt-1.5 block font-serif text-3xl font-semibold text-text-primary leading-none"
                    />
                  )}
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-blush/70 text-brand-burgundy group-hover:bg-brand-burgundy group-hover:text-white transition-colors">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-[11px] text-text-muted">{metric.caption}</p>
            </button>
          );
        })}
      </div>

      {/* Multi-Facet Filter Bar + CSV Export */}
      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[240px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
              <input
                type="text"
                aria-label="Search cloud inventory"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by resource name, UID, region, or owner..."
                className="w-full rounded-lg border border-border-subtle bg-bg-primary py-2 pl-9 pr-3 text-xs text-text-primary placeholder:text-text-muted focus:border-brand-burgundy focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasActiveFilters && (
                <Button size="sm" variant="ghost" onClick={resetFilters}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Filters
                </Button>
              )}
              <a
                href={csvDownloadUrl}
                download
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-burgundy px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-brand-plum"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </a>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-7">
            <select
              aria-label="Filter by provider"
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary focus:border-brand-burgundy focus:outline-none"
            >
              <option value="all">All Providers</option>
              <option value="aws">AWS</option>
              <option value="azure">Azure</option>
              <option value="gcp">GCP</option>
            </select>

            <select
              aria-label="Filter by environment"
              value={environment}
              onChange={(e) => {
                setEnvironment(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary focus:border-brand-burgundy focus:outline-none"
            >
              <option value="all">All Environments</option>
              <option value="prod">Production</option>
              <option value="test">Testing</option>
              <option value="dev">Development</option>
            </select>

            <select
              aria-label="Filter by resource type"
              value={resourceType}
              onChange={(e) => {
                setResourceType(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary focus:border-brand-burgundy focus:outline-none"
            >
              {RESOURCE_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by risk severity"
              value={riskTier}
              onChange={(e) => {
                setRiskTier(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary focus:border-brand-burgundy focus:outline-none"
            >
              <option value="all">All Risk Tiers</option>
              <option value="critical">Critical (75–100)</option>
              <option value="high">High (50–74)</option>
              <option value="medium">Medium (25–49)</option>
              <option value="low">Low (0–24)</option>
            </select>

            <select
              aria-label="Filter by data sensitivity"
              value={sensitivity}
              onChange={(e) => {
                setSensitivity(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary focus:border-brand-burgundy focus:outline-none"
            >
              <option value="all">All Sensitivity</option>
              <option value="restricted">Restricted</option>
              <option value="confidential">Confidential</option>
              <option value="internal">Internal</option>
              <option value="public">Public</option>
            </select>

            <select
              aria-label="Filter by encryption status"
              value={encryption}
              onChange={(e) => {
                setEncryption(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary focus:border-brand-burgundy focus:outline-none"
            >
              <option value="all">All Encryption</option>
              <option value="enabled">Encrypted</option>
              <option value="disabled">Unencrypted</option>
              <option value="unknown">Unknown</option>
            </select>

            <select
              aria-label="Filter by resource ownership"
              value={ownerStatus}
              onChange={(e) => {
                setOwnerStatus(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary focus:border-brand-burgundy focus:outline-none"
            >
              <option value="all">All Ownership</option>
              <option value="assigned">Owner Assigned</option>
              <option value="unassigned">Unassigned</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Inventory Table */}
      <Card>
        {inventoryQuery.isError ? (
          <CardContent>
            <ErrorAlert
              title="Could not load synthetic cloud inventory"
              message={
                inventoryQuery.error instanceof Error
                  ? inventoryQuery.error.message
                  : "Request failed."
              }
              onRetry={() => void inventoryQuery.refetch()}
            />
          </CardContent>
        ) : inventoryQuery.isLoading ? (
          <CardContent className="space-y-3">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </CardContent>
        ) : data && data.items.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border-subtle bg-bg-primary/60 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  <tr>
                    <th className="py-3.5 pl-6 pr-3">
                      <button
                        type="button"
                        onClick={() => handleSort("name")}
                        className="inline-flex items-center gap-1 hover:text-text-primary"
                      >
                        Resource {renderSortIcon("name")}
                      </button>
                    </th>
                    <th className="py-3.5 px-3">
                      <button
                        type="button"
                        onClick={() => handleSort("provider")}
                        className="inline-flex items-center gap-1 hover:text-text-primary"
                      >
                        Provider {renderSortIcon("provider")}
                      </button>
                    </th>
                    <th className="py-3.5 px-3">
                      <button
                        type="button"
                        onClick={() => handleSort("resource_type")}
                        className="inline-flex items-center gap-1 hover:text-text-primary"
                      >
                        Type {renderSortIcon("resource_type")}
                      </button>
                    </th>
                    <th className="py-3.5 px-3">
                      <button
                        type="button"
                        onClick={() => handleSort("environment")}
                        className="inline-flex items-center gap-1 hover:text-text-primary"
                      >
                        Env {renderSortIcon("environment")}
                      </button>
                    </th>
                    <th className="py-3.5 px-3">Sensitivity</th>
                    <th className="py-3.5 px-3">Encryption</th>
                    <th className="py-3.5 px-3">Owner</th>
                    <th className="py-3.5 px-3 text-right">Findings</th>
                    <th className="py-3.5 pl-3 pr-6 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort("risk_score")}
                        className="inline-flex items-center gap-1 hover:text-text-primary"
                      >
                        Risk {renderSortIcon("risk_score")}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.items.map((item: InventoryResourceItem) => {
                    const isSelected = selectedResourceUid === item.resource_uid;
                    return (
                      <tr
                        key={item.resource_uid}
                        onClick={() => setSelectedResourceUid(item.resource_uid)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedResourceUid(item.resource_uid);
                          }
                        }}
                        className={cn(
                          "cursor-pointer transition-colors focus:bg-brand-blush/40 focus:outline-none",
                          isSelected ? "bg-brand-blush/45" : "hover:bg-bg-primary/70",
                        )}
                      >
                        <td className="py-3.5 pl-6 pr-3">
                          <p className="font-semibold text-text-primary">{item.name}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-text-muted">
                            {item.resource_uid} · {item.region}
                          </p>
                        </td>
                        <td className="py-3.5 px-3">
                          <ProviderIcon provider={item.provider as CloudProvider} showLabel />
                        </td>
                        <td className="py-3.5 px-3 capitalize text-text-secondary">
                          {formatResourceType(item.resource_type)}
                        </td>
                        <td className="py-3.5 px-3">
                          <Badge variant="neutral" className="uppercase">
                            {item.environment}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-3 capitalize text-text-primary">
                          {item.data_sensitivity}
                        </td>
                        <td className="py-3.5 px-3">
                          <EncryptionBadge value={item.encryption_at_rest} />
                        </td>
                        <td className="py-3.5 px-3 max-w-[160px] truncate font-mono text-[11px] text-text-secondary">
                          {item.owner ?? (
                            <span className="text-[#9F1D35] font-semibold">Unassigned</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono">
                          <span
                            className={cn(
                              "font-semibold",
                              item.open_findings_count > 0
                                ? "text-[#9F1D35]"
                                : "text-[#216944]",
                            )}
                          >
                            {item.open_findings_count}
                          </span>
                        </td>
                        <td className="py-3.5 pl-3 pr-6 text-right">
                          <div className="inline-flex items-center gap-2">
                            <Badge variant={item.risk_tier} className="capitalize">
                              {item.risk_tier}
                            </Badge>
                            <span className="font-serif text-base font-semibold text-text-primary">
                              {item.risk_score.toFixed(1)}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle px-6 py-4 text-xs text-text-secondary">
              <div className="flex items-center gap-3">
                <span>
                  Showing{" "}
                  <strong className="font-mono text-text-primary">
                    {(data.page - 1) * data.page_size + 1}–
                    {Math.min(data.page * data.page_size, data.total)}
                  </strong>{" "}
                  of{" "}
                  <strong className="font-mono text-text-primary">{data.total}</strong>{" "}
                  synthetic resources
                </span>
                <select
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded-lg border border-border-subtle bg-bg-primary px-2 py-1 text-xs text-text-primary"
                >
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  disabled={data.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Previous
                </Button>
                <span className="font-mono text-[11px]">
                  Page {data.page} / {data.total_pages}
                </span>
                <Button
                  size="sm"
                  disabled={data.page >= data.total_pages}
                  onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </>
        ) : (
          <CardContent>
            <EmptyState
              title="No cloud resources match your filters"
              description="Try adjusting your search query, provider, environment, or risk tier filters."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  Reset All Filters
                </Button>
              }
            />
          </CardContent>
        )}
      </Card>

      {/* Resource Detail Slide-Over Side Panel */}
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
              aria-label="Cloud resource details"
              initial={prefersReducedMotion ? false : { x: "100%" }}
              animate={{ x: 0 }}
              exit={prefersReducedMotion ? undefined : { x: "100%" }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-border-subtle bg-bg-primary shadow-plum"
            >
              <div className="flex items-start justify-between gap-4 border-b border-border-subtle bg-bg-card px-6 py-5">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Synthetic Cloud Resource Inspection
                  </p>
                  <h2 className="mt-1 truncate font-serif text-2xl font-semibold text-text-primary">
                    {detailQuery.data?.resource.name ?? selectedResourceUid}
                  </h2>
                  <p className="mt-0.5 font-mono text-xs text-text-secondary">
                    {selectedResourceUid}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedResourceUid(null)}
                  aria-label="Close resource detail panel"
                  className="rounded-full border border-border-subtle bg-bg-primary p-2 text-text-secondary hover:border-border-strong hover:text-brand-burgundy"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {detailQuery.isLoading ? (
                  <div className="space-y-4">
                    <Skeleton className="h-32 w-full" />
                    <Skeleton className="h-40 w-full" />
                    <Skeleton className="h-40 w-full" />
                  </div>
                ) : detailQuery.isError ? (
                  <ErrorAlert
                    title="Resource inspection unavailable"
                    message={
                      detailQuery.error instanceof Error
                        ? detailQuery.error.message
                        : "Unable to load resource."
                    }
                    onRetry={() => void detailQuery.refetch()}
                  />
                ) : detailQuery.data ? (
                  <>
                    {/* Deep Plum Resource Posture Banner */}
                    <div className="rounded-2xl bg-brand-plum p-5 text-white shadow-plum">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand-blush/80">
                            Resource Security Posture
                          </p>
                          <p className="mt-1 font-serif text-4xl font-semibold">
                            {detailQuery.data.resource.posture_score.toFixed(1)}
                            <span className="ml-1 text-base font-normal text-brand-blush/70">
                              / 100
                            </span>
                          </p>
                          <p className="mt-1.5 font-mono text-[11px] text-brand-lavender">
                            Aggregated Risk: {detailQuery.data.resource.risk_score.toFixed(1)} (
                            {detailQuery.data.aggregation_method.replace(/_/g, " ")})
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <Badge
                            variant={detailQuery.data.resource.risk_tier}
                            className="capitalize"
                          >
                            {detailQuery.data.resource.risk_tier} Risk
                          </Badge>
                          <span className="font-mono text-[11px] text-brand-blush/80">
                            {detailQuery.data.resource.passing_policies_count} pass ·{" "}
                            {detailQuery.data.resource.failing_policies_count} fail ·{" "}
                            {detailQuery.data.resource.unknown_policies_count} unknown
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Configuration Metadata Grid */}
                    <div className="rounded-xl border border-border-subtle bg-bg-card p-5">
                      <h3 className="font-serif text-base font-semibold text-text-primary">
                        Configuration &amp; Governance Attributes
                      </h3>
                      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-xs">
                        <div>
                          <dt className="text-text-muted">Cloud Provider</dt>
                          <dd className="mt-1">
                            <ProviderIcon
                              provider={detailQuery.data.resource.provider as CloudProvider}
                              showLabel
                            />
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Region &amp; Environment</dt>
                          <dd className="mt-1 font-mono text-text-primary">
                            {detailQuery.data.resource.region} ·{" "}
                            <span className="uppercase">
                              {detailQuery.data.resource.environment}
                            </span>
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Resource Type</dt>
                          <dd className="mt-1 capitalize font-medium text-text-primary">
                            {formatResourceType(detailQuery.data.resource.resource_type)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Owner</dt>
                          <dd className="mt-1 font-mono text-text-primary break-all">
                            {detailQuery.data.resource.owner ?? "Unassigned"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Business Criticality</dt>
                          <dd className="mt-1 capitalize font-medium text-text-primary">
                            {detailQuery.data.resource.business_criticality}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Data Sensitivity</dt>
                          <dd className="mt-1 capitalize font-medium text-text-primary">
                            {detailQuery.data.resource.data_sensitivity}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Network Exposure</dt>
                          <dd className="mt-1 capitalize font-medium text-text-primary">
                            {detailQuery.data.resource.exposure_level}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Encryption at Rest</dt>
                          <dd className="mt-1">
                            <EncryptionBadge
                              value={detailQuery.data.resource.encryption_at_rest}
                            />
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Audit Logging</dt>
                          <dd className="mt-1 font-mono text-text-primary">
                            {detailQuery.data.resource.logging_enabled === null
                              ? "unknown"
                              : detailQuery.data.resource.logging_enabled
                                ? "enabled"
                                : "disabled"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Automated Backups</dt>
                          <dd className="mt-1 font-mono text-text-primary">
                            {detailQuery.data.resource.backup_enabled === null
                              ? "unknown"
                              : detailQuery.data.resource.backup_enabled
                                ? "enabled"
                                : "disabled"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Retention Days</dt>
                          <dd className="mt-1 font-mono text-text-primary">
                            {detailQuery.data.resource.retention_days ?? "unknown"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-muted">Created</dt>
                          <dd className="mt-1 font-mono text-[11px] text-text-secondary">
                            {formatUtcTimestamp(detailQuery.data.resource.created_at)}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* Applicable Security Policies */}
                    <div className="rounded-xl border border-border-subtle bg-bg-card p-5">
                      <h3 className="font-serif text-base font-semibold text-text-primary">
                        Applicable Policies ({detailQuery.data.applicable_policies.length})
                      </h3>
                      <div className="mt-3 divide-y divide-border-subtle">
                        {detailQuery.data.applicable_policies.map((pol) => (
                          <div key={pol.policy_code} className="py-3 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold text-text-primary">{pol.title}</p>
                                <p className="mt-0.5 font-mono text-[11px] text-text-muted">
                                  {pol.policy_code} · {pol.category.replace(/_/g, " ")}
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
                            <p className="mt-1.5 text-text-secondary">{pol.reason}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Associated Findings & Explainable Risk Factors */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="font-serif text-base font-semibold text-text-primary">
                          Associated Findings ({detailQuery.data.findings.length})
                        </h3>
                        <Link
                          to={`/findings?resource_uid=${encodeURIComponent(
                            detailQuery.data.resource.resource_uid,
                          )}&status=all`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-burgundy hover:underline"
                        >
                          Open in Findings <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>

                      {detailQuery.data.findings.length > 0 ? (
                        detailQuery.data.findings.map((f) => (
                          <div
                            key={f.id}
                            className="space-y-3 rounded-xl border border-border-subtle bg-bg-card p-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <p className="text-xs font-semibold text-text-primary">
                                  {f.title}
                                </p>
                                <p className="mt-0.5 font-mono text-[11px] text-text-muted">
                                  {f.finding_uid} · {f.policy_code} · status:{" "}
                                  <span className="uppercase">{f.status}</span>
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
                        ))
                      ) : (
                        <EmptyState
                          title="No open or historical findings"
                          description="All applicable synthetic policies currently pass on this resource."
                        />
                      )}
                    </div>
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
