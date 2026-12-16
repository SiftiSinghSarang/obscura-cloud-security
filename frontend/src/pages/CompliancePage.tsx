import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  HelpCircle,
  Info,
  Layers,
  MinusCircle,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorAlert,
  Skeleton,
} from "@/components/ui/primitives";
import { useAppContext } from "@/context/AppContext";
import { api, type ComplianceControlItem } from "@/lib/api";
import { cn } from "@/lib/utils";

const FRAMEWORK_ORDER = ["nist_csf_2", "cis_v8", "iso_27001", "soc2", "gdpr", "pipeda"];

const FRAMEWORK_LABELS: Record<string, string> = {
  nist_csf_2: "NIST CSF 2.0",
  cis_v8: "CIS v8",
  iso_27001: "ISO 27001",
  soc2: "SOC 2",
  gdpr: "GDPR",
  pipeda: "PIPEDA",
};

function statusVariant(status: ComplianceControlItem["status"]) {
  if (status === "passed") return "secure" as const;
  if (status === "failed") return "critical" as const;
  if (status === "unknown") return "medium" as const;
  return "neutral" as const;
}

export function CompliancePage() {
  const { selectedScenarioSlug } = useAppContext();
  const [selectedFramework, setSelectedFramework] = useState<string>("nist_csf_2");
  const [activeTab, setActiveTab] = useState<"framework" | "matrix">("framework");
  const [expandedRef, setExpandedRef] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["compliance-overview", selectedScenarioSlug, selectedFramework],
    queryFn: () =>
      api.complianceOverview({
        scenario: selectedScenarioSlug,
        framework: selectedFramework,
      }),
  });

  const activeFw = useMemo(
    () => data?.frameworks.find((fw) => fw.slug === selectedFramework) ?? data?.frameworks[0],
    [data, selectedFramework],
  );

  const filteredControls = useMemo(() => {
    if (!data) return [];
    const needle = searchQuery.trim().toLowerCase();
    return data.controls.filter((ctrl) => {
      if (statusFilter !== "all" && ctrl.status !== statusFilter) return false;
      if (categoryFilter !== "all" && ctrl.category !== categoryFilter) return false;
      if (!needle) return true;
      return (
        ctrl.concept_ref.toLowerCase().includes(needle) ||
        ctrl.title.toLowerCase().includes(needle) ||
        ctrl.category.toLowerCase().includes(needle) ||
        ctrl.mapped_policy_codes.some((c) => c.toLowerCase().includes(needle))
      );
    });
  }, [data, searchQuery, statusFilter, categoryFilter]);

  const filteredMatrix = useMemo(() => {
    if (!data) return [];
    const needle = searchQuery.trim().toLowerCase();
    return data.cross_framework_matrix.filter((row) => {
      if (categoryFilter !== "all" && row.category !== categoryFilter) return false;
      if (!needle) return true;
      return (
        row.category_label.toLowerCase().includes(needle) ||
        row.recommended_action.toLowerCase().includes(needle) ||
        row.related_policies.some((p) => p.toLowerCase().includes(needle))
      );
    });
  }, [data, searchQuery, categoryFilter]);

  const categories = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.all_controls.map((c) => c.category))).sort();
  }, [data]);

  const csvUrl = api.complianceExportCsvUrl({
    scenario: selectedScenarioSlug,
    framework: activeTab === "framework" ? selectedFramework : "all",
  });

  return (
    <div className="space-y-6">
      {/* Action & View Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Compliance views"
          className="inline-flex rounded-xl border border-border-subtle bg-bg-card p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "framework"}
            onClick={() => setActiveTab("framework")}
            className={cn(
              "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
              activeTab === "framework"
                ? "bg-brand-burgundy text-white"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            Framework Coverage
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "matrix"}
            onClick={() => setActiveTab("matrix")}
            className={cn(
              "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
              activeTab === "matrix"
                ? "bg-brand-burgundy text-white"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            Cross-Framework Matrix
          </button>
        </div>
        <a
          href={csvUrl}
          download
          className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-card px-3.5 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-brand-burgundy"
        >
          <Download className="h-3.5 w-3.5 text-brand-burgundy" />
          Export CSV
        </a>
      </div>

      {/* Educational vs Certification Disclaimer */}
      <div className="flex items-start gap-3 rounded-2xl border border-brand-burgundy/25 bg-brand-blush/45 px-4 py-3 text-xs text-text-primary">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-burgundy" />
        <p>
          <span className="font-semibold">Educational Control Mapping — Not Formal Certification:</span>{" "}
          {data?.disclaimer ??
            "OBSCURA maps synthetic policy evaluations to public governance concepts for educational analysis only."}
        </p>
      </div>

      {isError && (
        <ErrorAlert
          message={error instanceof Error ? error.message : "Failed to load compliance data."}
          onRetry={() => void refetch()}
        />
      )}

      {/* 6 Framework Selector Cards */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-36 w-full" />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.frameworks.map((fw) => {
              const isSelected = fw.slug === selectedFramework && activeTab === "framework";
              return (
                <button
                  key={fw.slug}
                  type="button"
                  onClick={() => {
                    setSelectedFramework(fw.slug);
                    setActiveTab("framework");
                    setExpandedRef(null);
                  }}
                  className={cn(
                    "group rounded-2xl border p-5 text-left transition-all",
                    isSelected
                      ? "border-brand-burgundy bg-brand-plum text-white shadow-editorial-hover"
                      : "border-border-subtle bg-bg-card text-text-primary shadow-editorial hover:border-brand-burgundy/50",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p
                        className={cn(
                          "text-[11px] font-semibold uppercase tracking-wider",
                          isSelected ? "text-brand-lavender" : "text-brand-purple",
                        )}
                      >
                        {fw.short_name}
                      </p>
                      <h2 className="mt-0.5 font-serif text-lg font-semibold leading-snug">
                        {fw.name}
                      </h2>
                    </div>
                    <span
                      className={cn(
                        "font-serif text-2xl font-semibold leading-none",
                        isSelected ? "text-brand-apricot" : "text-brand-burgundy",
                      )}
                    >
                      {fw.coverage_pct.toFixed(1)}%
                    </span>
                  </div>

                  {/* Coverage Progress Bar */}
                  <div
                    className={cn(
                      "mt-3.5 h-2 w-full overflow-hidden rounded-full",
                      isSelected ? "bg-white/15" : "bg-brand-blush",
                    )}
                  >
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-500",
                        isSelected ? "bg-brand-apricot" : "bg-brand-burgundy",
                      )}
                      style={{ width: `${Math.min(100, fw.coverage_pct)}%` }}
                    />
                  </div>

                  <div
                    className={cn(
                      "mt-3 flex flex-wrap items-center gap-3 text-[11px] font-mono",
                      isSelected ? "text-brand-blush/90" : "text-text-secondary",
                    )}
                  >
                    <span>{fw.passed_controls} passed</span>
                    <span>{fw.failed_controls} failed</span>
                    <span>{fw.unknown_controls} unknown</span>
                    <span>{fw.not_applicable_controls} N/A</span>
                  </div>
                </button>
              );
            })}
          </div>

          {activeTab === "framework" && activeFw && (
            <>
              {/* Active Framework Summary + Historical Coverage Trend */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <Card className="lg:col-span-1">
                  <CardHeader>
                    <div>
                      <CardTitle>{activeFw.short_name} Summary</CardTitle>
                      <CardDescription>{activeFw.authority}</CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-xs leading-relaxed text-text-secondary">
                      {activeFw.scope_note}
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-border-subtle bg-bg-primary p-3">
                        <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                          Passed
                        </div>
                        <p className="mt-1 font-serif text-2xl font-semibold text-text-primary">
                          {activeFw.passed_controls}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-bg-primary p-3">
                        <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                          <XCircle className="h-3.5 w-3.5 text-[#9F1D35]" />
                          Failed
                        </div>
                        <p className="mt-1 font-serif text-2xl font-semibold text-[#9F1D35]">
                          {activeFw.failed_controls}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-bg-primary p-3">
                        <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                          <HelpCircle className="h-3.5 w-3.5 text-amber-700" />
                          Unknown
                        </div>
                        <p className="mt-1 font-serif text-2xl font-semibold text-text-primary">
                          {activeFw.unknown_controls}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-bg-primary p-3">
                        <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                          <MinusCircle className="h-3.5 w-3.5 text-text-muted" />
                          Not Applicable
                        </div>
                        <p className="mt-1 font-serif text-2xl font-semibold text-text-primary">
                          {activeFw.not_applicable_controls}
                        </p>
                      </div>
                    </div>
                    <a
                      href={activeFw.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-burgundy hover:underline"
                    >
                      Authoritative Public Reference
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-2">
                  <CardHeader>
                    <div>
                      <CardTitle>90-Day Simulated Control Coverage Trend</CardTitle>
                      <CardDescription>
                        Historical coverage trajectory for {activeFw.name} anchored to stored
                        posture history snapshots.
                      </CardDescription>
                    </div>
                    <Badge variant="neutral">{activeFw.coverage_pct.toFixed(1)}% current</Badge>
                  </CardHeader>
                  <CardContent>
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={activeFw.historical_trend}>
                          <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
                          <XAxis
                            dataKey="date"
                            tick={{ fill: "#795D70", fontSize: 11 }}
                            tickFormatter={(v: string) => v.slice(5)}
                          />
                          <YAxis
                            domain={[0, 100]}
                            tick={{ fill: "#795D70", fontSize: 11 }}
                            tickFormatter={(v: number) => `${v}%`}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#FFFAF8",
                              border: "1px solid #E5CED7",
                              borderRadius: "12px",
                              fontSize: "12px",
                            }}
                          />
                          <Line
                            type="monotone"
                            dataKey="coverage_pct"
                            name="Coverage %"
                            stroke="#501B3D"
                            strokeWidth={2.5}
                            dot={{ r: 3, fill: "#FFAB65", stroke: "#501B3D" }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Filter Bar + Control List */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>{activeFw.name} — Mapped Control Concepts</CardTitle>
                    <CardDescription>
                      Click any control to inspect supporting synthetic evidence, affected cloud
                      assets, and defensive recommendations.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-text-muted" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search controls or policies..."
                        className="rounded-xl border border-border-subtle bg-bg-primary py-1.5 pl-8 pr-3 text-xs text-text-primary placeholder:text-text-muted focus:border-brand-burgundy focus:outline-none"
                      />
                    </div>
                    <select
                      aria-label="Filter by status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="rounded-xl border border-border-subtle bg-bg-primary px-3 py-1.5 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
                    >
                      <option value="all">All statuses</option>
                      <option value="passed">Passed</option>
                      <option value="failed">Failed</option>
                      <option value="unknown">Unknown</option>
                      <option value="not_applicable">Not Applicable</option>
                    </select>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {filteredControls.length === 0 ? (
                    <EmptyState
                      title="No matching controls"
                      description="Clear your search query or status filter to inspect all controls for this framework."
                    />
                  ) : (
                    filteredControls.map((ctrl) => {
                      const isExpanded = expandedRef === `${ctrl.framework}:${ctrl.concept_ref}`;
                      return (
                        <div
                          key={`${ctrl.framework}:${ctrl.concept_ref}`}
                          className="rounded-2xl border border-border-subtle bg-bg-primary/55 transition-colors hover:border-border-strong"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedRef(
                                isExpanded ? null : `${ctrl.framework}:${ctrl.concept_ref}`,
                              )
                            }
                            className="flex w-full items-center justify-between gap-4 p-4 text-left"
                          >
                            <div className="flex items-start gap-3">
                              {isExpanded ? (
                                <ChevronDown className="mt-0.5 h-4 w-4 text-brand-burgundy" />
                              ) : (
                                <ChevronRight className="mt-0.5 h-4 w-4 text-text-muted" />
                              )}
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs font-semibold text-brand-burgundy">
                                    {ctrl.concept_ref}
                                  </span>
                                  <h3 className="text-sm font-semibold text-text-primary">
                                    {ctrl.title}
                                  </h3>
                                  <Badge variant={statusVariant(ctrl.status)}>
                                    {ctrl.status.replace("_", " ")}
                                  </Badge>
                                </div>
                                <p className="mt-1 text-xs text-text-secondary">
                                  {ctrl.description}
                                </p>
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="font-serif text-xl font-semibold text-brand-burgundy">
                                {ctrl.coverage_pct.toFixed(1)}%
                              </p>
                              <p className="font-mono text-[11px] text-text-muted">
                                {ctrl.counts.passed}/{ctrl.counts.applicable_total} checks
                              </p>
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="border-t border-border-subtle bg-bg-card p-4 space-y-4 rounded-b-2xl">
                              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="rounded-xl border border-border-subtle bg-bg-primary/70 p-3.5">
                                  <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-purple">
                                    Recommended Defensive Improvement
                                  </p>
                                  <p className="mt-1.5 text-xs leading-relaxed text-text-primary">
                                    {ctrl.recommendation}
                                  </p>
                                  <div className="mt-3 flex flex-wrap gap-1.5">
                                    {ctrl.mapped_policy_codes.map((code) => (
                                      <Badge key={code} variant="neutral">
                                        {code}
                                      </Badge>
                                    ))}
                                  </div>
                                </div>

                                <div className="rounded-xl border border-border-subtle bg-bg-primary/70 p-3.5">
                                  <div className="flex items-center justify-between">
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-purple">
                                      Affected Synthetic Assets ({ctrl.affected_resource_count})
                                    </p>
                                    <a
                                      href={ctrl.source_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-burgundy hover:underline"
                                    >
                                      Source <ExternalLink className="h-3 w-3" />
                                    </a>
                                  </div>
                                  {ctrl.affected_resources.length > 0 ? (
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                      {ctrl.affected_resources.map((res) => (
                                        <Link
                                          key={`${res.resource_uid}-${res.policy_code}`}
                                          to={`/inventory?resource=${encodeURIComponent(res.resource_uid)}`}
                                          className="rounded-lg border border-border-subtle bg-bg-card px-2 py-1 font-mono text-[11px] text-brand-burgundy hover:border-brand-burgundy"
                                        >
                                          {res.resource_uid}
                                        </Link>
                                      ))}
                                    </div>
                                  ) : (
                                    <p className="mt-2 text-xs text-emerald-700">
                                      All applicable synthetic resources currently satisfy mapped
                                      policies.
                                    </p>
                                  )}
                                </div>
                              </div>

                              {/* Supporting Synthetic Evidence */}
                              <div>
                                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                                  Supporting Synthetic Policy Evidence (Sample)
                                </p>
                                <div className="overflow-x-auto rounded-xl border border-border-subtle">
                                  <table className="w-full text-left text-xs">
                                    <thead className="bg-bg-primary text-[10.5px] uppercase tracking-wider text-text-muted">
                                      <tr>
                                        <th className="px-3 py-2">Policy</th>
                                        <th className="px-3 py-2">Resource</th>
                                        <th className="px-3 py-2">Outcome</th>
                                        <th className="px-3 py-2">Evaluation Reason</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-subtle">
                                      {ctrl.supporting_evidence.map((ev, idx) => (
                                        <tr key={idx}>
                                          <td className="px-3 py-2 font-mono text-[11px] text-brand-purple">
                                            {ev.policy_code}
                                          </td>
                                          <td className="px-3 py-2 font-mono text-[11px]">
                                            {ev.resource_uid}
                                          </td>
                                          <td className="px-3 py-2">
                                            <Badge
                                              variant={
                                                ev.outcome === "pass"
                                                  ? "secure"
                                                  : ev.outcome === "fail"
                                                    ? "critical"
                                                    : "medium"
                                              }
                                            >
                                              {ev.outcome}
                                            </Badge>
                                          </td>
                                          <td className="px-3 py-2 text-text-secondary">
                                            {ev.reason}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </>
          )}

          {/* Cross-Framework Control Mapping Matrix */}
          {activeTab === "matrix" && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-brand-burgundy" />
                    Interactive Cross-Framework Control Mapping Matrix
                  </CardTitle>
                  <CardDescription>
                    Observe how remediating a single defensive security domain lifts coverage
                    across multiple governance frameworks simultaneously.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-text-muted" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter domain or policy..."
                      className="rounded-xl border border-border-subtle bg-bg-primary py-1.5 pl-8 pr-3 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
                    />
                  </div>
                  <select
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="rounded-xl border border-border-subtle bg-bg-primary px-3 py-1.5 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
                  >
                    <option value="all">All control categories</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border-subtle text-[10.5px] uppercase tracking-wider text-text-muted">
                      <tr>
                        <th className="py-3 pr-3">Control Category</th>
                        {FRAMEWORK_ORDER.map((fw) => (
                          <th key={fw} className="px-2 py-3 text-center">
                            {FRAMEWORK_LABELS[fw]}
                          </th>
                        ))}
                        <th className="px-2 py-3 text-right">Affected</th>
                        <th className="py-3 pl-3">Recommended Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {filteredMatrix.map((row) => (
                        <tr key={row.category} className="hover:bg-bg-primary/60">
                          <td className="py-3 pr-3 align-top">
                            <p className="font-semibold text-text-primary">{row.category_label}</p>
                            <p className="mt-0.5 font-mono text-[10.5px] text-brand-purple">
                              {row.frameworks_supported_count} of 6 frameworks
                            </p>
                            <p className="mt-1 font-mono text-[10px] text-text-muted">
                              {row.related_policies.join(", ")}
                            </p>
                          </td>
                          {FRAMEWORK_ORDER.map((fwSlug) => {
                            const refs = row.frameworks[fwSlug] ?? [];
                            return (
                              <td key={fwSlug} className="px-2 py-3 text-center align-top">
                                {refs.length > 0 ? (
                                  <div className="flex flex-col items-center gap-1">
                                    {refs.map((r) => (
                                      <span
                                        key={r.concept_ref}
                                        title={`${r.title} (${r.coverage_pct}%)`}
                                        className={cn(
                                          "inline-flex items-center rounded-lg px-2 py-0.5 font-mono text-[10.5px] font-semibold",
                                          r.status === "passed"
                                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                            : "bg-brand-blush/80 text-brand-burgundy border border-brand-burgundy/25",
                                        )}
                                      >
                                        {r.concept_ref}
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-text-muted">—</span>
                                )}
                              </td>
                            );
                          })}
                          <td className="px-2 py-3 text-right align-top font-mono font-semibold text-text-primary">
                            {row.affected_resources}
                          </td>
                          <td className="py-3 pl-3 align-top text-text-secondary max-w-xs">
                            {row.recommended_action}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3 text-xs text-text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-brand-burgundy" />
                    Green cells indicate ≥90% mapped check pass rate with 0 critical failures;
                    burgundy cells indicate active remediation gaps.
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setSearchQuery("");
                      setCategoryFilter("all");
                    }}
                  >
                    Reset Filters
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </>
      ) : null}
    </div>
  );
}
