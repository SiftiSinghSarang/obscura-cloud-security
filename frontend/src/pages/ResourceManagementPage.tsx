import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  Cpu,
  DollarSign,
  Play,
  RotateCcw,
  Search,
  Server,
  Sparkles,
} from "lucide-react";
import { ProviderIcon } from "@/components/brand/ProviderIcon";
import { TermTooltip } from "@/components/resilience/TermTooltip";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorAlert,
  Skeleton,
} from "@/components/ui/primitives";
import { useApp } from "@/context/AppContext";
import { api, type ResourceSimulationResponse } from "@/lib/api";

type ResourceSimAction =
  | "scale_up"
  | "scale_down"
  | "add_redundancy"
  | "reallocate_capacity"
  | "archive_unused"
  | "increase_storage";

const SIM_ACTIONS: Array<{ value: ResourceSimAction; label: string; desc: string }> = [
  {
    value: "add_redundancy",
    label: "Add Redundant Replicas to SPOFs",
    desc: "Upgrades single points of failure to multi-zone / active-active replicas.",
  },
  {
    value: "archive_unused",
    label: "Archive Idle & Deprecated Assets",
    desc: "Moves unused synthetic assets to cold archive storage to cut monthly spend.",
  },
  {
    value: "scale_down",
    label: "Right-Size Underutilized Assets",
    desc: "Scales down over-provisioned compute while keeping CPU/RAM healthy.",
  },
  {
    value: "scale_up",
    label: "Scale Up High-Utilization Assets",
    desc: "Adds headroom to resources running above 75% CPU.",
  },
  {
    value: "reallocate_capacity",
    label: "Reallocate Idle Capacity to Hotspots",
    desc: "Shifts surplus capacity from idle assets to high-load workloads.",
  },
  {
    value: "increase_storage",
    label: "Expand High-Usage Storage Volumes",
    desc: "Increases capacity on storage resources exceeding 75% utilization.",
  },
];

