import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Lock,
  Play,
  Server,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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
  Modal,
  Skeleton,
} from "@/components/ui/primitives";
import {
  useApp,
  type EnvironmentFilter,
  type ProviderFilter,
} from "@/context/AppContext";
import { api, type PriorityFindingItem, type QuickSimulationRequest } from "@/lib/api";
import { cn } from "@/lib/utils";

type SeverityFilter = "all" | "critical" | "high" | "medium" | "low";

const SEVERITY_META = [
  { key: "critical", label: "Critical", barColor: "#9F1D35", dotColor: "#9F1D35" },
  { key: "high", label: "High", barColor: "#FFAB65", dotColor: "#D97724" },
  { key: "medium", label: "Medium", barColor: "#E4C067", dotColor: "#B88A1E" },
  { key: "low", label: "Low", barColor: "#C99AE5", dotColor: "#8B54AD" },
] as const;

function FlowingLavenderWaves() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <svg
      viewBox="0 0 820 300"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-60"
    >
      <motion.g
        animate={prefersReducedMotion ? undefined : { y: [0, -8, 0] }}
        transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
      >
        <path
          d="M-40 165 C 120 75, 250 250, 420 155 C 580 65, 690 215, 860 120"
          stroke="#C99AE5"
          strokeOpacity="0.45"
          strokeWidth="2.4"
        />
      </motion.g>
      <motion.g
        animate={prefersReducedMotion ? undefined : { y: [0, 9, 0] }}
        transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
      >
        <path
          d="M-40 205 C 150 115, 295 270, 465 182 C 625 98, 720 245, 860 165"
          stroke="#C99AE5"
          strokeOpacity="0.30"
          strokeWidth="1.7"
        />
      </motion.g>
      <motion.g
        animate={prefersReducedMotion ? undefined : { y: [0, -6, 0] }}
        transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
      >
        <path
          d="M-40 128 C 110 48, 240 205, 410 118 C 570 36, 685 185, 860 88"
          stroke="#F3DFE2"
          strokeOpacity="0.18"
          strokeWidth="1.3"
        />
      </motion.g>
    </svg>
  );
}

interface ChartTooltipPayload {
  payload?: {
    date: string;
    posture_score: number;
    compliance_pct: number;
    open_critical: number;
  };
}

function PostureTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ChartTooltipPayload[];
}) {
  if (!active || !payload || !payload[0]?.payload) return null;
  const pt = payload[0].payload;
  return (
    <div className="rounded-xl border border-brand-lavender/30 bg-[#2C0821]/95 px-3.5 py-2.5 text-xs text-white shadow-plum">
      <p className="font-mono text-[10px] uppercase tracking-wider text-brand-blush/80">
        {pt.date}
      </p>
      <p className="mt-1 font-serif text-lg font-semibold text-brand-apricot">
        {pt.posture_score.toFixed(1)}
        <span className="ml-1 font-sans text-[11px] font-normal text-white/75">/ 100</span>
      </p>
      <div className="mt-1.5 flex items-center gap-3 text-[11px] text-white/80">
        <span>Compliance: {pt.compliance_pct.toFixed(1)}%</span>
        <span>Critical: {pt.open_critical}</span>
      </div>
    </div>
  );
}

