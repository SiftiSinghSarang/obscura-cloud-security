import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Bookmark,
  Copy,
  DollarSign,
  Download,
  HelpCircle,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Trash2,
} from "lucide-react";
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
import { ProviderIcon, type CloudProvider } from "@/components/brand/ProviderIcon";
import { PostureGauge } from "@/components/simulator/PostureGauge";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorAlert,
  Modal,
  Skeleton,
} from "@/components/ui/primitives";
import { useApp } from "@/context/AppContext";
import {
  api,
  type OptimizerStrategyOutcome,
  type SavedSimulationScenario,
  type SimulationControlsPayload,
} from "@/lib/api";
import { cn } from "@/lib/utils";

type SimulatorTab = "what-if" | "optimizer" | "saved";

const BASELINE_CONTROLS: SimulationControlsPayload = {
  encryption_target_pct: null,
  mfa_target_pct: null,
  backup_target_pct: null,
  logging_target_pct: null,
  data_classification_target_pct: null,
  ownership_target_pct: null,
  complete_access_reviews: false,
  reduce_unnecessary_permissions: false,
  deactivate_inactive_accounts: false,
};

function formatCad(amount: number): string {
  return `$${amount.toLocaleString("en-CA", { maximumFractionDigits: 0 })} CAD`;
}

