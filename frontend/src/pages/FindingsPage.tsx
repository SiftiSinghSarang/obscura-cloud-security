import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  Bar,
  BarChart,
  Cell,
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
  Skeleton,
} from "@/components/ui/primitives";
import { useApp } from "@/context/AppContext";
import { api, type FindingManagementItem, type FindingsQueryParams } from "@/lib/api";
import { cn, formatUtcTimestamp } from "@/lib/utils";

const SEVERITY_CARDS = [
  {
    key: "critical",
    label: "Critical",
    accentBg: "bg-[#FBE3E6]",
    accentText: "text-[#9F1D35]",
    barColor: "#9F1D35",
    caption: "Immediate defensive priority",
  },
  {
    key: "high",
    label: "High",
    accentBg: "bg-[#FDECE0]",
    accentText: "text-[#A84A12]",
    barColor: "#FFAB65",
    caption: "Elevated exposure or control gap",
  },
  {
    key: "medium",
    label: "Medium",
    accentBg: "bg-[#FBF2DA]",
    accentText: "text-[#8B5E0B]",
    barColor: "#E4C067",
    caption: "Scheduled hardening candidate",
  },
  {
    key: "low",
    label: "Low",
    accentBg: "bg-[#F2E8FA]",
    accentText: "text-[#6A2A88]",
    barColor: "#C99AE5",
    caption: "Governance & hygiene baseline",
  },
] as const;

