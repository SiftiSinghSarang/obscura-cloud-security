import { useEffect, useState } from "react";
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
  Briefcase,
  Calculator,
  CheckCircle2,
  Download,
  FileText,
  GitBranch,
  Scale,
  ShieldAlert,
  Sliders,
  XCircle,
} from "lucide-react";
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
import {
  api,
  type DrOptimizerResponse,
  type FinancialLossResponse,
  type QuantitativeRiskResponse,
} from "@/lib/api";

type BiaTab = "bia" | "financial" | "quantitative" | "bcp" | "optimizer";

function heatColor(score: number) {
  if (score >= 85) return "bg-[#FBE3E6] text-[#9F1D35] border-[#EDBBC4]";
  if (score >= 65) return "bg-[#FDECE0] text-[#A84A12] border-[#F7CCA9]";
  if (score >= 40) return "bg-[#FBF2DA] text-[#8B5E0B] border-[#ECD69B]";
  return "bg-[#E8F3EC] text-[#216944] border-[#BEDEC9]";
}

export function BusinessImpactAnalysisPage() {
  const { selectedScenarioSlug } = useApp();
  const [tab, setTab] = useState<BiaTab>("bia");
  const [selectedServiceUid, setSelectedServiceUid] = useState<string>("SVC-IDM-004");
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  // Financial Loss Calculator inputs (CAD)
  const [finInputs, setFinInputs] = useState({
    avg_hourly_revenue_cad: 48000,
    revenue_affected_pct: 75,
    affected_employees: 120,
    avg_hourly_employee_cost_cad: 68,
    productivity_loss_pct: 60,
    downtime_hours: 4,
    recovery_expenses_cad: 18500,
    contractual_penalties_cad: 12000,
    lost_data_recovery_cad: 9500,
    revenue_staff_overlap_pct: 25,
  });
  const [finResult, setFinResult] = useState<FinancialLossResponse | null>(null);

  // Quantitative Risk inputs (SLE / ALE / ROSI)
  const [qInputs, setQInputs] = useState({
    asset_value_cad: 1250000,
    exposure_factor: 0.35,
    aro_before: 0.45,
    exposure_factor_after: 0.18,
    aro_after: 0.2,
    annual_control_cost_cad: 65000,
  });
  const [qResult, setQResult] = useState<QuantitativeRiskResponse | null>(null);

  // DR Strategy Optimizer inputs
  const [optInputs, setOptInputs] = useState({
    monthly_budget_cad: 120000,
    max_downtime_minutes: 60,
    max_data_loss_minutes: 25,
    business_criticality: "critical" as "critical" | "high" | "medium" | "low",
    min_availability_pct: 99.9,
  });
  const [optResult, setOptResult] = useState<DrOptimizerResponse | null>(null);

  const biaQuery = useQuery({
    queryKey: ["resilience-bia", selectedScenarioSlug],
    queryFn: () => api.resilienceBia(selectedScenarioSlug),
  });

  const bcpQuery = useQuery({
    queryKey: ["resilience-bcp", selectedScenarioSlug],
    queryFn: () => api.resilienceBcp(selectedScenarioSlug),
  });

  const finMutation = useMutation({
    mutationFn: () =>
      api.calculateFinancialLoss({
        scenario: selectedScenarioSlug,
        ...finInputs,
      }),
    onSuccess: (res) => setFinResult(res),
  });

  const qMutation = useMutation({
    mutationFn: () => api.calculateQuantitativeRisk(qInputs),
    onSuccess: (res) => setQResult(res),
  });

  const optMutation = useMutation({
    mutationFn: () =>
      api.optimizeDrStrategy({
        scenario: selectedScenarioSlug,
        ...optInputs,
      }),
    onSuccess: (res) => setOptResult(res),
  });

  useEffect(() => {
    api
      .calculateFinancialLoss({ scenario: selectedScenarioSlug, ...finInputs })
      .then(setFinResult)
      .catch(() => undefined);
    api
      .calculateQuantitativeRisk(qInputs)
      .then(setQResult)
      .catch(() => undefined);
    api
      .optimizeDrStrategy({ scenario: selectedScenarioSlug, ...optInputs })
      .then(setOptResult)
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedScenarioSlug]);

  if (biaQuery.isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (biaQuery.isError || !biaQuery.data) {
    return (
      <ErrorAlert
        message={
          biaQuery.error instanceof Error
            ? biaQuery.error.message
            : "Failed to load Business Impact Analysis."
        }
        onRetry={() => void biaQuery.refetch()}
      />
    );
  }

  const bia = biaQuery.data;
  const selectedSvc =
    bia.services.find((s) => s.service_uid === selectedServiceUid) ?? bia.services[0];

  return (
    <div className="space-y-6">
      {/* Hypothetical Financial Disclaimer */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-burgundy/25 bg-brand-blush/45 px-4 py-3 text-xs text-text-primary">
        <div className="flex items-center gap-2">
          <Briefcase className="h-4 w-4 text-brand-burgundy shrink-0" />
          <span>{bia.disclaimer}</span>
        </div>
        <a
          href={api.reportDownloadUrl("business_impact_analysis", "pdf", selectedScenarioSlug)}
          className="inline-flex items-center gap-1.5 font-semibold text-brand-burgundy hover:underline"
        >
          <Download className="h-3.5 w-3.5" />
          Download BIA PDF
        </a>
      </div>

      {/* Module Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border-subtle pb-3">
        {(
          [
            { id: "bia", label: "Business Impact Analysis", icon: Briefcase },
            { id: "financial", label: "Financial Loss Calculator (CAD)", icon: Calculator },
            { id: "quantitative", label: "Quantitative Risk (SLE / ALE / ROSI)", icon: Scale },
            { id: "bcp", label: "Business Continuity Plan", icon: FileText },
            { id: "optimizer", label: "DR Strategy Optimizer", icon: Sliders },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "bg-brand-burgundy text-white shadow-sm"
                  : "border border-border-subtle bg-bg-card text-text-secondary hover:text-text-primary"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* TAB 1: BUSINESS IMPACT ANALYSIS (4 TIERS, HEATMAP, BLAST RADIUS)    */}
      {/* =================================================================== */}
      {tab === "bia" && (
        <div className="space-y-6">
          {/* 4-Tier Classification Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {bia.tiers.map((tier) => (
              <Card key={tier.key} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-brand-purple">
                    {tier.short_label} · MTPD {tier.target_mtpd_range}
                  </span>
                  <Badge variant="accent">{tier.service_count} svc</Badge>
                </div>
                <p className="mt-1 font-serif text-base font-semibold text-text-primary">
                  {tier.label.split(": ")[1]}
                </p>
                <p className="mt-1 text-[11px] text-text-secondary">{tier.description}</p>
              </Card>
            ))}
          </div>

          {/* Interactive Business Criticality Heatmap + Service Outage Blast Radius */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <div>
                  <CardTitle>Interactive Business Criticality Heatmap</CardTitle>
                  <CardDescription>
                    Click any service row to visualize downstream dependent operations affected during a simulated outage.
                  </CardDescription>
                </div>
                <Badge variant="blush">
                  Total CAD ${bia.summary.total_hourly_revenue_exposure_cad.toLocaleString()}/hr
                </Badge>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-bg-elevated text-[11px] text-text-secondary">
                    <tr>
                      <th className="px-3 py-2">Business Service</th>
                      <th className="px-2.5 py-2 text-center">Operational</th>
                      <th className="px-2.5 py-2 text-center">Financial</th>
                      <th className="px-2.5 py-2 text-center">Reputational</th>
                      <th className="px-2.5 py-2 text-center">Customer</th>
                      <th className="px-3 py-2 text-right">CAD / hr</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {bia.services.map((svc) => {
                      const isSel = selectedSvc?.service_uid === svc.service_uid;
                      return (
                        <tr
                          key={svc.service_uid}
                          onClick={() => setSelectedServiceUid(svc.service_uid)}
                          className={`cursor-pointer transition-colors ${
                            isSel ? "bg-brand-blush/55" : "hover:bg-bg-elevated/50"
                          }`}
                        >
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-text-primary">{svc.name}</p>
                            <p className="font-mono text-[10px] text-text-muted">
                              {svc.tier_label} · MTPD {svc.mtpd_minutes}m · RTO {svc.target_rto_minutes}m / RPO {svc.target_rpo_minutes}m
                            </p>
                          </td>
                          {(
                            [
                              svc.operational_impact,
                              svc.financial_impact,
                              svc.reputational_impact,
                              svc.customer_impact,
                            ] as const
                          ).map((val, idx) => (
                            <td key={idx} className="px-2 py-2 text-center">
                              <span
                                className={`inline-block w-11 rounded-md border py-1 font-mono text-[11px] font-semibold ${heatColor(val)}`}
                              >
                                {val}
                              </span>
                            </td>
                          ))}
                          <td className="px-3 py-2.5 text-right font-mono font-semibold text-brand-burgundy">
                            ${svc.hourly_revenue_exposure_cad.toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            {/* Outage Blast Radius Panel */}
            {selectedSvc && (
              <Card className="border-brand-burgundy/25">
                <CardHeader>
                  <div>
                    <CardTitle className="flex items-center gap-1.5">
                      <GitBranch className="h-4 w-4 text-brand-burgundy" />
                      Outage Blast Radius
                    </CardTitle>
                    <CardDescription>
                      If <strong>{selectedSvc.name}</strong> fails, these business operations cascade:
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  <div className="rounded-xl bg-brand-plum p-4 text-white">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-brand-apricot">
                      {selectedSvc.tier_label} · Priority P{selectedSvc.recovery_priority}
                    </p>
                    <p className="mt-1 font-serif text-lg font-semibold">{selectedSvc.name}</p>
                    <p className="mt-1 text-[11px] text-brand-blush/90">{selectedSvc.description}</p>
                    <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-[10.5px]">
                      <div className="rounded bg-white/10 p-2">
                        CAD ${selectedSvc.hourly_revenue_exposure_cad.toLocaleString()}/hr
                      </div>
                      <div className="rounded bg-white/10 p-2">
                        {selectedSvc.affected_customers_per_hour.toLocaleString()} users/hr
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="font-semibold text-text-primary mb-2">
                      Affected Dependent Operations ({selectedSvc.downstream_impacted_services.length})
                    </p>
                    {selectedSvc.downstream_impacted_services.length > 0 ? (
                      <div className="space-y-2">
                        {selectedSvc.downstream_impacted_services.map((dep) => (
                          <div
                            key={dep.service_uid}
                            className="flex items-center justify-between rounded-lg border border-[#EDBBC4] bg-[#FBE3E6]/45 px-3 py-2"
                          >
                            <div>
                              <p className="font-semibold text-text-primary">{dep.name}</p>
                              <p className="text-[10.5px] text-text-secondary">
                                {dep.department} · Hop {dep.hop_distance}
                              </p>
                            </div>
                            <Badge variant="critical">{dep.impact_type}</Badge>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-lg border border-border-subtle bg-bg-primary p-3 text-text-muted">
                        Leaf operation — no downstream business services depend directly on this service.
                      </p>
                    )}
                  </div>

                  <div className="border-t border-border-subtle pt-3 font-mono text-[11px] text-text-secondary">
                    <p>Linked Synthetic Cloud Assets: {selectedSvc.linked_resource_uids.length}</p>
                    <p>
                      Upstream Dependencies:{" "}
                      {selectedSvc.upstream_dependencies.length > 0
                        ? selectedSvc.upstream_dependencies.join(", ")
                        : "None (Root Tier)"}
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: FINANCIAL LOSS CALCULATOR (CAD, DOUBLE-COUNTING PREVENTION)  */}
      {/* =================================================================== */}
      {tab === "financial" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Interactive Cost-of-Downtime Calculator (CAD)</CardTitle>
                <CardDescription>
                  Hypothetical CAD financial impact model explicitly deduplicating revenue-generating staff overlap to prevent double-counting.
                </CardDescription>
              </div>
              <Button variant="primary" onClick={() => finMutation.mutate()} disabled={finMutation.isPending}>
                <Calculator className="h-3.5 w-3.5" />
                Recalculate Impact (CAD)
              </Button>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5 text-xs">
              {(
                [
                  ["avg_hourly_revenue_cad", "Avg Hourly Revenue (CAD)"],
                  ["revenue_affected_pct", "% Revenue Affected"],
                  ["affected_employees", "Affected Employees"],
                  ["avg_hourly_employee_cost_cad", "Avg Employee Cost (CAD/hr)"],
                  ["productivity_loss_pct", "Productivity Loss %"],
                  ["downtime_hours", "Downtime Duration (hrs)"],
                  ["recovery_expenses_cad", "Recovery Expenses (CAD)"],
                  ["contractual_penalties_cad", "Contractual Penalties (CAD)"],
                  ["lost_data_recovery_cad", "Lost Data Recovery (CAD)"],
                  ["revenue_staff_overlap_pct", "Rev/Labor Overlap Guard %"],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label htmlFor={`fin-${field}`} className="block text-[11px] font-medium text-text-secondary">
                    {label}
                  </label>
                  <input
                    id={`fin-${field}`}
                    type="number"
                    min={0}
                    value={finInputs[field]}
                    onChange={(e) =>
                      setFinInputs((prev) => ({ ...prev, [field]: Number(e.target.value) }))
                    }
                    className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          {finResult && (
            <>
              <div className="rounded-xl border border-[#BEDEC9] bg-[#E8F3EC]/70 px-4 py-3 text-xs text-[#216944] font-medium">
                Double-Counting Prevention: {finResult.double_counting_guard}
              </div>

              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                {[
                  { label: "Estimated Revenue Loss", val: finResult.results.revenue_loss_cad },
                  { label: "Net Productivity Loss", val: finResult.results.productivity_loss_cad },
                  { label: "Direct Recovery & Penalties", val: finResult.results.direct_recovery_expenditure_cad },
                  { label: "Total Business Impact", val: finResult.results.total_business_impact_cad, highlight: true },
                  { label: "Cost per Minute", val: finResult.results.cost_per_minute_cad },
                ].map((k) => (
                  <Card
                    key={k.label}
                    className={`p-4 ${k.highlight ? "bg-brand-plum text-white border-brand-plum" : ""}`}
                  >
                    <p className={`text-[11px] ${k.highlight ? "text-brand-blush" : "text-text-secondary"}`}>
                      {k.label}
                    </p>
                    <p className="mt-1 font-serif text-xl font-bold">
                      CAD ${k.val.toLocaleString()}
                    </p>
                  </Card>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>Downtime Cost by Outage Duration (CAD)</CardTitle>
                      <CardDescription>1-hour through 48-hour simulated business disruption curve.</CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={finResult.duration_comparison}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                        <XAxis dataKey="duration_label" tick={{ fontSize: 11, fill: "#795D70" }} />
                        <YAxis tick={{ fontSize: 11, fill: "#795D70" }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="revenue_loss_cad" name="Revenue Loss" stackId="a" fill="#501B3D" />
                        <Bar dataKey="productivity_loss_cad" name="Net Productivity" stackId="a" fill="#C99AE5" />
                        <Bar dataKey="direct_recovery_cad" name="Direct Recovery" stackId="a" fill="#FFAB65" />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>Financial Impact Across 6 DR Strategies (CAD)</CardTitle>
                      <CardDescription>Incident downtime cost vs. monthly standby infrastructure cost.</CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={finResult.strategy_comparison}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                        <XAxis dataKey="strategy_name" tick={{ fontSize: 10.5, fill: "#795D70" }} />
                        <YAxis tick={{ fontSize: 11, fill: "#795D70" }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="total_impact_cad" name="Incident Impact (CAD)" fill="#9F1D35" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="monthly_dr_cost_cad" name="Monthly DR Infra (CAD)" fill="#7B2465" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: QUANTITATIVE RISK ANALYSIS (SLE, ALE, ROSI)                  */}
      {/* =================================================================== */}
      {tab === "quantitative" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Quantitative Risk Calculator — SLE, ALE &amp; ROSI (CAD)</CardTitle>
                <CardDescription>
                  SLE = Asset Value × Exposure Factor · ALE = SLE × ARO · Handles zero-cost controls cleanly.
                </CardDescription>
              </div>
              <Button variant="primary" onClick={() => qMutation.mutate()} disabled={qMutation.isPending}>
                <Scale className="h-3.5 w-3.5" />
                Calculate SLE / ALE / ROSI
              </Button>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6 text-xs">
              {(
                [
                  ["asset_value_cad", "Asset Value (CAD)", 10000],
                  ["exposure_factor", "Exposure Factor (0-1)", 0.05],
                  ["aro_before", "ARO Before (/yr)", 0.05],
                  ["exposure_factor_after", "EF After Control", 0.05],
                  ["aro_after", "ARO After (/yr)", 0.05],
                  ["annual_control_cost_cad", "Annual Control Cost (CAD)", 5000],
                ] as const
              ).map(([field, label, step]) => (
                <div key={field}>
                  <label htmlFor={`q-${field}`} className="block text-[11px] font-medium text-text-secondary">
                    {label}
                  </label>
                  <input
                    id={`q-${field}`}
                    type="number"
                    min={0}
                    step={step}
                    value={qInputs[field]}
                    onChange={(e) =>
                      setQInputs((prev) => ({ ...prev, [field]: Number(e.target.value) }))
                    }
                    className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          {qResult && (
            <>
              {qResult.warnings.length > 0 && (
                <div className="rounded-xl border border-[#ECD69B] bg-[#FBF2DA] px-4 py-3 text-xs text-[#8B5E0B] space-y-1">
                  {qResult.warnings.map((w) => (
                    <p key={w}>{w}</p>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                <Card className="p-4">
                  <p className="text-[11px] text-text-secondary">SLE Before</p>
                  <p className="mt-1 font-serif text-xl font-bold text-text-primary">
                    CAD ${qResult.before.sle_cad.toLocaleString()}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-[11px] text-text-secondary">ALE Before / After</p>
                  <p className="mt-1 font-serif text-lg font-bold text-brand-burgundy">
                    ${qResult.before.ale_cad.toLocaleString()} → ${qResult.after.ale_cad.toLocaleString()}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-[11px] text-text-secondary">Annualized Loss Reduction</p>
                  <p className="mt-1 font-serif text-xl font-bold text-[#216944]">
                    CAD ${qResult.comparison.annualized_loss_reduction_cad.toLocaleString()}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-[11px] text-text-secondary">Net Annual Benefit</p>
                  <p className="mt-1 font-serif text-xl font-bold text-brand-burgundy">
                    CAD ${qResult.comparison.net_annual_benefit_cad.toLocaleString()}
                  </p>
                </Card>
                <Card className="p-4 bg-brand-plum text-white border-brand-plum">
                  <p className="text-[11px] text-brand-blush">Return on Security Investment (ROSI)</p>
                  <p className="mt-1 font-serif text-xl font-bold text-brand-apricot">
                    {qResult.comparison.rosi_display}
                  </p>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>ARO Sensitivity Analysis (0.5× to 2.0× Threat Frequency)</CardTitle>
                    <CardDescription>{qResult.formulas.rosi}</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={qResult.sensitivity}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                      <XAxis dataKey="aro_multiplier" tick={{ fontSize: 11, fill: "#795D70" }} />
                      <YAxis tick={{ fontSize: 11, fill: "#795D70" }} />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="ale_before_cad" name="ALE Before (CAD)" stroke="#9F1D35" strokeWidth={2.5} />
                      <Line type="monotone" dataKey="ale_after_cad" name="ALE After (CAD)" stroke="#216944" strokeWidth={2.5} />
                      <Line type="monotone" dataKey="net_benefit_cad" name="Net Benefit (CAD)" stroke="#FFAB65" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: BUSINESS CONTINUITY PLAN (BCP) BUILDER & PDF DOWNLOAD        */}
      {/* =================================================================== */}
      {tab === "bcp" && bcpQuery.data && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-brand-plum p-6 text-white shadow-plum">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-widest text-brand-apricot">
                {bcpQuery.data.plan_version}
              </span>
              <h2 className="mt-1 font-serif text-2xl font-semibold">
                {bcpQuery.data.scenario_name} — Business Continuity Plan
              </h2>
              <p className="mt-1 text-xs text-brand-blush/90">
                Complete synthetic continuity governance covering fictional response teams, escalations, backup mandates, and recovery checklists.
              </p>
            </div>
            <a
              href={api.reportDownloadUrl("business_continuity_plan", "pdf", selectedScenarioSlug)}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-apricot px-4 py-2.5 text-xs font-semibold text-brand-plum shadow-sm hover:opacity-90"
            >
              <Download className="h-4 w-4" />
              Download Business Continuity Plan PDF
            </a>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Fictional Response Team Responsibilities</CardTitle>
                  <CardDescription>Primary leads and designated backups for continuity events.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {bcpQuery.data.response_team.map((m) => (
                  <div key={m.role} className="rounded-xl border border-border-subtle bg-bg-primary p-3">
                    <p className="font-semibold text-brand-burgundy">{m.role}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-text-primary">
                      Lead: {m.lead} · Backup: {m.backup}
                    </p>
                    <p className="mt-1 text-text-secondary">{m.responsibilities}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Escalation Matrix &amp; Communications</CardTitle>
                  <CardDescription>Structured escalation triggers and stakeholder updates.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="space-y-2">
                  {bcpQuery.data.escalation_procedures.map((e) => (
                    <div key={e.level} className="flex items-center justify-between rounded-lg border border-border-subtle bg-bg-primary px-3 py-2">
                      <div>
                        <span className="font-mono font-semibold text-brand-burgundy">{e.level}</span>
                        <span className="ml-2 text-text-secondary">{e.trigger}</span>
                      </div>
                      <Badge variant="blush">{e.owner}</Badge>
                    </div>
                  ))}
                </div>
                <div className="border-t border-border-subtle pt-3">
                  <p className="font-semibold text-text-primary mb-1.5">Communication Procedures</p>
                  <ul className="list-disc pl-4 space-y-1 text-text-secondary">
                    {bcpQuery.data.communication_procedures.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Interactive Recovery Validation Checklist</CardTitle>
                  <CardDescription>Toggle verification steps during continuity tabletop or drill reviews.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {bcpQuery.data.recovery_validation_checklist.map((step) => (
                  <label
                    key={step}
                    className="flex items-start gap-2.5 rounded-lg border border-border-subtle bg-bg-primary p-3 cursor-pointer hover:bg-bg-elevated/60"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(checkedSteps[step])}
                      onChange={(e) =>
                        setCheckedSteps((prev) => ({ ...prev, [step]: e.target.checked }))
                      }
                      className="mt-0.5 accent-brand-burgundy"
                    />
                    <span className={checkedSteps[step] ? "line-through text-text-muted" : "text-text-primary"}>
                      {step}
                    </span>
                  </label>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Alternative Working, Exercise Schedule &amp; Lessons Learned</CardTitle>
                  <CardDescription>Derived live from scenario gaps and virtual exercise cadence.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div>
                  <p className="font-semibold text-text-primary mb-1">Alternative Working Arrangements</p>
                  <ul className="list-disc pl-4 space-y-1 text-text-secondary">
                    {bcpQuery.data.alternative_working_arrangements.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-text-primary mb-1">Lessons Learned (Live Scenario Gaps)</p>
                  <ul className="list-disc pl-4 space-y-1 text-[#9F1D35]">
                    {bcpQuery.data.lessons_learned.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 5: DR STRATEGY OPTIMIZER (WITH EXPLICIT INFEASIBILITY REPORT)   */}
      {/* =================================================================== */}
      {tab === "optimizer" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Disaster Recovery Strategy Optimizer (CAD Budget &amp; SLA Constraints)</CardTitle>
                <CardDescription>
                  Evaluates all 6 DR architectures against budget, max downtime (RTO), max data loss (RPO), and availability. Explicitly flags infeasible constraint combinations.
                </CardDescription>
              </div>
              <Button variant="primary" onClick={() => optMutation.mutate()} disabled={optMutation.isPending}>
                <Sliders className="h-3.5 w-3.5" />
                Optimize Strategy
              </Button>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 text-xs">
              <div>
                <label htmlFor="opt-budget" className="block text-[11px] font-medium text-text-secondary">
                  Monthly Budget (CAD)
                </label>
                <input
                  id="opt-budget"
                  type="number"
                  min={0}
                  step={5000}
                  value={optInputs.monthly_budget_cad}
                  onChange={(e) =>
                    setOptInputs((prev) => ({ ...prev, monthly_budget_cad: Number(e.target.value) }))
                  }
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="opt-rto" className="block text-[11px] font-medium text-text-secondary">
                  Max Downtime / RTO (min)
                  <TermTooltip term="RTO" />
                </label>
                <input
                  id="opt-rto"
                  type="number"
                  min={1}
                  value={optInputs.max_downtime_minutes}
                  onChange={(e) =>
                    setOptInputs((prev) => ({ ...prev, max_downtime_minutes: Number(e.target.value) }))
                  }
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="opt-rpo" className="block text-[11px] font-medium text-text-secondary">
                  Max Data Loss / RPO (min)
                  <TermTooltip term="RPO" />
                </label>
                <input
                  id="opt-rpo"
                  type="number"
                  min={0}
                  value={optInputs.max_data_loss_minutes}
                  onChange={(e) =>
                    setOptInputs((prev) => ({ ...prev, max_data_loss_minutes: Number(e.target.value) }))
                  }
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="opt-avail" className="block text-[11px] font-medium text-text-secondary">
                  Min Availability (%)
                </label>
                <select
                  id="opt-avail"
                  value={optInputs.min_availability_pct}
                  onChange={(e) =>
                    setOptInputs((prev) => ({ ...prev, min_availability_pct: Number(e.target.value) }))
                  }
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 font-mono text-xs"
                >
                  <option value={99.0}>99.0%</option>
                  <option value={99.5}>99.5%</option>
                  <option value={99.9}>99.9%</option>
                  <option value={99.95}>99.95%</option>
                  <option value={99.99}>99.99%</option>
                </select>
              </div>
              <div>
                <label htmlFor="opt-crit" className="block text-[11px] font-medium text-text-secondary">
                  Business Criticality
                </label>
                <select
                  id="opt-crit"
                  value={optInputs.business_criticality}
                  onChange={(e) =>
                    setOptInputs((prev) => ({
                      ...prev,
                      business_criticality: e.target.value as typeof prev.business_criticality,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 text-xs"
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </CardContent>
          </Card>

          {optResult && (
            <>
              {optResult.feasible && optResult.recommended_strategy ? (
                <div className="rounded-2xl border border-[#BEDEC9] bg-[#E8F3EC] p-5 text-xs text-[#216944]">
                  <p className="flex items-center gap-2 font-serif text-base font-semibold">
                    <CheckCircle2 className="h-5 w-5" />
                    Feasible Recommendation ({optResult.feasible_count} of 6 strategies satisfy all constraints)
                  </p>
                  <p className="mt-1">{optResult.recommendation_summary}</p>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#EDBBC4] bg-[#FBE3E6] p-5 text-xs text-[#9F1D35] space-y-2">
                  <p className="flex items-center gap-2 font-serif text-base font-semibold">
                    <ShieldAlert className="h-5 w-5" />
                    Infeasible Constraints Detected
                  </p>
                  <p>{optResult.infeasibility_report?.reason}</p>
                  {optResult.infeasibility_report?.suggested_relaxations.map((s) => (
                    <p key={s} className="font-mono text-[11px] font-semibold">
                      Guidance: {s}
                    </p>
                  ))}
                </div>
              )}

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Strategy Feasibility &amp; Cost vs. Resilience Evaluation</CardTitle>
                    <CardDescription>All 6 strategies evaluated in CAD against your exact constraints.</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-bg-elevated text-[11px] text-text-secondary">
                      <tr>
                        <th className="px-3 py-2.5">Strategy</th>
                        <th className="px-3 py-2.5">Monthly / Annual CAD</th>
                        <th className="px-3 py-2.5">RTO / RPO</th>
                        <th className="px-3 py-2.5">Availability</th>
                        <th className="px-3 py-2.5">Incident Impact</th>
                        <th className="px-3 py-2.5">Feasibility</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle font-mono">
                      {optResult.strategies.map((st) => (
                        <tr key={st.strategy_id} className="hover:bg-bg-elevated/40 align-top">
                          <td className="px-3 py-2.5 font-sans">
                            <p className="font-semibold text-brand-burgundy">{st.strategy_name}</p>
                            <p className="text-[10.5px] text-text-muted">{st.tier}</p>
                          </td>
                          <td className="px-3 py-2.5">
                            <p>${st.estimated_monthly_cost_cad.toLocaleString()}/mo</p>
                            <p className="text-[10.5px] text-text-muted">
                              ${st.annualized_operational_cost_cad.toLocaleString()}/yr
                            </p>
                          </td>
                          <td className="px-3 py-2.5">
                            {st.estimated_recovery_minutes}m / {st.estimated_data_loss_minutes}m
                          </td>
                          <td className="px-3 py-2.5">{st.expected_availability_pct}%</td>
                          <td className="px-3 py-2.5">
                            CAD ${st.projected_financial_impact_cad.toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5 font-sans">
                            {st.feasible ? (
                              <Badge variant="secure">
                                <CheckCircle2 className="h-3 w-3" />
                                Feasible
                              </Badge>
                            ) : (
                              <div className="space-y-1">
                                <Badge variant="critical">
                                  <XCircle className="h-3 w-3" />
                                  Infeasible
                                </Badge>
                                <p className="text-[10.5px] text-[#9F1D35]">
                                  <AlertTriangle className="inline h-3 w-3 mr-1" />
                                  {st.constraint_violations[0]}
                                </p>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}
    </div>
  );
}