export function RiskSimulatorPage() {
  const { selectedScenarioSlug } = useApp();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<SimulatorTab>("what-if");
  const [controls, setControls] = useState<SimulationControlsPayload>({
    encryption_target_pct: 92,
    mfa_target_pct: 96,
    backup_target_pct: 88,
    logging_target_pct: 88,
    data_classification_target_pct: 90,
    ownership_target_pct: 95,
    complete_access_reviews: true,
    reduce_unnecessary_permissions: true,
    deactivate_inactive_accounts: true,
  });

  // Budget Optimizer state
  const [budgetCad, setBudgetCad] = useState<number>(15000);
  const [maxHours, setMaxHours] = useState<number>(120);
  const [selectedStrategyKey, setSelectedStrategyKey] =
    useState<OptimizerStrategyOutcome["strategy"]>("knapsack_01");
  const [whyOpen, setWhyOpen] = useState(true);

  // Save Scenario modal & multi-scenario comparison
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [scenarioName, setScenarioName] = useState("");
  const [scenarioDesc, setScenarioDesc] = useState("");
  const [comparedIds, setComparedIds] = useState<number[]>([]);

  const simQuery = useQuery({
    queryKey: ["sim-run", selectedScenarioSlug, controls],
    queryFn: () => api.runSimulation({ scenario: selectedScenarioSlug, ...controls }),
  });

  const presetsQuery = useQuery({
    queryKey: ["sim-presets", selectedScenarioSlug],
    queryFn: () => api.simulationPresets(selectedScenarioSlug),
  });

  const optimizerQuery = useQuery({
    queryKey: ["sim-optimize", selectedScenarioSlug, budgetCad, maxHours],
    queryFn: () =>
      api.optimizeBudget({
        scenario: selectedScenarioSlug,
        budget_cad: Math.max(0, budgetCad),
        max_hours: Math.max(0, maxHours),
      }),
  });

  const savedQuery = useQuery({
    queryKey: ["sim-saved", selectedScenarioSlug],
    queryFn: () => api.listSavedSimulations(selectedScenarioSlug),
  });

  useEffect(() => {
    setComparedIds([]);
  }, [selectedScenarioSlug]);

  const saveMutation = useMutation({
    mutationFn: () =>
      api.saveSimulation({
        scenario: selectedScenarioSlug,
        ...controls,
        name: scenarioName.trim(),
        description: scenarioDesc.trim() || undefined,
      }),
    onSuccess: async () => {
      setSaveModalOpen(false);
      setScenarioName("");
      setScenarioDesc("");
      await queryClient.invalidateQueries({ queryKey: ["sim-saved", selectedScenarioSlug] });
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: number) => api.duplicateSimulation(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sim-saved", selectedScenarioSlug] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteSimulation(id),
    onSuccess: async (_, deletedId) => {
      setComparedIds((prev) => prev.filter((id) => id !== deletedId));
      await queryClient.invalidateQueries({ queryKey: ["sim-saved", selectedScenarioSlug] });
    },
  });

  const sim = simQuery.data;
  const opt = optimizerQuery.data;

  const riskDistChartData = useMemo(() => {
    if (!sim) return [];
    return [
      {
        tier: "Critical",
        Current: sim.current.risk_distribution.critical,
        Projected: sim.simulated.risk_distribution.critical,
      },
      {
        tier: "High",
        Current: sim.current.risk_distribution.high,
        Projected: sim.simulated.risk_distribution.high,
      },
      {
        tier: "Medium",
        Current: sim.current.risk_distribution.medium,
        Projected: sim.simulated.risk_distribution.medium,
      },
      {
        tier: "Low / Secure",
        Current: sim.current.risk_distribution.low,
        Projected: sim.simulated.risk_distribution.low,
      },
    ];
  }, [sim]);

  const selectedStrategy = useMemo(
    () => opt?.strategies.find((s) => s.strategy === selectedStrategyKey) ?? opt?.strategies[0],
    [opt, selectedStrategyKey],
  );

  const budgetAllocationData = useMemo(() => {
    if (!selectedStrategy) return [];
    return Object.entries(selectedStrategy.budget_by_category)
      .map(([category, spend]) => ({
        category: category.replace(/_/g, " "),
        spend,
      }))
      .sort((a, b) => b.spend - a.spend);
  }, [selectedStrategy]);

  const handleExportCurrentJson = () => {
    if (!sim) return;
    const blob = new Blob([JSON.stringify(sim, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `obscura-what-if-${sim.scenario_slug}-seed-${sim.seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCurrentCsv = () => {
    if (!sim) return;
    const rows = [
      ["metric", "current_state", "simulated_state", "delta"],
      ["posture_score", sim.current.posture_score, sim.simulated.posture_score, sim.deltas.posture_score],
      ["overall_risk_score", sim.current.overall_risk_score, sim.simulated.overall_risk_score, sim.deltas.overall_risk_score],
      ["critical_findings", sim.current.critical_findings, sim.simulated.critical_findings, sim.deltas.critical_findings],
      ["high_findings", sim.current.high_findings, sim.simulated.high_findings, sim.deltas.high_findings],
      ["policy_compliance_pct", sim.current.policy_compliance_pct, sim.simulated.policy_compliance_pct, sim.deltas.policy_compliance_pct],
      ["encryption_coverage_pct", sim.current.encryption_coverage_pct, sim.simulated.encryption_coverage_pct, sim.deltas.encryption_coverage_pct],
      ["mfa_adoption_pct", sim.current.mfa_adoption_pct, sim.simulated.mfa_adoption_pct, sim.deltas.mfa_adoption_pct],
      ["affected_resources", 0, sim.affected_resources, sim.affected_resources],
      ["estimated_effort_hours", 0, sim.estimated_effort_hours, sim.estimated_effort_hours],
      ["estimated_cost_cad", 0, sim.estimated_cost_cad, sim.estimated_cost_cad],
    ];
    const csvText = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `obscura-what-if-${sim.scenario_slug}-seed-${sim.seed}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const comparedScenarios = useMemo(() => {
    const saved = savedQuery.data ?? [];
    if (comparedIds.length === 0) return saved.slice(0, 3);
    return saved.filter((s) => comparedIds.includes(s.id));
  }, [savedQuery.data, comparedIds]);

  const savedCompareChartData = useMemo(() => {
    if (!sim || comparedScenarios.length === 0) return [];
    return [
      {
        name: "Baseline",
        posture: sim.current.posture_score,
        compliance: sim.current.policy_compliance_pct,
      },
      ...comparedScenarios.map((sc) => ({
        name: sc.name.slice(0, 18),
        posture: sc.simulated_metrics.posture_score,
        compliance: sc.simulated_metrics.policy_compliance_pct,
      })),
    ];
  }, [sim, comparedScenarios]);

  return (
    <div className="space-y-6">
      {/* Workspace Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle">
        <div role="tablist" aria-label="Risk Simulator sections" className="flex flex-wrap gap-2">
          {(
            [
              ["what-if", "What-If Risk Simulator"],
              ["optimizer", "Budget Optimizer & Strategy Comparison"],
              ["saved", `Saved Scenarios (${savedQuery.data?.length ?? 0})`],
            ] as const
          ).map(([key, label]) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(key)}
                className={cn(
                  "relative px-4 py-3 text-xs font-semibold transition-colors",
                  active
                    ? "text-brand-burgundy"
                    : "text-text-secondary hover:text-text-primary",
                )}
              >
                {label}
                {active && (
                  <span className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-brand-burgundy" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 pb-2">
          <Button size="sm" variant="ghost" onClick={() => setControls(BASELINE_CONTROLS)}>
            <RotateCcw className="h-3.5 w-3.5" />
            Restore Baseline
          </Button>
          <Button size="sm" variant="secondary" onClick={handleExportCurrentCsv} disabled={!sim}>
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button size="sm" variant="secondary" onClick={handleExportCurrentJson} disabled={!sim}>
            <Download className="h-3.5 w-3.5" />
            JSON
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => setSaveModalOpen(true)}
            disabled={!sim}
          >
            <Save className="h-3.5 w-3.5" />
            Save Scenario
          </Button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: THREE-SECTION INTERACTIVE WHAT-IF RISK SIMULATOR           */}
      {/* ================================================================= */}
      {activeTab === "what-if" && (
        <div className="space-y-6">
          {/* Predefined Scenarios Strip (Minimum, Balanced, Comprehensive) */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {presetsQuery.isLoading ? (
              <>
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-28 w-full" />
              </>
            ) : (
              (presetsQuery.data ?? []).map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => setControls(preset.controls)}
                  className="group rounded-xl border border-border-subtle bg-bg-card p-4 text-left shadow-editorial transition-all hover:border-brand-burgundy hover:shadow-editorial-hover"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-serif text-base font-semibold text-text-primary group-hover:text-brand-burgundy">
                      {preset.name}
                    </span>
                    <Badge variant="accent">+{preset.summary.posture_gain.toFixed(1)} pts</Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-text-secondary">
                    {preset.description}
                  </p>
                  <div className="mt-2.5 flex items-center justify-between font-mono text-[10.5px] text-text-muted">
                    <span>
                      {preset.summary.baseline_posture.toFixed(1)} →{" "}
                      <strong className="text-brand-burgundy">
                        {preset.summary.projected_posture.toFixed(1)}
                      </strong>
                    </span>
                    <span>
                      {preset.summary.estimated_effort_hours}h ·{" "}
                      {formatCad(preset.summary.estimated_cost_cad)}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>

          {simQuery.isError && (
            <ErrorAlert
              title="Simulation Engine Error"
              message={
                simQuery.error instanceof Error ? simQuery.error.message : "Unable to simulate."
              }
              onRetry={() => void simQuery.refetch()}
            />
          )}

          {/* Conflicting Assumptions Alert */}
          {sim && sim.conflicts.length > 0 && (
            <div className="rounded-xl border border-[#F7CCA9] bg-[#FDECE0]/70 px-4 py-3 text-xs text-text-primary">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#A84A12]" />
                <div>
                  <p className="font-semibold text-[#A84A12]">Simulation Assumptions Flagged</p>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5 text-text-primary">
                    {sim.conflicts.map((msg) => (
                      <li key={msg}>{msg}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* Three Core Sections: Current | Configurable Improvements | Projected */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            {/* Section 1: Current Security Posture */}
            <Card className="xl:col-span-4 p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Current State
                  </p>
                  <Badge variant="neutral">Immutable Baseline</Badge>
                </div>

                <div className="my-5">
                  {sim ? (
                    <PostureGauge
                      score={sim.current.posture_score}
                      label="Current Posture"
                      tone="ivory"
                    />
                  ) : (
                    <Skeleton className="mx-auto h-28 w-44" />
                  )}
                </div>

                {sim && (
                  <dl className="space-y-2.5 border-t border-border-subtle pt-4 text-xs">
                    {[
                      ["Overall Risk Index", sim.current.overall_risk_score.toFixed(1)],
                      ["Critical Findings", String(sim.current.critical_findings)],
                      ["High-Risk Findings", String(sim.current.high_findings)],
                      ["Policy Compliance", `${sim.current.policy_compliance_pct.toFixed(1)}%`],
                      ["Encryption Coverage", `${sim.current.encryption_coverage_pct.toFixed(1)}%`],
                      ["MFA Adoption", `${sim.current.mfa_adoption_pct.toFixed(1)}%`],
                      ["Backup Coverage", `${sim.current.backup_coverage_pct.toFixed(1)}%`],
                      ["Logging Coverage", `${sim.current.logging_coverage_pct.toFixed(1)}%`],
                    ].map(([label, val]) => (
                      <div key={label} className="flex items-center justify-between">
                        <dt className="text-text-secondary">{label}</dt>
                        <dd className="font-mono font-semibold text-text-primary">{val}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>

              {sim && (
                <p className="mt-4 border-t border-border-subtle pt-3 font-mono text-[10px] text-text-muted">
                  Seed {sim.seed} · Computed in {sim.execution_time_ms} ms
                </p>
              )}
            </Card>

            {/* Section 2: Configurable Security Improvements */}
            <Card className="xl:col-span-4 p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-brand-burgundy" />
                  <h2 className="font-serif text-lg font-semibold text-text-primary">
                    Security Improvements
                  </h2>
                </div>
                {simQuery.isFetching && <Badge variant="blush">Recalculating…</Badge>}
              </div>

              <div className="space-y-4">
                {(
                  [
                    [
                      "encryption_target_pct",
                      "Encryption Coverage Target",
                      sim?.current.encryption_coverage_pct ?? 75,
                    ],
                    [
                      "mfa_target_pct",
                      "MFA Adoption Target",
                      sim?.current.mfa_adoption_pct ?? 85,
                    ],
                    [
                      "backup_target_pct",
                      "Backup Coverage Target",
                      sim?.current.backup_coverage_pct ?? 75,
                    ],
                    [
                      "logging_target_pct",
                      "Logging Coverage Target",
                      sim?.current.logging_coverage_pct ?? 75,
                    ],
                    [
                      "data_classification_target_pct",
                      "Data Classification Target",
                      sim?.current.data_classification_pct ?? 78,
                    ],
                    [
                      "ownership_target_pct",
                      "Resource Ownership Target",
                      sim?.current.ownership_coverage_pct ?? 88,
                    ],
                  ] as const
                ).map(([field, label, baseVal]) => {
                  const val = controls[field] ?? Math.round(baseVal);
                  return (
                    <div key={field} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor={`slider-${field}`} className="font-medium text-text-primary">
                          {label}
                        </label>
                        <span className="font-mono text-[11px] font-semibold text-brand-burgundy">
                          {controls[field] === null ? `Baseline (${baseVal.toFixed(0)}%)` : `${val}%`}
                        </span>
                      </div>
                      <input
                        id={`slider-${field}`}
                        type="range"
                        min={0}
                        max={100}
                        step={2}
                        value={val}
                        onChange={(e) =>
                          setControls((prev) => ({
                            ...prev,
                            [field]: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-brand-burgundy cursor-pointer"
                      />
                    </div>
                  );
                })}

                <div className="space-y-2 border-t border-border-subtle pt-3">
                  {(
                    [
                      ["complete_access_reviews", "Complete Overdue Identity Access Reviews"],
                      ["reduce_unnecessary_permissions", "Remove Unnecessary Mock Permissions"],
                      ["deactivate_inactive_accounts", "Deactivate Inactive Fictional Accounts"],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors",
                        controls[key]
                          ? "border-brand-burgundy bg-brand-blush/50 font-semibold text-brand-burgundy"
                          : "border-border-subtle bg-bg-primary text-text-secondary",
                      )}
                    >
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={controls[key]}
                        onChange={() =>
                          setControls((prev) => ({ ...prev, [key]: !prev[key] }))
                        }
                        className="h-4 w-4 accent-brand-burgundy"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </Card>

            {/* Section 3: Projected Security Posture (Deep Plum Hero Card) */}
            <section className="xl:col-span-4 rounded-2xl bg-brand-plum p-6 text-white shadow-plum flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-blush/80">
                    Projected State
                  </p>
                  {sim && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-apricot/20 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-apricot">
                      <Sparkles className="h-3 w-3" />
                      {sim.deltas.posture_score >= 0 ? "+" : ""}
                      {sim.deltas.posture_score.toFixed(1)} pts
                    </span>
                  )}
                </div>

                <div className="my-5">
                  {sim ? (
                    <PostureGauge
                      score={sim.simulated.posture_score}
                      label="Simulated Posture"
                      tone="plum"
                    />
                  ) : (
                    <div className="mx-auto h-28 w-44 animate-pulse rounded-xl bg-white/10" />
                  )}
                </div>

                {sim && (
                  <dl className="space-y-2.5 border-t border-white/15 pt-4 text-xs text-brand-blush/85">
                    <div className="flex items-center justify-between">
                      <dt>Overall Risk Index</dt>
                      <dd className="font-mono font-semibold text-white">
                        {sim.simulated.overall_risk_score.toFixed(1)}{" "}
                        <span className="text-brand-apricot">
                          ({sim.deltas.overall_risk_score.toFixed(1)})
                        </span>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt>Critical Findings</dt>
                      <dd className="font-mono font-semibold text-white">
                        {sim.simulated.critical_findings}{" "}
                        <span className="text-brand-apricot">({sim.deltas.critical_findings})</span>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt>High-Risk Findings</dt>
                      <dd className="font-mono font-semibold text-white">
                        {sim.simulated.high_findings}{" "}
                        <span className="text-brand-apricot">({sim.deltas.high_findings})</span>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt>Policy Compliance</dt>
                      <dd className="font-mono font-semibold text-white">
                        {sim.simulated.policy_compliance_pct.toFixed(1)}%{" "}
                        <span className="text-brand-lavender">
                          (+{sim.deltas.policy_compliance_pct.toFixed(1)}%)
                        </span>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt>Encryption Coverage</dt>
                      <dd className="font-mono font-semibold text-white">
                        {sim.simulated.encryption_coverage_pct.toFixed(1)}%
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt>MFA Adoption</dt>
                      <dd className="font-mono font-semibold text-white">
                        {sim.simulated.mfa_adoption_pct.toFixed(1)}%
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              {sim && (
                <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl bg-white/10 p-3 text-center">
                  <div>
                    <p className="text-[10px] uppercase text-brand-blush/75">Affected</p>
                    <p className="mt-0.5 font-serif text-xl font-semibold text-white">
                      <AnimatedCounter value={sim.affected_resources} />
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-brand-blush/75">Effort</p>
                    <p className="mt-0.5 font-serif text-xl font-semibold text-brand-lavender">
                      {sim.estimated_effort_hours}h
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-brand-blush/75">Est. Cost</p>
                    <p className="mt-0.5 font-serif text-base font-semibold text-brand-apricot leading-7">
                      {formatCad(sim.estimated_cost_cad)}
                    </p>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Before-and-After Risk Distribution + Resource-Level Breakdown */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5 p-6">
              <h2 className="font-serif text-lg font-semibold text-text-primary">
                Before vs. After Risk Distribution
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Shift in synthetic resources across risk severity tiers.
              </p>
              <div className="mt-4 h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={riskDistChartData}
                    margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE0E5" />
                    <XAxis dataKey="tier" tick={{ fill: "#795D70", fontSize: 11 }} />
                    <YAxis tick={{ fill: "#93788A", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#3D0C2E",
                        border: "1px solid rgba(201,154,229,0.3)",
                        borderRadius: "12px",
                        color: "#FFFFFF",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Bar dataKey="Current" fill="#C99AE5" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Projected" fill="#501B3D" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader>
                <div>
                  <CardTitle>Resource-Level Improvement Breakdown</CardTitle>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Top synthetic assets receiving the highest projected risk reduction.
                  </p>
                </div>
                <Badge variant="blush">{sim?.affected_resources ?? 0} assets modified</Badge>
              </CardHeader>
              <CardContent className="p-0">
                {sim && sim.resource_breakdown.length > 0 ? (
                  <div className="max-h-[265px] overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 border-b border-border-subtle bg-bg-primary text-[10.5px] font-semibold uppercase tracking-wider text-text-muted">
                        <tr>
                          <th className="py-2.5 pl-5 pr-3">Resource</th>
                          <th className="py-2.5 px-3">Controls Applied</th>
                          <th className="py-2.5 px-3 text-right">Before → After</th>
                          <th className="py-2.5 pl-3 pr-5 text-right">Reduction</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {sim.resource_breakdown.slice(0, 10).map((item) => (
                          <tr key={item.resource_uid} className="hover:bg-bg-primary/65">
                            <td className="py-2.5 pl-5 pr-3">
                              <Link
                                to={`/inventory?resource=${encodeURIComponent(item.resource_uid)}`}
                                className="inline-flex items-center gap-2 hover:text-brand-burgundy"
                              >
                                <ProviderIcon provider={item.provider as CloudProvider} />
                                <div>
                                  <p className="font-semibold text-text-primary">{item.name}</p>
                                  <p className="font-mono text-[10px] text-text-muted">
                                    {item.resource_uid}
                                  </p>
                                </div>
                              </Link>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex flex-wrap gap-1">
                                {item.controls_improved.slice(0, 2).map((c) => (
                                  <Badge key={c} variant="secondary">
                                    {c}
                                  </Badge>
                                ))}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-[11px] text-text-secondary">
                              {item.before_risk.toFixed(1)} →{" "}
                              <strong className="text-text-primary">
                                {item.after_risk.toFixed(1)}
                              </strong>
                            </td>
                            <td className="py-2.5 pl-3 pr-5 text-right font-mono font-semibold text-[#216944]">
                              -{item.risk_reduction.toFixed(1)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-6">
                    <EmptyState
                      title="Baseline posture active"
                      description="Adjust sliders or select a predefined scenario above to calculate simulated resource-level improvements."
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {sim && <p className="text-[11px] text-text-muted">{sim.simulated_disclaimer}</p>}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: SECURITY BUDGET OPTIMIZER & 4-STRATEGY COMPARISON          */}
      {/* ================================================================= */}
      {activeTab === "optimizer" && (
        <div className="space-y-6">
          {/* Budget & Engineering Hours Controls */}
          <Card>
            <CardContent className="p-5 space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-wrap items-end gap-4">
                  <div>
                    <label
                      htmlFor="opt-budget-cad"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                    >
                      Hypothetical Budget (CAD)
                    </label>
                    <div className="relative mt-1">
                      <DollarSign className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
                      <input
                        id="opt-budget-cad"
                        type="number"
                        min={0}
                        max={500000}
                        step={500}
                        value={budgetCad}
                        onChange={(e) => setBudgetCad(Math.max(0, Number(e.target.value) || 0))}
                        className="w-44 rounded-lg border border-border-subtle bg-bg-primary py-2 pl-8 pr-3 font-mono text-xs font-semibold text-text-primary focus:border-brand-burgundy focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="opt-hours"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                    >
                      Available Engineering Hours
                    </label>
                    <input
                      id="opt-hours"
                      type="number"
                      min={0}
                      max={2000}
                      step={5}
                      value={maxHours}
                      onChange={(e) => setMaxHours(Math.max(0, Number(e.target.value) || 0))}
                      className="mt-1 w-40 rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 font-mono text-xs font-semibold text-text-primary focus:border-brand-burgundy focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: "$0 (Zero)", cad: 0, hrs: 0 },
                      { label: "$5k / 40h", cad: 5000, hrs: 40 },
                      { label: "$15k / 120h", cad: 15000, hrs: 120 },
                      { label: "$35k / 260h", cad: 35000, hrs: 260 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setBudgetCad(preset.cad);
                          setMaxHours(preset.hrs);
                        }}
                        className="rounded-full border border-border-subtle bg-bg-primary px-3 py-1.5 font-mono text-[11px] text-text-secondary hover:border-brand-burgundy hover:text-brand-burgundy"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <Button
                  variant="primary"
                  onClick={() => void optimizerQuery.refetch()}
                  disabled={optimizerQuery.isFetching}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {optimizerQuery.isFetching ? "Optimizing..." : "Compare Strategies"}
                </Button>
              </div>
            </CardContent>
          </Card>

          {optimizerQuery.isLoading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <Skeleton className="h-44 w-full" />
              <Skeleton className="h-44 w-full" />
              <Skeleton className="h-44 w-full" />
              <Skeleton className="h-44 w-full" />
            </div>
          ) : opt ? (
            <>
              {/* 4 Strategy Comparative Cards */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                {opt.strategies.map((st) => {
                  const isSelected = st.strategy === selectedStrategyKey;
                  return (
                    <button
                      key={st.strategy}
                      type="button"
                      onClick={() => setSelectedStrategyKey(st.strategy)}
                      className={cn(
                        "rounded-2xl border p-5 text-left transition-all",
                        isSelected
                          ? "border-brand-burgundy bg-brand-blush/40 shadow-editorial-hover"
                          : "border-border-subtle bg-bg-card shadow-editorial hover:border-border-strong",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-serif text-base font-semibold text-text-primary leading-snug">
                          {st.name}
                        </h3>
                        <Badge variant="neutral" className="shrink-0 whitespace-nowrap">
                          {st.time_complexity}
                        </Badge>
                      </div>
                      <p className="mt-3 font-serif text-3xl font-semibold text-brand-burgundy leading-none">
                        {st.total_risk_reduction.toFixed(1)}
                        <span className="ml-1 font-sans text-[11px] font-normal text-text-muted">
                          risk pts reduced
                        </span>
                      </p>
                      <dl className="mt-4 space-y-1.5 text-[11.5px] text-text-secondary">
                        <div className="flex justify-between">
                          <dt>Projected Posture</dt>
                          <dd className="font-mono font-semibold text-text-primary">
                            {st.projected_posture_score.toFixed(1)}/100 (+{st.posture_gain.toFixed(1)})
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Remaining Critical</dt>
                          <dd className="font-mono font-semibold text-[#9F1D35]">
                            {st.remaining_critical_findings}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Resources Improved</dt>
                          <dd className="font-mono text-text-primary">{st.resources_improved}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Budget Used</dt>
                          <dd className="font-mono text-text-primary">
                            {formatCad(st.budget_consumed_cad)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Hours / Efficiency</dt>
                          <dd className="font-mono text-text-primary">
                            {st.engineering_hours_used}h · {st.efficiency_per_1k_cad.toFixed(1)}/$1k
                          </dd>
                        </div>
                      </dl>
                    </button>
                  );
                })}
              </div>

              {/* Risk Reduction vs Investment Curve + Budget Allocation */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <Card className="lg:col-span-7 p-6">
                  <h2 className="font-serif text-lg font-semibold text-text-primary">
                    Risk Reduction vs. Investment Curve (CAD)
                  </h2>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Identical starting conditions across all four algorithms from $0 to{" "}
                    {formatCad(opt.budget_cad)}.
                  </p>
                  <div className="mt-4 h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={opt.investment_curve}
                        margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#EFE0E5" />
                        <XAxis
                          dataKey="budget_cad"
                          tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                          tick={{ fill: "#795D70", fontSize: 11 }}
                        />
                        <YAxis tick={{ fill: "#93788A", fontSize: 11 }} />
                        <Tooltip
                          formatter={(val: number) => [`${val.toFixed(1)} pts`, ""]}
                          labelFormatter={(val: number) => `Budget: ${formatCad(val)}`}
                          contentStyle={{
                            backgroundColor: "#3D0C2E",
                            border: "1px solid rgba(201,154,229,0.3)",
                            borderRadius: "12px",
                            color: "#FFFFFF",
                            fontSize: "12px",
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: "11px" }} />
                        <Line
                          type="monotone"
                          dataKey="severity_first"
                          name="Severity-First"
                          stroke="#9F1D35"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="context_aware"
                          name="Context-Aware"
                          stroke="#7B2465"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="risk_per_effort"
                          name="Risk-per-Effort"
                          stroke="#FFAB65"
                          strokeWidth={2.4}
                          dot={{ r: 3 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="knapsack_01"
                          name="0/1 Knapsack"
                          stroke="#501B3D"
                          strokeWidth={2.6}
                          strokeDasharray="5 3"
                          dot={{ r: 3.5 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card className="lg:col-span-5 p-6">
                  <h2 className="font-serif text-lg font-semibold text-text-primary">
                    Budget Allocation ({selectedStrategy?.name})
                  </h2>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Simulated CAD spend distributed by defensive control domain.
                  </p>
                  <div className="mt-4 h-[260px] w-full">
                    {budgetAllocationData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={budgetAllocationData}
                          layout="vertical"
                          margin={{ top: 4, right: 16, left: 28, bottom: 0 }}
                        >
                          <XAxis
                            type="number"
                            tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                            tick={{ fill: "#93788A", fontSize: 10 }}
                          />
                          <YAxis
                            type="category"
                            dataKey="category"
                            width={110}
                            tick={{ fill: "#350C28", fontSize: 11 }}
                          />
                          <Tooltip
                            formatter={(val: number) => [formatCad(val), "Simulated Spend"]}
                            contentStyle={{
                              backgroundColor: "#3D0C2E",
                              border: "1px solid rgba(201,154,229,0.3)",
                              borderRadius: "12px",
                              color: "#FFFFFF",
                              fontSize: "12px",
                            }}
                          />
                          <Bar dataKey="spend" fill="#7B2465" radius={[0, 8, 8, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <EmptyState
                        title="No budget allocated"
                        description="Increase budget above $0 CAD and hours above 0 to inspect category allocation."
                      />
                    )}
                  </div>
                </Card>
              </div>

              {/* Neutral Comparative Table + "Why This Recommendation?" */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Why This Recommendation? — Neutral Strategy Analysis</CardTitle>
                    <p className="mt-0.5 text-xs text-text-secondary">
                      Inspect trade-offs, algorithm complexity, assumptions, and selected synthetic
                      remediations without algorithmic bias.
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => setWhyOpen((p) => !p)}>
                    <HelpCircle className="h-3.5 w-3.5" />
                    {whyOpen ? "Hide Explanation" : "Why this recommendation?"}
                  </Button>
                </CardHeader>
                <CardContent className="space-y-5">
                  {whyOpen && (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 text-xs">
                      <div className="rounded-xl border border-border-subtle bg-bg-primary p-4">
                        <p className="font-semibold text-brand-burgundy">Observed Metric Leaders</p>
                        <ul className="mt-2 space-y-1.5 text-text-secondary">
                          <li>
                            Highest Risk Reduction:{" "}
                            <strong className="text-text-primary">
                              {opt.neutral_analysis.highest_total_risk_reduction.strategy}
                            </strong>{" "}
                            ({opt.neutral_analysis.highest_total_risk_reduction.value.toFixed(1)} pts)
                          </li>
                          <li>
                            Highest Efficiency:{" "}
                            <strong className="text-text-primary">
                              {opt.neutral_analysis.highest_budget_efficiency.strategy}
                            </strong>{" "}
                            ({opt.neutral_analysis.highest_budget_efficiency.value.toFixed(1)} pts/$1k)
                          </li>
                          <li>
                            Fewest Critical Remaining:{" "}
                            <strong className="text-text-primary">
                              {opt.neutral_analysis.fewest_remaining_critical.strategy}
                            </strong>{" "}
                            ({opt.neutral_analysis.fewest_remaining_critical.value})
                          </li>
                        </ul>
                      </div>

                      <div className="rounded-xl border border-border-subtle bg-bg-primary p-4">
                        <p className="font-semibold text-brand-burgundy">Operational Trade-Offs</p>
                        <p className="mt-1.5 leading-relaxed text-text-secondary">
                          {opt.neutral_analysis.trade_offs}
                        </p>
                      </div>

                      <div className="rounded-xl border border-brand-lavender/55 bg-[#F8F1FA] p-4">
                        <p className="font-semibold text-brand-burgundy">
                          Remaining Uncertainty &amp; Scope
                        </p>
                        <p className="mt-1.5 leading-relaxed text-text-secondary">
                          {opt.neutral_analysis.remaining_uncertainty}
                        </p>
                      </div>
                    </div>
                  )}

                  {selectedStrategy && (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-border-subtle bg-bg-primary/65 p-4 text-xs grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <p className="font-semibold text-text-primary">
                            {selectedStrategy.name} — Assumptions ({selectedStrategy.time_complexity} time /{" "}
                            {selectedStrategy.space_complexity} space)
                          </p>
                          <ul className="mt-1.5 list-disc pl-4 space-y-1 text-text-secondary">
                            {selectedStrategy.assumptions.map((a) => (
                              <li key={a}>{a}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="font-semibold text-text-primary">Limitations</p>
                          <ul className="mt-1.5 list-disc pl-4 space-y-1 text-text-secondary">
                            {selectedStrategy.limitations.map((l) => (
                              <li key={l}>{l}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      {selectedStrategy.selected_actions.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-border-subtle text-[10.5px] font-semibold uppercase tracking-wider text-text-muted">
                              <tr>
                                <th className="py-2.5 pr-3">Selected Remediation</th>
                                <th className="py-2.5 px-3">Affected Resource</th>
                                <th className="py-2.5 px-3">Why Selected</th>
                                <th className="py-2.5 px-3 text-right">Effort / Cost</th>
                                <th className="py-2.5 pl-3 text-right">Risk Δ</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border-subtle">
                              {selectedStrategy.selected_actions.slice(0, 12).map((act) => (
                                <tr key={`${act.finding_uid}-${act.policy_code}`}>
                                  <td className="py-3 pr-3">
                                    <p className="font-semibold text-text-primary">{act.title}</p>
                                    <p className="font-mono text-[10.5px] text-text-muted">
                                      {act.finding_uid} · {act.policy_code}
                                    </p>
                                  </td>
                                  <td className="py-3 px-3">
                                    <Link
                                      to={`/inventory?resource=${encodeURIComponent(act.resource_uid)}`}
                                      className="inline-flex items-center gap-1.5 font-mono text-[11px] text-brand-burgundy hover:underline"
                                    >
                                      <ProviderIcon provider={act.provider as CloudProvider} />
                                      {act.resource_name}
                                    </Link>
                                  </td>
                                  <td className="py-3 px-3 max-w-sm text-text-secondary">
                                    {act.why_selected}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono text-[11px] text-text-secondary">
                                    {act.effort_hours}h · {formatCad(act.cost_cad)}
                                  </td>
                                  <td className="py-3 pl-3 text-right font-mono font-semibold text-[#216944]">
                                    -{act.marginal_risk_reduction.toFixed(1)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <EmptyState
                          title="Zero actions selected under current constraints"
                          description="A $0 CAD or 0-hour constraint cannot schedule remediation tasks. Increase budget and available hours to see prioritized actions."
                        />
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          ) : null}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: SAVED SCENARIOS & MULTI-SCENARIO COMPARISON                */}
      {/* ================================================================= */}
      {activeTab === "saved" && (
        <div className="space-y-6">
          {savedCompareChartData.length > 1 && (
            <Card className="p-6">
              <h2 className="font-serif text-lg font-semibold text-text-primary">
                Multi-Scenario Posture &amp; Compliance Comparison
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Side-by-side comparison of baseline against selected saved scenarios.
              </p>
              <div className="mt-4 h-[230px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={savedCompareChartData}
                    margin={{ top: 8, right: 16, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE0E5" />
                    <XAxis dataKey="name" tick={{ fill: "#795D70", fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fill: "#93788A", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#3D0C2E",
                        border: "1px solid rgba(201,154,229,0.3)",
                        borderRadius: "12px",
                        color: "#FFFFFF",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Bar dataKey="posture" name="Posture Score" fill="#501B3D" radius={[6, 6, 0, 0]} />
                    <Bar
                      dataKey="compliance"
                      name="Compliance %"
                      fill="#FFAB65"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Bookmark className="h-4 w-4 text-brand-burgundy" />
                <CardTitle>Saved What-If Scenarios</CardTitle>
              </div>
              <Button size="sm" variant="primary" onClick={() => setSaveModalOpen(true)}>
                <Save className="h-3.5 w-3.5" />
                Save Current Simulation
              </Button>
            </CardHeader>
            <CardContent>
              {savedQuery.isLoading ? (
                <Skeleton className="h-36 w-full" />
              ) : savedQuery.data && savedQuery.data.length > 0 ? (
                <div className="space-y-3">
                  {savedQuery.data.map((item: SavedSimulationScenario) => {
                    const checked = comparedIds.includes(item.id);
                    const gain =
                      item.simulated_metrics.posture_score - item.baseline_metrics.posture_score;
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-subtle bg-bg-primary/65 p-4 text-xs"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="checkbox"
                            aria-label={`Compare ${item.name}`}
                            checked={checked}
                            onChange={() =>
                              setComparedIds((prev) =>
                                prev.includes(item.id)
                                  ? prev.filter((id) => id !== item.id)
                                  : [...prev, item.id],
                              )
                            }
                            className="mt-1 h-4 w-4 accent-brand-burgundy"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-serif text-base font-semibold text-text-primary">
                                {item.name}
                              </p>
                              <Badge variant="accent">+{gain.toFixed(1)} pts</Badge>
                            </div>
                            {item.description && (
                              <p className="mt-0.5 text-text-secondary">{item.description}</p>
                            )}
                            <p className="mt-1 font-mono text-[11px] text-text-muted">
                              Posture {item.baseline_metrics.posture_score.toFixed(1)} →{" "}
                              <strong className="text-text-primary">
                                {item.simulated_metrics.posture_score.toFixed(1)}
                              </strong>{" "}
                              · {item.affected_resource_count} assets · {item.estimated_effort_hours}h ·{" "}
                              {formatCad(item.estimated_cost_cad)}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setControls(item.controls);
                              setActiveTab("what-if");
                            }}
                          >
                            Load
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => duplicateMutation.mutate(item.id)}
                          >
                            <Copy className="h-3.5 w-3.5" />
                            Duplicate
                          </Button>
                          <a
                            href={api.exportSimulationUrl(item.id, "csv")}
                            download
                            className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-bg-card px-2.5 py-1.5 text-[11px] font-medium text-text-primary hover:border-border-strong"
                          >
                            CSV
                          </a>
                          <a
                            href={api.exportSimulationUrl(item.id, "json")}
                            download
                            className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-bg-card px-2.5 py-1.5 text-[11px] font-medium text-text-primary hover:border-border-strong"
                          >
                            JSON
                          </a>
                          <Button
                            size="sm"
                            variant="danger"
                            aria-label={`Delete ${item.name}`}
                            onClick={() => deleteMutation.mutate(item.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  title="No saved scenarios yet"
                  description="Configure security controls in the What-If Risk Simulator and click Save Scenario to store, compare, duplicate, or export scenarios."
                  action={
                    <Button variant="primary" onClick={() => setSaveModalOpen(true)}>
                      Save Current Simulation
                    </Button>
                  }
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Save Scenario Modal */}
      <Modal
        open={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        title="Save What-If Scenario"
        description="Persist this non-mutating simulation configuration and projected metrics for side-by-side comparison and export."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (scenarioName.trim().length >= 2) {
              saveMutation.mutate();
            }
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="save-sim-name" className="block text-xs font-medium text-text-secondary">
              Scenario Name
            </label>
            <input
              id="save-sim-name"
              type="text"
              required
              minLength={2}
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              placeholder="e.g. Q3 Encryption & MFA Hardening Plan"
              className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="save-sim-desc" className="block text-xs font-medium text-text-secondary">
              Notes (Optional)
            </label>
            <textarea
              id="save-sim-desc"
              rows={2}
              value={scenarioDesc}
              onChange={(e) => setScenarioDesc(e.target.value)}
              placeholder="Document target business unit or budget assumption..."
              className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setSaveModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? "Saving..." : "Save Scenario"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