export function FindingsPage() {
  const { selectedScenarioSlug } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const prefersReducedMotion = useReducedMotion();

  const [searchInput, setSearchInput] = useState(searchParams.get("search") ?? "");
  const [provider, setProvider] = useState(searchParams.get("provider") ?? "all");
  const [environment, setEnvironment] = useState(searchParams.get("environment") ?? "all");
  const [severity, setSeverity] = useState(searchParams.get("severity") ?? "all");
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") ?? "open");
  const [category, setCategory] = useState(searchParams.get("category") ?? "all");
  const [resourceUid, setResourceUid] = useState(searchParams.get("resource_uid") ?? "");
  const [policyCode, setPolicyCode] = useState(searchParams.get("policy_code") ?? "");
  const [sortBy, setSortBy] = useState(searchParams.get("sort_by") ?? "risk_score");
  const [sortDir, setSortDir] = useState<"asc" | "desc">(
    searchParams.get("sort_dir") === "asc" ? "asc" : "desc",
  );
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get("page") ?? 1) || 1));
  const [expandedId, setExpandedId] = useState<number | null>(null);

  useEffect(() => {
    const next = new URLSearchParams();
    if (searchInput.trim()) next.set("search", searchInput.trim());
    if (provider !== "all") next.set("provider", provider);
    if (environment !== "all") next.set("environment", environment);
    if (severity !== "all") next.set("severity", severity);
    if (statusFilter !== "open") next.set("status", statusFilter);
    if (category !== "all") next.set("category", category);
    if (resourceUid) next.set("resource_uid", resourceUid);
    if (policyCode) next.set("policy_code", policyCode);
    if (sortBy !== "risk_score") next.set("sort_by", sortBy);
    if (sortDir !== "desc") next.set("sort_dir", sortDir);
    if (page > 1) next.set("page", String(page));
    setSearchParams(next, { replace: true });
  }, [
    searchInput,
    provider,
    environment,
    severity,
    statusFilter,
    category,
    resourceUid,
    policyCode,
    sortBy,
    sortDir,
    page,
    setSearchParams,
  ]);

  useEffect(() => {
    setPage(1);
    setExpandedId(null);
  }, [selectedScenarioSlug]);

  const queryParams: FindingsQueryParams = {
    scenario: selectedScenarioSlug,
    search: searchInput.trim() || undefined,
    provider,
    environment,
    severity,
    status: statusFilter,
    category,
    resource_uid: resourceUid || undefined,
    policy_code: policyCode || undefined,
    sort_by: sortBy,
    sort_dir: sortDir,
    page,
    page_size: 20,
  };

  const findingsQuery = useQuery({
    queryKey: ["findings", queryParams],
    queryFn: () => api.findings(queryParams),
  });

  const data = findingsQuery.data;

  const chartData = SEVERITY_CARDS.map((card) => ({
    key: card.key,
    name: card.label,
    count: data?.severity_counts[card.key] ?? 0,
    color: card.barColor,
  }));

  const resetFilters = () => {
    setSearchInput("");
    setProvider("all");
    setEnvironment("all");
    setSeverity("all");
    setStatusFilter("open");
    setCategory("all");
    setResourceUid("");
    setPolicyCode("");
    setSortBy("risk_score");
    setSortDir("desc");
    setPage(1);
  };

  const hasCustomFilters =
    Boolean(searchInput.trim()) ||
    provider !== "all" ||
    environment !== "all" ||
    severity !== "all" ||
    statusFilter !== "open" ||
    category !== "all" ||
    Boolean(resourceUid) ||
    Boolean(policyCode);

  const handleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(col);
      setSortDir("desc");
    }
    setPage(1);
  };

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
      {/* 4 Interactive Severity Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {SEVERITY_CARDS.map((card) => {
          const count = data?.severity_counts[card.key] ?? 0;
          const active = severity === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                setSeverity((prev) => (prev === card.key ? "all" : card.key));
                setPage(1);
              }}
              className={cn(
                "rounded-xl border p-5 text-left shadow-editorial transition-all",
                active
                  ? "border-brand-burgundy bg-brand-blush/45 shadow-editorial-hover"
                  : "border-border-subtle bg-bg-card hover:border-border-strong",
              )}
            >
              <div className="flex items-center justify-between">
                <span
                  className={cn(
                    "inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                    card.accentBg,
                    card.accentText,
                  )}
                >
                  {card.label}
                </span>
                {active && (
                  <span className="font-mono text-[10px] font-semibold text-brand-burgundy">
                    ACTIVE
                  </span>
                )}
              </div>
              {findingsQuery.isLoading ? (
                <Skeleton className="mt-3 h-9 w-16" />
              ) : (
                <AnimatedCounter
                  value={count}
                  className="mt-3 block font-serif text-4xl font-semibold text-text-primary leading-none"
                />
              )}
              <p className="mt-2 text-[11px] text-text-muted">{card.caption}</p>
            </button>
          );
        })}
      </div>

      {/* Interactive Severity Distribution Chart + Top Policy Categories */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-semibold text-text-primary">
                Severity Distribution
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Select any bar to filter findings by severity level.
              </p>
            </div>
            <Badge variant="blush">{data?.severity_counts.total ?? 0} total in scope</Badge>
          </div>
          <div className="mt-4 h-[190px] w-full">
            {findingsQuery.isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
                >
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#795D70", fontSize: 12 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#93788A", fontSize: 11 }}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(243, 223, 226, 0.35)" }}
                    contentStyle={{
                      backgroundColor: "#3D0C2E",
                      border: "1px solid rgba(201,154,229,0.3)",
                      borderRadius: "12px",
                      color: "#FFFFFF",
                      fontSize: "12px",
                    }}
                  />
                  <Bar
                    dataKey="count"
                    radius={[8, 8, 0, 0]}
                    onClick={(barData) => {
                      const clicked = String(barData?.key ?? "");
                      if (clicked) {
                        setSeverity((prev) => (prev === clicked ? "all" : clicked));
                        setPage(1);
                      }
                    }}
                    className="cursor-pointer"
                  >
                    {chartData.map((entry) => (
                      <Cell
                        key={entry.key}
                        fill={entry.color}
                        fillOpacity={
                          severity === "all" || severity === entry.key ? 1 : 0.35
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="lg:col-span-5 p-6">
          <h2 className="font-serif text-lg font-semibold text-text-primary">
            Findings by Security Domain
          </h2>
          <p className="mt-0.5 text-xs text-text-secondary">
            Click a domain to focus on a specific control family.
          </p>
          <div className="mt-4 space-y-2 max-h-[190px] overflow-y-auto pr-1">
            {data?.category_counts.slice(0, 7).map((item) => {
              const active = category === item.category;
              const pct = Math.round(
                (item.count / Math.max(1, data.severity_counts.total)) * 100,
              );
              return (
                <button
                  key={item.category}
                  type="button"
                  onClick={() => {
                    setCategory((prev) => (prev === item.category ? "all" : item.category));
                    setPage(1);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs transition-colors",
                    active
                      ? "bg-brand-blush/70 font-semibold text-brand-burgundy"
                      : "bg-bg-primary/60 text-text-primary hover:bg-bg-elevated",
                  )}
                >
                  <span className="capitalize">{item.category.replace(/_/g, " ")}</span>
                  <span className="font-mono text-[11px] text-text-secondary">
                    <strong className="text-text-primary">{item.count}</strong> ({pct}%)
                  </span>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Search & Filters */}
      <Card>
        <CardContent className="space-y-3 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[240px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
              <input
                type="text"
                aria-label="Search security findings"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by finding ID, policy code, title, or resource..."
                className="w-full rounded-lg border border-border-subtle bg-bg-primary py-2 pl-9 pr-3 text-xs text-text-primary placeholder:text-text-muted focus:border-brand-burgundy focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter findings by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs font-medium text-text-primary"
            >
              <option value="open">Status: Open</option>
              <option value="resolved">Status: Resolved</option>
              <option value="under_review">Status: Under Review</option>
              <option value="in_progress">Status: In Progress</option>
              <option value="accepted_risk">Status: Accepted Risk</option>
              <option value="all">Status: All</option>
            </select>

            <select
              aria-label="Filter findings by provider"
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs font-medium text-text-primary"
            >
              <option value="all">All Providers</option>
              <option value="aws">AWS</option>
              <option value="azure">Azure</option>
              <option value="gcp">GCP</option>
            </select>

            <select
              aria-label="Filter findings by environment"
              value={environment}
              onChange={(e) => {
                setEnvironment(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs font-medium text-text-primary"
            >
              <option value="all">All Environments</option>
              <option value="prod">Production</option>
              <option value="test">Testing</option>
              <option value="dev">Development</option>
            </select>

            {hasCustomFilters && (
              <Button size="sm" variant="ghost" onClick={resetFilters}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            )}
          </div>

          {(resourceUid || policyCode) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {resourceUid && (
                <Badge variant="blush">
                  Resource: {resourceUid}
                  <button
                    type="button"
                    onClick={() => setResourceUid("")}
                    className="ml-1 font-bold hover:text-brand-plum"
                  >
                    ×
                  </button>
                </Badge>
              )}
              {policyCode && (
                <Badge variant="blush">
                  Policy: {policyCode}
                  <button
                    type="button"
                    onClick={() => setPolicyCode("")}
                    className="ml-1 font-bold hover:text-brand-plum"
                  >
                    ×
                  </button>
                </Badge>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Findings Data Table with Expandable Technical Explanations */}
      <Card>
        {findingsQuery.isError ? (
          <CardContent>
            <ErrorAlert
              title="Unable to load security findings"
              message={
                findingsQuery.error instanceof Error
                  ? findingsQuery.error.message
                  : "Request failed."
              }
              onRetry={() => void findingsQuery.refetch()}
            />
          </CardContent>
        ) : findingsQuery.isLoading ? (
          <CardContent className="space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </CardContent>
        ) : data && data.items.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border-subtle bg-bg-primary/60 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  <tr>
                    <th className="py-3.5 pl-6 pr-3">Finding ID &amp; Policy</th>
                    <th className="py-3.5 px-3">Affected Resource</th>
                    <th className="py-3.5 px-3">
                      <button
                        type="button"
                        onClick={() => handleSort("severity")}
                        className="inline-flex items-center gap-1 hover:text-text-primary"
                      >
                        Severity {renderSortIcon("severity")}
                      </button>
                    </th>
                    <th className="py-3.5 px-3">
                      <button
                        type="button"
                        onClick={() => handleSort("status")}
                        className="inline-flex items-center gap-1 hover:text-text-primary"
                      >
                        Status {renderSortIcon("status")}
                      </button>
                    </th>
                    <th className="py-3.5 px-3">
                      <button
                        type="button"
                        onClick={() => handleSort("detected_at")}
                        className="inline-flex items-center gap-1 hover:text-text-primary"
                      >
                        Detected {renderSortIcon("detected_at")}
                      </button>
                    </th>
                    <th className="py-3.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort("risk_score")}
                        className="inline-flex items-center gap-1 hover:text-text-primary"
                      >
                        Risk Score {renderSortIcon("risk_score")}
                      </button>
                    </th>
                    <th className="py-3.5 pl-2 pr-6 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.items.map((item: FindingManagementItem) => {
                    const isExpanded = expandedId === item.id;
                    return (
                      <React.Fragment key={item.id}>
                        <tr
                          onClick={() => setExpandedId(isExpanded ? null : item.id)}
                          className={cn(
                            "cursor-pointer transition-colors",
                            isExpanded ? "bg-brand-blush/35" : "hover:bg-bg-primary/70",
                          )}
                        >
                          <td className="py-4 pl-6 pr-3">
                            <p className="font-semibold text-text-primary">{item.title}</p>
                            <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-text-muted">
                              <span className="font-semibold text-brand-burgundy">
                                {item.finding_uid}
                              </span>
                              <span>·</span>
                              <span>{item.policy_code}</span>
                              {item.outcome === "unknown" && (
                                <Badge variant="blush">Unknown Telemetry</Badge>
                              )}
                            </div>
                          </td>

                          <td
                            className="py-4 px-3"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Link
                              to={`/inventory?resource=${encodeURIComponent(item.resource_uid)}`}
                              className="group inline-flex items-center gap-2 rounded-lg p-1 -ml-1 hover:bg-bg-elevated"
                            >
                              <ProviderIcon provider={item.provider as CloudProvider} />
                              <div className="min-w-0">
                                <p className="font-medium text-text-primary group-hover:text-brand-burgundy group-hover:underline">
                                  {item.resource_name}
                                </p>
                                <p className="font-mono text-[11px] text-text-muted">
                                  {item.resource_uid} ·{" "}
                                  <span className="uppercase">{item.environment}</span>
                                </p>
                              </div>
                            </Link>
                          </td>

                          <td className="py-4 px-3">
                            <Badge variant={item.severity} className="capitalize">
                              {item.severity}
                            </Badge>
                          </td>

                          <td className="py-4 px-3">
                            <Badge
                              variant={item.status === "resolved" ? "secure" : "neutral"}
                              className="capitalize"
                            >
                              {item.status.replace(/_/g, " ")}
                            </Badge>
                          </td>

                          <td className="py-4 px-3 whitespace-nowrap font-mono text-[11px] text-text-secondary">
                            {formatUtcTimestamp(item.detected_at).slice(0, 10)}
                          </td>

                          <td className="py-4 px-3 text-right">
                            <span className="font-serif text-lg font-semibold text-text-primary">
                              {item.risk_score.toFixed(1)}
                            </span>
                            <span className="ml-0.5 text-[10px] text-text-muted">/100</span>
                          </td>

                          <td className="py-4 pl-2 pr-6 text-right">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              aria-label={`Toggle details for ${item.finding_uid}`}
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

                        {/* Expandable Technical Explanation & Risk Breakdown */}
                        <AnimatePresence initial={false}>
                          {isExpanded && (
                            <tr>
                              <td colSpan={7} className="bg-bg-primary/70 px-6 py-6">
                                <motion.div
                                  initial={prefersReducedMotion ? false : { opacity: 0, y: -4 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                                  transition={{ duration: 0.16 }}
                                  className="grid grid-cols-1 gap-6 lg:grid-cols-12"
                                >
                                  {/* Left 6 cols: Expected vs Actual + Defensive Recommendation */}
                                  <div className="space-y-4 lg:col-span-6">
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                      <div className="rounded-xl border border-[#BEDEC9] bg-[#E8F3EC]/55 p-3.5">
                                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#216944]">
                                          Expected Configuration
                                        </p>
                                        <pre className="mt-1.5 overflow-x-auto font-mono text-[11px] text-text-primary">
                                          {JSON.stringify(item.expected_state, null, 2)}
                                        </pre>
                                      </div>
                                      <div className="rounded-xl border border-[#EDBBC4] bg-[#FBE3E6]/55 p-3.5">
                                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9F1D35]">
                                          Actual Simulated State
                                        </p>
                                        <pre className="mt-1.5 overflow-x-auto font-mono text-[11px] text-text-primary">
                                          {JSON.stringify(item.actual_state, null, 2)}
                                        </pre>
                                      </div>
                                    </div>

                                    <div className="rounded-xl border border-border-subtle bg-bg-card p-4 space-y-2">
                                      <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-burgundy">
                                        Defensive Recommendation
                                      </p>
                                      <p className="text-xs leading-relaxed text-text-primary">
                                        {item.remediation_guidance}
                                      </p>
                                      <p className="text-[11px] text-text-secondary">
                                        Evaluation: {item.evaluation_reason}
                                      </p>
                                      {item.control_refs.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5 pt-1">
                                          {item.control_refs.map((ref) => (
                                            <Badge key={`${ref.framework}-${ref.concept}`} variant="secondary">
                                              {ref.framework}: {ref.concept}
                                            </Badge>
                                          ))}
                                        </div>
                                      )}
                                    </div>

                                    <div className="flex items-center justify-between text-xs">
                                      <span className="font-mono text-[11px] text-text-muted">
                                        Est. simulated effort: {item.effort_hours}h · Region:{" "}
                                        {item.region}
                                      </span>
                                      <Link
                                        to={`/inventory?resource=${encodeURIComponent(
                                          item.resource_uid,
                                        )}`}
                                        className="inline-flex items-center gap-1 font-semibold text-brand-burgundy hover:underline"
                                      >
                                        Inspect Resource <ArrowRight className="h-3.5 w-3.5" />
                                      </Link>
                                    </div>
                                  </div>

                                  {/* Right 6 cols: Visual 5-Factor Risk Breakdown + Why this score? */}
                                  <div className="lg:col-span-6">
                                    <ExplainableRiskBreakdown
                                      riskScore={item.risk_score}
                                      factorBreakdown={item.factor_breakdown}
                                      whyThisScore={item.why_this_score}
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

            {/* Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle px-6 py-4 text-xs text-text-secondary">
              <span>
                Showing{" "}
                <strong className="font-mono text-text-primary">
                  {(data.page - 1) * data.page_size + 1}–
                  {Math.min(data.page * data.page_size, data.total)}
                </strong>{" "}
                of <strong className="font-mono text-text-primary">{data.total}</strong> findings
              </span>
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
              title="No security findings match these filters"
              description="Adjust your severity, status, provider, or search query to inspect synthetic findings."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  Reset Filters
                </Button>
              }
            />
          </CardContent>
        )}
      </Card>
    </div>
  );
}