export function OverviewPage() {
  const { selectedScenarioSlug, environment, setEnvironment, provider, setProvider } = useApp();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();

  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("all");
  const [expandedFindingId, setExpandedFindingId] = useState<number | null>(null);
  const [simModalOpen, setSimModalOpen] = useState(false);
  const [simControls, setSimControls] = useState<
    Omit<QuickSimulationRequest, "scenario" | "environment" | "provider">
  >({
    enable_encryption: true,
    enable_mfa: true,
    restrict_public_exposure: true,
    enable_logging: false,
  });

  const overviewQuery = useQuery({
    queryKey: ["overview", selectedScenarioSlug, environment, provider, severityFilter],
    queryFn: () =>
      api.overview({
        scenario: selectedScenarioSlug,
        environment,
        provider,
        severity: severityFilter,
      }),
  });

  const simMutation = useMutation({
    mutationFn: (
      controls: Omit<QuickSimulationRequest, "scenario" | "environment" | "provider">,
    ) =>
      api.quickSimulation({
        scenario: selectedScenarioSlug,
        environment,
        provider,
        ...controls,
      }),
  });

  const buildFilterQuery = (extra: Record<string, string> = {}) => {
    const sp = new URLSearchParams();
    if (provider !== "all") sp.set("provider", provider);
    if (environment !== "all") sp.set("environment", environment);
    for (const [k, v] of Object.entries(extra)) {
      sp.set(k, v);
    }
    const qs = sp.toString();
    return qs ? `?${qs}` : "";
  };

  const handleOpenSimulation = () => {
    setSimModalOpen(true);
    simMutation.mutate(simControls);
  };

  const handleToggleSimControl = (
    key: keyof Omit<QuickSimulationRequest, "scenario" | "environment" | "provider">,
  ) => {
    const next = { ...simControls, [key]: !simControls[key] };
    setSimControls(next);
    simMutation.mutate(next);
  };

  if (overviewQuery.isError) {
    return (
      <ErrorAlert
        title="Unable to calculate security overview"
        message={
          overviewQuery.error instanceof Error
            ? overviewQuery.error.message
            : "Could not reach /api/v1/overview."
        }
        onRetry={() => void overviewQuery.refetch()}
      />
    );
  }

  const data = overviewQuery.data;
  const sevTotal = Math.max(1, data?.severity_counts.total_open ?? 0);

  return (
    <div className="space-y-8">
      {/* Editorial Header Row */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-muted">
            {data
              ? `Simulated Multi-Cloud · ${data.scenario_name} · Seed ${data.scenario_seed}`
              : "Simulated Multi-Cloud Posture"}
          </p>
          <h1 className="mt-1.5 font-serif text-4xl font-semibold tracking-tight text-text-primary sm:text-[42px] sm:leading-[1.12]">
            Security Overview
          </h1>
        </div>

        {/* Selectors + Premium Burgundy Run Simulation CTA */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center rounded-xl border border-border-subtle bg-bg-card px-3 py-2 shadow-editorial">
            <label
              htmlFor="overview-env-select"
              className="mr-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
            >
              Environment
            </label>
            <select
              id="overview-env-select"
              aria-label="Filter by environment"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value as EnvironmentFilter)}
              className="bg-transparent text-xs font-semibold text-text-primary focus:outline-none"
            >
              <option value="all">All Environments</option>
              <option value="prod">Production</option>
              <option value="test">Testing</option>
              <option value="dev">Development</option>
            </select>
          </div>

          <div className="inline-flex items-center rounded-xl border border-border-subtle bg-bg-card px-3 py-2 shadow-editorial">
            <label
              htmlFor="overview-provider-select"
              className="mr-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
            >
              Provider
            </label>
            <select
              id="overview-provider-select"
              aria-label="Filter by cloud provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as ProviderFilter)}
              className="bg-transparent text-xs font-semibold text-text-primary focus:outline-none"
            >
              <option value="all">All Cloud Providers</option>
              <option value="aws">Amazon Web Services</option>
              <option value="azure">Microsoft Azure</option>
              <option value="gcp">Google Cloud Platform</option>
            </select>
          </div>

          <Button
            variant="primary"
            onClick={handleOpenSimulation}
            className="rounded-xl px-5 py-2.5 text-xs font-semibold tracking-wide shadow-editorial hover:-translate-y-[1px]"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Run Simulation
          </Button>
        </div>
      </div>

      {/* Hero Row: Deep Plum Security Posture Card (8 cols) + Open Findings Card (4 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Deep Plum Security Posture Card */}
        <section
          aria-label="Security posture score and historical trend"
          className="relative overflow-hidden rounded-2xl bg-brand-plum p-7 text-white shadow-plum lg:col-span-8 flex flex-col justify-between min-h-[340px]"
        >
          <FlowingLavenderWaves />

          <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-blush/80">
                Security Posture Score
              </span>
              {overviewQuery.isLoading || !data ? (
                <div className="mt-3 h-16 w-36 animate-pulse rounded-xl bg-white/10" />
              ) : (
                <div className="mt-2 flex items-baseline gap-2.5">
                  <AnimatedCounter
                    value={data.posture_score}
                    decimals={1}
                    className="font-serif text-6xl font-semibold tracking-tight text-white sm:text-[68px] leading-none"
                  />
                  <span className="font-serif text-2xl text-brand-blush/65">/ 100</span>
                </div>
              )}
              {data && (
                <p className="mt-2.5 text-xs text-brand-blush/80">
                  Weighted Risk Index:{" "}
                  <span className="font-mono text-white">{data.overall_risk_score.toFixed(1)}</span>{" "}
                  · Aggregation:{" "}
                  <span className="font-mono text-brand-lavender">
                    {data.aggregation_method === "probabilistic_union"
                      ? "Probabilistic Union"
                      : "Dominant + Residual"}
                  </span>
                </p>
              )}
            </div>

            {data && (
              <div className="flex flex-col items-end gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-apricot/35 bg-brand-apricot/15 px-3 py-1 text-xs font-semibold text-brand-apricot">
                  <TrendingUp className="h-3.5 w-3.5" />
                  {data.posture_delta_30d >= 0 ? "+" : ""}
                  {data.posture_delta_30d.toFixed(1)} pts · 30d
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-brand-blush/65">
                  Missing data: {data.missing_data_strategy.replace("_", " ")}
                </span>
              </div>
            )}
          </div>

          {/* Interactive Apricot Historical Line Chart */}
          <div className="relative z-10 mt-6 h-[168px] w-full">
            {overviewQuery.isLoading || !data ? (
              <div className="h-full w-full animate-pulse rounded-xl bg-white/10" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={data.history}
                  margin={{ top: 10, right: 8, left: -24, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="apricotPostureFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#FFAB65" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#FFAB65" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="date"
                    axisLine={false}
                    tickLine={false}
                    interval="preserveStartEnd"
                    minTickGap={34}
                    tick={{ fill: "#F3DFE2", fontSize: 10, opacity: 0.72 }}
                  />
                  <YAxis
                    domain={[
                      (min: number) => Math.max(0, Math.floor(min - 6)),
                      (max: number) => Math.min(100, Math.ceil(max + 4)),
                    ]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#F3DFE2", fontSize: 10, opacity: 0.65 }}
                  />
                  <Tooltip
                    content={<PostureTooltip />}
                    cursor={{ stroke: "#C99AE5", strokeWidth: 1, strokeDasharray: "3 3" }}
                  />
                  <Area
                    type="monotone"
                    dataKey="posture_score"
                    stroke="#FFAB65"
                    strokeWidth={2.5}
                    fill="url(#apricotPostureFill)"
                    activeDot={{
                      r: 5,
                      fill: "#FFAB65",
                      stroke: "#3D0C2E",
                      strokeWidth: 2,
                    }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* Open Findings Card with Segmented Severity Bar */}
        <Card className="lg:col-span-4 flex flex-col justify-between p-6">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <Link
                  to={`/findings${buildFilterQuery(
                    severityFilter === "all" ? {} : { severity: severityFilter },
                  )}`}
                  className="group block"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-muted group-hover:text-brand-burgundy">
                    Open Findings →
                  </p>
                  {overviewQuery.isLoading || !data ? (
                    <Skeleton className="mt-2 h-11 w-20" />
                  ) : (
                    <AnimatedCounter
                      value={data.severity_counts.total_open}
                      className="mt-1 block font-serif text-5xl font-semibold text-text-primary leading-none group-hover:text-brand-burgundy transition-colors"
                    />
                  )}
                </Link>
              </div>
              {severityFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setSeverityFilter("all")}
                  className="rounded-full border border-border-subtle bg-bg-elevated px-2.5 py-1 text-[11px] font-medium text-brand-burgundy hover:bg-brand-blush/60"
                >
                  Clear filter
                </button>
              )}
            </div>

            <p className="mt-2 text-xs text-text-secondary">
              Deduplicated policy gaps across active filters. Select a severity to filter.
            </p>

            {/* Segmented Severity Bar */}
            {overviewQuery.isLoading || !data ? (
              <Skeleton className="mt-5 h-3.5 w-full rounded-full" />
            ) : (
              <div
                role="group"
                aria-label="Open findings severity distribution"
                className="mt-5 flex h-3.5 w-full overflow-hidden rounded-full bg-bg-elevated p-0.5 gap-0.5"
              >
                {SEVERITY_META.map((sev) => {
                  const count = data.severity_counts[sev.key];
                  if (count === 0) return null;
                  const pct = (count / sevTotal) * 100;
                  const active = severityFilter === sev.key;
                  return (
                    <button
                      key={sev.key}
                      type="button"
                      title={`${sev.label}: ${count} (${pct.toFixed(0)}%)`}
                      aria-label={`Filter by ${sev.label} severity (${count} findings)`}
                      onClick={() =>
                        setSeverityFilter((prev) => (prev === sev.key ? "all" : sev.key))
                      }
                      style={{ width: `${pct}%`, backgroundColor: sev.barColor }}
                      className={cn(
                        "h-full first:rounded-l-full last:rounded-r-full transition-opacity",
                        severityFilter !== "all" && !active
                          ? "opacity-35 hover:opacity-75"
                          : "opacity-100",
                      )}
                    />
                  );
                })}
              </div>
            )}

            {/* Interactive Severity Breakdown Rows */}
            <div className="mt-5 space-y-2">
              {SEVERITY_META.map((sev) => {
                const count = data?.severity_counts[sev.key] ?? 0;
                const pct = data ? Math.round((count / sevTotal) * 100) : 0;
                const isSelected = severityFilter === sev.key;
                return (
                  <button
                    key={sev.key}
                    type="button"
                    onClick={() =>
                      setSeverityFilter((prev) => (prev === sev.key ? "all" : sev.key))
                    }
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors",
                      isSelected
                        ? "bg-brand-blush/70 text-brand-burgundy font-semibold"
                        : "hover:bg-bg-elevated text-text-primary",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: sev.dotColor }}
                      />
                      <span>{sev.label}</span>
                    </span>
                    <span className="flex items-center gap-3 font-mono text-xs">
                      <span className="font-semibold">{count}</span>
                      <span className="w-8 text-right text-[11px] text-text-muted">
                        {pct}%
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Multi-Cloud Provider Breakdown Strip */}
          {data && (
            <div className="mt-6 border-t border-border-subtle pt-4">
              <p className="mb-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                Multi-Cloud Footprint
              </p>
              <div className="grid grid-cols-3 gap-2">
                {data.provider_summaries.map((ps) => {
                  const active = provider === ps.provider;
                  return (
                    <button
                      key={ps.provider}
                      type="button"
                      onClick={() =>
                        navigate(`/inventory${buildFilterQuery({ provider: ps.provider })}`)
                      }
                      className={cn(
                        "flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-colors",
                        active
                          ? "border-brand-burgundy bg-brand-blush/55"
                          : "border-border-subtle bg-bg-primary/50 hover:border-brand-burgundy/50 hover:bg-brand-blush/30",
                      )}
                    >
                      <ProviderIcon provider={ps.provider} showLabel />
                      <span className="mt-1.5 font-mono text-[11px] text-text-secondary">
                        {ps.resource_count} assets
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Horizontal Statistics Section — Every Metric Navigates to Filtered Inventory / Findings */}
      <Card>
        <div className="grid grid-cols-1 divide-y divide-border-subtle sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5 lg:divide-x">
          {[
            {
              label: "Cloud Resources",
              value: data?.total_resources ?? 0,
              decimals: 0,
              suffix: "",
              caption: "Inspect full inventory →",
              icon: Server,
              href: `/inventory${buildFilterQuery()}`,
            },
            {
              label: "Policy Compliance",
              value: data?.policy_compliance_pct ?? 0,
              decimals: 1,
              suffix: "%",
              caption: `${data?.unknown_evaluations ?? 0} unknown · view gaps →`,
              icon: ShieldCheck,
              href: `/findings${buildFilterQuery({ status: "open" })}`,
            },
            {
              label: "Encryption Coverage",
              value: data?.encryption_coverage_pct ?? 0,
              decimals: 1,
              suffix: "%",
              caption: "View unencrypted assets →",
              icon: Lock,
              href: `/inventory${buildFilterQuery({ encryption_status: "disabled" })}`,
            },
            {
              label: "MFA Adoption",
              value: data?.mfa_coverage_pct ?? 0,
              decimals: 1,
              suffix: "%",
              caption: "Inspect MFA findings →",
              icon: KeyRound,
              href: `/findings${buildFilterQuery({ category: "mfa" })}`,
            },
            {
              label: "Resolved Findings",
              value: data?.resolved_findings ?? 0,
              decimals: 0,
              suffix: "",
              caption: "View resolved history →",
              icon: CheckCircle2,
              href: `/findings${buildFilterQuery({ status: "resolved" })}`,
            },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <Link
                key={stat.label}
                to={stat.href}
                className="group flex items-start gap-3.5 px-6 py-5 transition-colors hover:bg-brand-blush/25"
              >
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-blush/75 text-brand-burgundy transition-colors group-hover:bg-brand-burgundy group-hover:text-white">
                  <Icon className="h-4 w-4 stroke-[1.75]" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-text-secondary group-hover:text-brand-burgundy">
                    {stat.label}
                  </p>
                  {overviewQuery.isLoading || !data ? (
                    <Skeleton className="mt-2 h-8 w-20" />
                  ) : (
                    <AnimatedCounter
                      value={stat.value}
                      decimals={stat.decimals}
                      suffix={stat.suffix}
                      className="mt-1 block font-serif text-3xl font-semibold tracking-tight text-text-primary leading-none"
                    />
                  )}
                  <p className="mt-1.5 truncate text-[11px] text-text-muted group-hover:text-brand-burgundy">
                    {stat.caption}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </Card>

      {/* Priority Findings Table with Pastel Severity Badges & Expandable Details */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle px-6 py-5">
          <div>
            <h2 className="font-serif text-xl font-semibold text-text-primary">
              Priority Findings
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              Highest context-weighted risks across your filtered cloud footprint. Click any row
              to inspect its five-factor risk breakdown.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["all", "critical", "high", "medium", "low"] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={cn(
                  "rounded-full border px-3 py-1 text-[11px] font-semibold capitalize transition-colors",
                  severityFilter === sev
                    ? "border-brand-burgundy bg-brand-burgundy text-white"
                    : "border-border-subtle bg-bg-primary text-text-secondary hover:border-border-strong hover:text-text-primary",
                )}
              >
                {sev}
              </button>
            ))}
            <Link
              to="/findings"
              className="ml-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-burgundy hover:underline"
            >
              All Findings <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <CardContent className="p-0">
          {overviewQuery.isLoading ? (
            <div className="space-y-3 p-6">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : data && data.priority_findings.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border-subtle bg-bg-primary/55 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  <tr>
                    <th className="py-3.5 pl-6 pr-4">Finding &amp; Policy</th>
                    <th className="py-3.5 px-4">Cloud Resource</th>
                    <th className="py-3.5 px-4">Environment</th>
                    <th className="py-3.5 px-4">Severity</th>
                    <th className="py-3.5 px-4 text-right">Risk Score</th>
                    <th className="py-3.5 pl-2 pr-6 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.priority_findings.map((finding: PriorityFindingItem) => {
                    const isExpanded = expandedFindingId === finding.id;
                    return (
                      <React.Fragment key={finding.id}>
                        <tr
                          onClick={() =>
                            setExpandedFindingId(isExpanded ? null : finding.id)
                          }
                          className={cn(
                            "cursor-pointer transition-colors",
                            isExpanded ? "bg-brand-blush/35" : "hover:bg-bg-primary/70",
                          )}
                        >
                          <td className="py-4 pl-6 pr-4">
                            <p className="font-semibold text-text-primary">{finding.title}</p>
                            <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-text-muted">
                              <span>{finding.policy_code}</span>
                              <span>·</span>
                              <span className="capitalize">{finding.category.replace("_", " ")}</span>
                              {finding.factor_breakdown.missing_data_applied && (
                                <Badge variant="blush">Unknown Telemetry (50/100)</Badge>
                              )}
                            </div>
                          </td>
                          <td
                            className="py-4 px-4"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Link
                              to={`/inventory?resource=${encodeURIComponent(finding.resource_uid)}`}
                              className="group inline-flex items-center gap-2.5 rounded-lg p-1 -ml-1 hover:bg-bg-elevated"
                            >
                              <ProviderIcon provider={finding.provider as CloudProvider} />
                              <div className="min-w-0">
                                <p className="truncate font-medium text-text-primary group-hover:text-brand-burgundy group-hover:underline">
                                  {finding.resource_name}
                                </p>
                                <p className="font-mono text-[11px] text-text-muted">
                                  {finding.resource_uid}
                                </p>
                              </div>
                            </Link>
                          </td>
                          <td className="py-4 px-4">
                            <Badge variant="neutral" className="uppercase">
                              {finding.environment}
                            </Badge>
                          </td>
                          <td className="py-4 px-4">
                            <Badge variant={finding.severity} className="capitalize">
                              {finding.severity}
                            </Badge>
                          </td>
                          <td className="py-4 px-4 text-right">
                            <span className="font-serif text-lg font-semibold text-text-primary">
                              {finding.risk_score.toFixed(1)}
                            </span>
                            <span className="ml-0.5 text-[10px] text-text-muted">/100</span>
                          </td>
                          <td className="py-4 pl-2 pr-6 text-right">
                            <button
                              type="button"
                              aria-label={
                                isExpanded
                                  ? `Collapse details for ${finding.resource_uid}`
                                  : `Expand details for ${finding.resource_uid}`
                              }
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border-subtle bg-bg-card text-text-secondary hover:border-border-strong hover:text-brand-burgundy"
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </td>
                        </tr>

                        {/* Expandable Resource Details & 5-Factor Explainable Risk Breakdown */}
                        <AnimatePresence initial={false}>
                          {isExpanded && (
                            <tr>
                              <td colSpan={6} className="bg-bg-primary/65 px-6 py-5">
                                <motion.div
                                  initial={prefersReducedMotion ? false : { opacity: 0, y: -4 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                                  transition={{ duration: 0.16 }}
                                  className="grid grid-cols-1 gap-6 lg:grid-cols-12"
                                >
                                  <div className="space-y-2.5 lg:col-span-5">
                                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                                      Synthetic Resource Context
                                    </p>
                                    <dl className="grid grid-cols-2 gap-y-2 text-xs">
                                      <dt className="text-text-secondary">Region</dt>
                                      <dd className="font-mono text-text-primary">
                                        {finding.region}
                                      </dd>
                                      <dt className="text-text-secondary">Owner</dt>
                                      <dd className="font-mono text-text-primary truncate">
                                        {finding.owner ?? "Unassigned"}
                                      </dd>
                                      <dt className="text-text-secondary">Criticality</dt>
                                      <dd className="capitalize font-medium text-text-primary">
                                        {finding.business_criticality}
                                      </dd>
                                      <dt className="text-text-secondary">Data Sensitivity</dt>
                                      <dd className="capitalize font-medium text-text-primary">
                                        {finding.data_sensitivity}
                                      </dd>
                                      <dt className="text-text-secondary">Exposure</dt>
                                      <dd className="capitalize font-medium text-text-primary">
                                        {finding.exposure_level}
                                      </dd>
                                      <dt className="text-text-secondary">Est. Effort</dt>
                                      <dd className="font-mono text-text-primary">
                                        {finding.effort_hours}h (simulated)
                                      </dd>
                                    </dl>
                                    <div className="mt-3 rounded-xl border border-border-subtle bg-bg-card p-3">
                                      <p className="text-[11px] font-semibold text-brand-burgundy">
                                        Defensive Remediation Guidance
                                      </p>
                                      <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                                        {finding.remediation_guidance}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="space-y-3 lg:col-span-7">
                                    <ExplainableRiskBreakdown
                                      riskScore={finding.risk_score}
                                      factorBreakdown={finding.factor_breakdown}
                                      whyThisScore={`'${finding.title}' scored ${finding.risk_score.toFixed(1)}/100 based on ${finding.severity} severity on a ${finding.business_criticality}-criticality ${finding.environment} asset with ${finding.data_sensitivity} data and ${finding.exposure_level} exposure.`}
                                    />
                                  </div>
                                </motion.div>
                              </td>
                            </tr>
                          )}
                        </AnimatePresence>
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-6">
              <EmptyState
                title="No open findings match these filters"
                description="Try clearing the severity, environment, or provider filter to view all synthetic findings."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSeverityFilter("all");
                      setEnvironment("all");
                      setProvider("all");
                    }}
                  >
                    Reset Filters
                  </Button>
                }
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Interactive Quick Simulation Modal (Triggered by Burgundy "Run Simulation" CTA) */}
      <Modal
        open={simModalOpen}
        onClose={() => setSimModalOpen(false)}
        size="lg"
        title="Quick What-If Risk Simulation"
        description="Experiment with defensive improvements in memory without modifying the stored synthetic dataset."
      >
        <div className="space-y-5">
          {/* Control Toggles */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {(
              [
                ["enable_encryption", "Enforce Encryption at Rest & Transit"],
                ["enable_mfa", "Enable MFA for Fictional Identities"],
                ["restrict_public_exposure", "Restrict Confidential Public Exposure"],
                ["enable_logging", "Enable Centralized Audit Logging"],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs transition-colors",
                  simControls[key]
                    ? "border-brand-burgundy bg-brand-blush/50 text-brand-burgundy font-semibold"
                    : "border-border-subtle bg-bg-primary text-text-secondary hover:border-border-strong",
                )}
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={simControls[key]}
                  onChange={() => handleToggleSimControl(key)}
                  className="h-4 w-4 accent-brand-burgundy"
                />
              </label>
            ))}
          </div>

          {/* Animated Before vs Simulated Comparison */}
          {simMutation.isPending && !simMutation.data ? (
            <div className="grid grid-cols-2 gap-4">
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-36 w-full" />
            </div>
          ) : simMutation.data ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border-subtle bg-bg-primary p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Current State
                  </p>
                  <p className="mt-2 font-serif text-4xl font-semibold text-text-primary">
                    {simMutation.data.current.posture_score.toFixed(1)}
                    <span className="ml-1 text-base font-normal text-text-muted">/ 100</span>
                  </p>
                  <dl className="mt-3 space-y-1.5 text-xs text-text-secondary">
                    <div className="flex justify-between">
                      <dt>Open Findings</dt>
                      <dd className="font-mono text-text-primary">
                        {simMutation.data.current.open_findings}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Critical Findings</dt>
                      <dd className="font-mono text-[#9F1D35]">
                        {simMutation.data.current.critical_findings}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Encryption Coverage</dt>
                      <dd className="font-mono text-text-primary">
                        {simMutation.data.current.encryption_coverage_pct.toFixed(1)}%
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>MFA Adoption</dt>
                      <dd className="font-mono text-text-primary">
                        {simMutation.data.current.mfa_coverage_pct.toFixed(1)}%
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-xl bg-brand-plum p-4 text-white">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand-blush/80">
                      Simulated State
                    </p>
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-apricot/20 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-apricot">
                      <Sparkles className="h-3 w-3" />+{simMutation.data.posture_gain.toFixed(1)} pts
                    </span>
                  </div>
                  <p className="mt-2 font-serif text-4xl font-semibold text-white">
                    <AnimatedCounter
                      value={simMutation.data.simulated.posture_score}
                      decimals={1}
                    />
                    <span className="ml-1 text-base font-normal text-brand-blush/65">/ 100</span>
                  </p>
                  <dl className="mt-3 space-y-1.5 text-xs text-brand-blush/85">
                    <div className="flex justify-between">
                      <dt>Open Findings</dt>
                      <dd className="font-mono text-white">
                        {simMutation.data.simulated.open_findings}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Critical Findings</dt>
                      <dd className="font-mono text-brand-apricot">
                        {simMutation.data.simulated.critical_findings}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Encryption Coverage</dt>
                      <dd className="font-mono text-white">
                        {simMutation.data.simulated.encryption_coverage_pct.toFixed(1)}%
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>MFA Adoption</dt>
                      <dd className="font-mono text-white">
                        {simMutation.data.simulated.mfa_coverage_pct.toFixed(1)}%
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-elevated/65 px-4 py-3 text-xs">
                <div className="flex flex-wrap gap-4">
                  <span>
                    Affected Assets:{" "}
                    <strong className="font-mono text-text-primary">
                      {simMutation.data.affected_resources}
                    </strong>
                  </span>
                  <span>
                    Est. Effort:{" "}
                    <strong className="font-mono text-text-primary">
                      {simMutation.data.estimated_effort_hours}h
                    </strong>{" "}
                    (simulated)
                  </span>
                </div>
                <Link
                  to="/risk-simulator"
                  onClick={() => setSimModalOpen(false)}
                  className="inline-flex items-center gap-1 font-semibold text-brand-burgundy hover:underline"
                >
                  Open Full Risk Simulator <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <p className="text-[11px] text-text-muted">
                {simMutation.data.non_mutating_notice}
              </p>
            </>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