export function ResourceManagementPage() {
  const { selectedScenarioSlug } = useApp();

  const [provider, setProvider] = useState("all");
  const [environment, setEnvironment] = useState("all");
  const [department, setDepartment] = useState("all");
  const [lifecycle, setLifecycle] = useState("all");
  const [underutilizedOnly, setUnderutilizedOnly] = useState(false);
  const [spofOnly, setSpofOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedUid, setExpandedUid] = useState<string | null>(null);

  const [simAction, setSimAction] = useState<ResourceSimAction>("add_redundancy");
  const [scaleFactor, setScaleFactor] = useState(1.35);
  const [simResult, setSimResult] = useState<ResourceSimulationResponse | null>(null);

  const resourcesQuery = useQuery({
    queryKey: [
      "resilience-resources",
      selectedScenarioSlug,
      provider,
      environment,
      department,
      lifecycle,
      underutilizedOnly,
      spofOnly,
      search.trim(),
    ],
    queryFn: () =>
      api.resilienceResources({
        scenario: selectedScenarioSlug,
        provider,
        environment,
        department,
        lifecycle,
        underutilized_only: underutilizedOnly,
        spof_only: spofOnly,
        search: search.trim() || undefined,
      }),
  });

  const simMutation = useMutation({
    mutationFn: (overrideTargetUid?: string) =>
      api.simulateResilienceResource({
        scenario: selectedScenarioSlug,
        action: simAction,
        target_resource_uid: overrideTargetUid,
        scale_factor: scaleFactor,
      }),
    onSuccess: (res) => setSimResult(res),
  });

  if (resourcesQuery.isLoading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (resourcesQuery.isError || !resourcesQuery.data) {
    return (
      <ErrorAlert
        message={resourcesQuery.error instanceof Error ? resourcesQuery.error.message : "Failed to load resource management telemetry."}
        onRetry={() => void resourcesQuery.refetch()}
      />
    );
  }

  const data = resourcesQuery.data;
  const s = data.summary;

  return (
    <div className="space-y-6">
      {/* KPI Ribbon */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-5">
        <Card className="p-4">
          <p className="text-[11px] font-medium text-text-secondary">Managed Synthetic Fleet</p>
          <p className="mt-1 font-serif text-2xl font-semibold text-text-primary">
            {s.total_resources}
          </p>
          <p className="text-[11px] text-text-muted">{s.active_resources} active lifecycle</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-text-secondary">Capacity Utilization</p>
          <p className="mt-1 font-serif text-2xl font-semibold text-brand-burgundy">
            {s.capacity_utilization_pct}%
          </p>
          <p className="font-mono text-[10.5px] text-text-muted">
            {s.total_consumed_units.toLocaleString()} / {s.total_allocated_units.toLocaleString()} units
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-text-secondary">Idle &amp; Underutilized</p>
          <p className="mt-1 font-serif text-2xl font-semibold text-[#A84A12]">
            {s.idle_or_underutilized}
          </p>
          <p className="text-[11px] text-text-muted">
            Est. ${s.potential_idle_savings_usd.toLocaleString()}/mo reclaimable
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-text-secondary">
            Single Points of Failure
            <TermTooltip term="SPOF" />
          </p>
          <p className="mt-1 font-serif text-2xl font-semibold text-[#9F1D35]">
            {s.single_points_of_failure}
          </p>
          <p className="text-[11px] text-text-muted">
            Avg availability {s.avg_availability_pct.toFixed(3)}%
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-text-secondary">Simulated Monthly Spend</p>
          <p className="mt-1 font-serif text-2xl font-semibold text-text-primary">
            ${s.total_monthly_cost_usd.toLocaleString()}
          </p>
          <p className="text-[11px] text-text-muted">Synthetic USD cloud cost</p>
        </Card>
      </div>

      {/* Reversible Resource Simulation Studio */}
      <Card className="border-brand-burgundy/25">
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-brand-burgundy" />
              Isolated Capacity &amp; Resilience Simulator
            </CardTitle>
            <CardDescription>
              Simulate scaling, redundancy upgrades, capacity reallocation, or archiving unused assets. Completely isolated and reversible.
            </CardDescription>
          </div>
          {simResult && (
            <Button variant="ghost" size="sm" onClick={() => setSimResult(null)}>
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Simulation
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <label htmlFor="res-sim-action" className="block text-[11px] font-semibold text-text-secondary">
                Simulation Action
              </label>
              <select
                id="res-sim-action"
                value={simAction}
                onChange={(e) => setSimAction(e.target.value as ResourceSimAction)}
                className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary"
              >
                {SIM_ACTIONS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label} — {a.desc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex justify-between text-[11px] font-semibold text-text-secondary">
                <span>Scaling Factor</span>
                <span className="font-mono text-brand-burgundy">{scaleFactor.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={1.1}
                max={2.2}
                step={0.05}
                value={scaleFactor}
                onChange={(e) => setScaleFactor(Number(e.target.value))}
                className="mt-2.5 w-full accent-brand-burgundy"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              onClick={() => simMutation.mutate(undefined)}
              disabled={simMutation.isPending}
            >
              <Play className="h-3.5 w-3.5" />
              Run Isolated Simulation
            </Button>
            <span className="text-[11px] text-text-muted">
              Baseline synthetic database is never mutated.
            </span>
          </div>

          {simResult && (
            <div className="rounded-xl border border-border-subtle bg-bg-primary p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-brand-burgundy">
                  Projected Impact across {simResult.affected_resources_count} synthetic resource(s)
                </p>
                <Badge variant="blush">{simResult.reversible_notice}</Badge>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  {
                    label: "Monthly Cost",
                    cur: `$${simResult.current.total_monthly_cost_usd.toLocaleString()}`,
                    proj: `$${simResult.projected.total_monthly_cost_usd.toLocaleString()}`,
                    delta: `${simResult.deltas.monthly_cost_usd >= 0 ? "+" : ""}$${simResult.deltas.monthly_cost_usd.toLocaleString()}`,
                  },
                  {
                    label: "Avg CPU",
                    cur: `${simResult.current.avg_cpu_pct}%`,
                    proj: `${simResult.projected.avg_cpu_pct}%`,
                    delta: `${simResult.deltas.avg_cpu_pct >= 0 ? "+" : ""}${simResult.deltas.avg_cpu_pct}%`,
                  },
                  {
                    label: "Avg Storage",
                    cur: `${simResult.current.avg_storage_pct}%`,
                    proj: `${simResult.projected.avg_storage_pct}%`,
                    delta: `${simResult.deltas.avg_storage_pct >= 0 ? "+" : ""}${simResult.deltas.avg_storage_pct}%`,
                  },
                  {
                    label: "SPOFs",
                    cur: String(simResult.current.spof_count),
                    proj: String(simResult.projected.spof_count),
                    delta: `${simResult.deltas.spof_count >= 0 ? "+" : ""}${simResult.deltas.spof_count}`,
                  },
                  {
                    label: "Resilience Score",
                    cur: `${simResult.current.resilience_score}`,
                    proj: `${simResult.projected.resilience_score}`,
                    delta: `${simResult.deltas.resilience_score >= 0 ? "+" : ""}${simResult.deltas.resilience_score} pts`,
                  },
                ].map((m) => (
                  <div key={m.label} className="rounded-lg border border-border-subtle bg-bg-card p-3">
                    <p className="text-[10.5px] text-text-muted">{m.label}</p>
                    <p className="mt-1 font-mono text-xs text-text-secondary">
                      {m.cur} → <strong className="text-text-primary">{m.proj}</strong>
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] font-semibold text-brand-burgundy">
                      {m.delta}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 4 Interactive Capacity, Utilization & Expenditure Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Resource Utilization Trends</CardTitle>
              <CardDescription>CPU, Memory, Storage, and Network utilization over 12 synthetic periods.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.charts.utilization_trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: "#795D70" }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#795D70" }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="cpu_pct" name="CPU %" stroke="#501B3D" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="memory_pct" name="Memory %" stroke="#7B2465" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="storage_pct" name="Storage %" stroke="#FFAB65" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="network_pct" name="Network %" stroke="#C99AE5" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Allocated vs. Consumed Capacity by Provider</CardTitle>
              <CardDescription>Identifies capacity headroom across AWS, Azure, and GCP.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.by_provider}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                <XAxis dataKey="provider" tick={{ fontSize: 11, fill: "#795D70" }} />
                <YAxis tick={{ fontSize: 11, fill: "#795D70" }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="allocated_units" name="Allocated Units" fill="#C99AE5" radius={[6, 6, 0, 0]} />
                <Bar dataKey="consumed_units" name="Consumed Units" fill="#501B3D" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Allocation by Business Criticality</CardTitle>
              <CardDescription>Resource volume and simulated monthly spend per criticality tier.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.by_criticality}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                <XAxis dataKey="criticality" tick={{ fontSize: 11, fill: "#795D70" }} />
                <YAxis tick={{ fontSize: 11, fill: "#795D70" }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="monthly_cost_usd" name="Monthly Spend ($)" fill="#7B2465" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Departmental Spend &amp; Underutilized Assets</CardTitle>
              <CardDescription>Simulated monthly infrastructure expenditure by fictional business unit.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.by_department} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                <XAxis type="number" tick={{ fontSize: 11, fill: "#795D70" }} />
                <YAxis dataKey="department" type="category" width={125} tick={{ fontSize: 10.5, fill: "#350C28" }} />
                <Tooltip />
                <Bar dataKey="monthly_cost_usd" name="Monthly Cost ($)" fill="#FFAB65" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Resource Operations Table */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Server className="h-4 w-4 text-brand-burgundy" />
              Synthetic Cloud Resource Lifecycle &amp; Capacity Catalog
            </CardTitle>
            <CardDescription>
              Extends Cloud Inventory with utilization telemetry, departmental allocation, availability models, and SPOF detection. Showing {data.items.length} of {data.total_filtered} matching resources.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-text-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search resource UID, owner, department, HA model..."
                className="w-full rounded-lg border border-border-subtle bg-bg-primary pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
            <select
              aria-label="Filter by provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Providers</option>
              <option value="aws">AWS</option>
              <option value="azure">Azure</option>
              <option value="gcp">GCP</option>
            </select>
            <select
              aria-label="Filter by environment"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Envs</option>
              <option value="prod">Prod</option>
              <option value="test">Test</option>
              <option value="dev">Dev</option>
            </select>
            <select
              aria-label="Filter by department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Departments</option>
              {data.departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by lifecycle"
              value={lifecycle}
              onChange={(e) => setLifecycle(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Lifecycles</option>
              <option value="active">Active</option>
              <option value="idle">Idle</option>
              <option value="provisioning">Provisioning</option>
              <option value="deprecated">Deprecated</option>
              <option value="archived">Archived</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={underutilizedOnly}
                onChange={(e) => setUnderutilizedOnly(e.target.checked)}
                className="accent-brand-burgundy"
              />
              Underutilized
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={spofOnly}
                onChange={(e) => setSpofOnly(e.target.checked)}
                className="accent-brand-burgundy"
              />
              SPOFs only
            </label>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border-subtle">
            <table className="w-full text-left text-xs">
              <thead className="bg-bg-elevated text-[11px] text-text-secondary">
                <tr>
                  <th className="px-3.5 py-2.5">Resource</th>
                  <th className="px-3.5 py-2.5">Lifecycle / Dept</th>
                  <th className="px-3.5 py-2.5">CPU / Mem / Storage</th>
                  <th className="px-3.5 py-2.5">HA Model &amp; Avail</th>
                  <th className="px-3.5 py-2.5">Cost / mo</th>
                  <th className="px-3.5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {data.items.map((item) => {
                  const expanded = expandedUid === item.resource_uid;
                  return (
                    <tr
                      key={item.resource_uid}
                      onClick={() => setExpandedUid(expanded ? null : item.resource_uid)}
                      className="cursor-pointer hover:bg-bg-elevated/60 transition-colors"
                    >
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          <ProviderIcon provider={item.provider} />
                          <div>
                            <p className="font-semibold text-text-primary">{item.name}</p>
                            <p className="font-mono text-[10px] text-text-muted">
                              {item.resource_uid} · {item.environment.toUpperCase()} · {item.dependency_count} deps
                            </p>
                          </div>
                        </div>
                        {expanded && (
                          <div className="mt-2 rounded-lg border border-border-subtle bg-bg-primary p-2.5 text-[11px] space-y-1">
                            <p>
                              <strong>Owner:</strong> {item.owner} · <strong>Zones:</strong>{" "}
                              <span className="font-mono">
                                {item.primary_zone}
                                {item.secondary_zone ? ` / ${item.secondary_zone}` : " (single zone)"}
                              </span>
                            </p>
                            <p>
                              <strong>Network:</strong> {item.network_utilization_pct}% ·{" "}
                              <strong>Storage:</strong> {item.storage_used_gb} / {item.storage_capacity_gb} GB ·{" "}
                              <strong>Replicas:</strong> {item.replica_count}
                            </p>
                            {item.spof_reason && (
                              <p className="text-[#9F1D35] font-medium">
                                SPOF Risk: {item.spof_reason}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Badge variant={item.lifecycle_state === "active" ? "secure" : "medium"} className="capitalize">
                          {item.lifecycle_state}
                        </Badge>
                        <p className="mt-1 text-[11px] text-text-secondary">{item.department}</p>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px]">
                        <div className="flex items-center gap-1.5">
                          <Cpu className="h-3 w-3 text-brand-burgundy" />
                          <span>
                            {item.cpu_utilization_pct}% / {item.memory_utilization_pct}% /{" "}
                            {item.storage_utilization_pct}%
                          </span>
                        </div>
                        {item.is_underutilized && (
                          <span className="text-[10px] text-[#A84A12]">Underutilized</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <p className="capitalize font-medium text-text-primary">
                          {item.availability_model.replace(/_/g, " ")}
                        </p>
                        <p className="font-mono text-[10.5px] text-text-muted">
                          {item.measured_availability_pct.toFixed(3)}% · {item.replica_count}x
                        </p>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono font-semibold text-text-primary">
                        <span className="inline-flex items-center gap-0.5">
                          <DollarSign className="h-3 w-3 text-text-muted" />
                          {item.monthly_cost_usd.toFixed(0)}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        {item.is_single_point_of_failure ? (
                          <Badge variant="critical">
                            <AlertTriangle className="h-3 w-3" />
                            SPOF
                          </Badge>
                        ) : (
                          <Badge variant="secure">{item.provisioning_status}</Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
