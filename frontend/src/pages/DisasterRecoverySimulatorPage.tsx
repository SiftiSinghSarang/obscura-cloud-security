import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Flame,
  GitCompare,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Sparkles,
  XCircle,
} from "lucide-react";
import { DrTopologyCanvas } from "@/components/resilience/DrTopologyCanvas";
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
  type DrCompareResponse,
  type DrExerciseResponse,
  type DrSimulationResponse,
} from "@/lib/api";

type ActiveTab = "simulator" | "comparison" | "exercises";

export function DisasterRecoverySimulatorPage() {
  const { selectedScenarioSlug } = useApp();

  const [activeTab, setActiveTab] = useState<ActiveTab>("simulator");
  const [disasterType, setDisasterType] = useState("cloud_region_outage");
  const [recoveryStrategy, setRecoveryStrategy] = useState("warm_standby");
  const [failoverMode, setFailoverMode] = useState<"automatic" | "manual">("automatic");
  const [exerciseType, setExerciseType] = useState<
    "tabletop" | "walkthrough" | "parallel" | "full_interruption"
  >("tabletop");

  const [simResult, setSimResult] = useState<DrSimulationResponse | null>(null);
  const [compareResult, setCompareResult] = useState<DrCompareResponse | null>(null);
  const [exerciseResult, setExerciseResult] = useState<DrExerciseResponse | null>(null);

  // Playback state across 7 chronological recovery & failback stages
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const catalogQuery = useQuery({
    queryKey: ["dr-catalog", selectedScenarioSlug],
    queryFn: () => api.drCatalog(selectedScenarioSlug),
  });

  const simMutation = useMutation({
    mutationFn: () =>
      api.runDrSimulation({
        scenario: selectedScenarioSlug,
        disaster_type: disasterType,
        recovery_strategy: recoveryStrategy,
        failover_mode: failoverMode,
      }),
    onSuccess: (res) => {
      setSimResult(res);
      setStepIndex(0);
      setIsPlaying(true);
    },
  });

  const compareMutation = useMutation({
    mutationFn: () =>
      api.compareDrStrategies({
        scenario: selectedScenarioSlug,
        disaster_type: disasterType,
        failover_mode: failoverMode,
      }),
    onSuccess: (res) => setCompareResult(res),
  });

  const exerciseMutation = useMutation({
    mutationFn: () =>
      api.runDrExercise({
        scenario: selectedScenarioSlug,
        exercise_type: exerciseType,
        disaster_type: disasterType,
        recovery_strategy: recoveryStrategy,
      }),
    onSuccess: (res) => setExerciseResult(res),
  });

  // Auto-run initial simulation & comparison whenever scenario changes so the page is immediately rich
  useEffect(() => {
    setIsPlaying(false);
    setStepIndex(0);
    setExerciseResult(null);
    api
      .runDrSimulation({
        scenario: selectedScenarioSlug,
        disaster_type: disasterType,
        recovery_strategy: recoveryStrategy,
        failover_mode: failoverMode,
      })
      .then((res) => setSimResult(res))
      .catch(() => {
        /* surfaced on manual trigger */
      });
    api
      .compareDrStrategies({
        scenario: selectedScenarioSlug,
        disaster_type: disasterType,
        failover_mode: failoverMode,
      })
      .then((res) => setCompareResult(res))
      .catch(() => {
        /* surfaced on manual trigger */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedScenarioSlug]);

  // Playback timer advancing through the 7 stages
  useEffect(() => {
    if (!isPlaying || !simResult) return;
    if (stepIndex >= simResult.timeline.length - 1) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setStepIndex((prev) => Math.min(simResult.timeline.length - 1, prev + 1));
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [isPlaying, stepIndex, simResult]);

  if (catalogQuery.isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (catalogQuery.isError || !catalogQuery.data) {
    return (
      <ErrorAlert
        message={
          catalogQuery.error instanceof Error
            ? catalogQuery.error.message
            : "Failed to load Disaster Recovery Simulator catalog."
        }
        onRetry={() => void catalogQuery.refetch()}
      />
    );
  }

  const catalog = catalogQuery.data;
  const activeStage = simResult?.timeline[stepIndex] ?? simResult?.timeline[0];

  const handleReset = () => {
    setIsPlaying(false);
    setStepIndex(0);
    setDisasterType("cloud_region_outage");
    setRecoveryStrategy("warm_standby");
    setFailoverMode("automatic");
  };

  return (
    <div className="space-y-6">
      {/* Virtual Safety Disclaimer */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-burgundy/25 bg-brand-blush/50 px-4 py-3 text-xs text-text-primary">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-brand-burgundy shrink-0" />
          <span>{catalog.virtual_disclaimer}</span>
        </div>
        <Badge variant="accent">
          {catalog.baseline_context.single_points_of_failure} SPOFs ·{" "}
          {catalog.baseline_context.broken_backup_chains} Broken Chains ·{" "}
          {catalog.baseline_context.immutability_coverage_pct}% Immutable
        </Badge>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border-subtle pb-3">
        {(
          [
            { id: "simulator", label: "Failover & Failback Simulator", icon: Flame },
            { id: "comparison", label: "Strategy Comparison (6 Models)", icon: GitCompare },
            { id: "exercises", label: "Virtual DR Exercises", icon: ClipboardList },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "bg-brand-burgundy text-white shadow-sm"
                  : "border border-border-subtle bg-bg-card text-text-secondary hover:text-text-primary"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Shared Disaster & Strategy Control Bar */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-4 p-5 lg:grid-cols-4">
          <div>
            <label htmlFor="dr-disaster-select" className="block text-[11px] font-semibold text-text-secondary">
              Fictional Disaster Scenario (9)
            </label>
            <select
              id="dr-disaster-select"
              value={disasterType}
              onChange={(e) => setDisasterType(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary"
            >
              {catalog.disasters.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dr-strategy-select" className="block text-[11px] font-semibold text-text-secondary">
              Recovery Strategy (6)
            </label>
            <select
              id="dr-strategy-select"
              value={recoveryStrategy}
              onChange={(e) => setRecoveryStrategy(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary"
            >
              {catalog.strategies.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.tier})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dr-failover-mode" className="block text-[11px] font-semibold text-text-secondary">
              Failover Orchestration Mode
            </label>
            <select
              id="dr-failover-mode"
              value={failoverMode}
              onChange={(e) => setFailoverMode(e.target.value as "automatic" | "manual")}
              className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary"
            >
              <option value="automatic">Automatic Failover (Health Quorum)</option>
              <option value="manual">Manual Failover (Operator Approval)</option>
            </select>
          </div>

          <div className="flex items-end gap-2">
            <Button
              variant="primary"
              className="flex-1"
              disabled={simMutation.isPending || compareMutation.isPending}
              onClick={() => {
                simMutation.mutate();
                compareMutation.mutate();
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Run DR Simulation
            </Button>
            <Button variant="secondary" onClick={handleReset} aria-label="Reset DR controls">
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* =================================================================== */}
      {/* TAB 1: LIVE FAILOVER & FAILBACK SIMULATOR                           */}
      {/* =================================================================== */}
      {activeTab === "simulator" && simResult && activeStage && (
        <div className="space-y-6">
          {/* Deep Plum Live Outcome Banner */}
          <div className="rounded-2xl bg-brand-plum p-6 text-white shadow-plum">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white/15 px-3 py-0.5 font-mono text-[10px] uppercase tracking-widest text-brand-apricot">
                    {simResult.disaster.category} · {simResult.failover_mode} failover
                  </span>
                  <span className="rounded-full border border-white/20 px-2.5 py-0.5 text-[11px] text-brand-blush">
                    Strategy: {simResult.strategy.name}
                  </span>
                </div>
                <h2 className="font-serif text-2xl font-semibold">{simResult.disaster.name}</h2>
                <p className="text-xs text-brand-blush/90">{simResult.disaster.description}</p>
              </div>

              {/* Playback Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setIsPlaying((prev) => !prev)}
                  className="border-white/25 bg-white/15 text-white hover:bg-white/25"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {isPlaying ? "Pause" : "Play"}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setIsPlaying(false);
                    setStepIndex((prev) => (prev + 1) % simResult.timeline.length);
                  }}
                  className="border-white/25 bg-white/10 text-white hover:bg-white/20"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  Next Stage
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setStepIndex(0);
                    setIsPlaying(true);
                  }}
                  className="border-white/25 bg-white/10 text-white hover:bg-white/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restart
                </Button>
              </div>
            </div>

            {/* Key Simulated KPIs */}
            <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/15 pt-4 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: "Simulated RTO", val: `${simResult.metrics.simulated_recovery_minutes}m` },
                { label: "Est. Data Loss (RPO)", val: `${simResult.metrics.estimated_data_loss_minutes}m` },
                { label: "Full Failback", val: `${simResult.metrics.full_failback_minutes}m` },
                { label: "Services Restored", val: `${simResult.metrics.services_restored_pct}%` },
                {
                  label: "RTO / RPO Met",
                  val: `${simResult.metrics.rto_compliance_pct}% / ${simResult.metrics.rpo_compliance_pct}%`,
                },
                {
                  label: "Est. Downtime Cost",
                  val: `$${simResult.metrics.estimated_downtime_cost_usd.toLocaleString()}`,
                },
              ].map((m) => (
                <div key={m.label} className="rounded-xl bg-white/10 px-3 py-2.5">
                  <p className="text-[10.5px] text-brand-blush/80">{m.label}</p>
                  <p className="mt-0.5 font-serif text-lg font-semibold text-white">{m.val}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Animated Infrastructure Visualization */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Interactive Failover &amp; Failback Topology</CardTitle>
                <CardDescription>
                  Step {stepIndex + 1} of {simResult.timeline.length}: {activeStage.summary}
                </CardDescription>
              </div>
              <div className="w-44">
                <div className="flex justify-between font-mono text-[10px] text-text-muted">
                  <span>Recovery Progress</span>
                  <span>
                    {Math.round(((stepIndex + 1) / simResult.timeline.length) * 100)}%
                  </span>
                </div>
                <div className="mt-1 h-2 w-full rounded-full bg-bg-elevated overflow-hidden">
                  <div
                    className="h-full rounded-full bg-brand-burgundy transition-all duration-500"
                    style={{
                      width: `${Math.round(((stepIndex + 1) / simResult.timeline.length) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <DrTopologyCanvas
                nodes={activeStage.nodes}
                edges={activeStage.edges}
                phaseTitle={activeStage.title}
                phaseTag={activeStage.phase_tag}
                elapsedMinutes={activeStage.elapsed_minutes}
              />
            </CardContent>
          </Card>

          {/* Interactive 7-Stage Chronological Recovery Timeline */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Chronological Recovery &amp; Failback Timeline</CardTitle>
                <CardDescription>
                  Select any milestone to inspect exact infrastructure operational states and traffic redirection.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-7">
                {simResult.timeline.map((stage) => {
                  const isCurrent = stage.step_index === stepIndex;
                  const isCompleted = stage.step_index < stepIndex;
                  return (
                    <button
                      key={stage.phase_key}
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setStepIndex(stage.step_index);
                      }}
                      className={`rounded-xl border p-3 text-left transition-all ${
                        isCurrent
                          ? "border-brand-burgundy bg-brand-blush/60 shadow-sm ring-2 ring-brand-lavender/50"
                          : isCompleted
                            ? "border-[#BEDEC9] bg-[#E8F3EC]/55"
                            : "border-border-subtle bg-bg-primary hover:bg-bg-elevated"
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className="font-semibold text-brand-burgundy">
                          T+{stage.elapsed_minutes}m
                        </span>
                        <span className="text-text-muted">+{stage.step_duration_minutes}m</span>
                      </div>
                      <p className="mt-1 text-xs font-semibold text-text-primary leading-snug">
                        {stage.title}
                      </p>
                      <p className="mt-1 text-[10px] text-text-secondary line-clamp-2">
                        {stage.summary}
                      </p>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Service RTO & RPO Target Comparison + Assumptions */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <div>
                  <CardTitle>
                    Business Service RTO &amp; RPO Verification
                    <TermTooltip term="RTO" />
                    <TermTooltip term="RPO" />
                  </CardTitle>
                  <CardDescription>
                    Actual simulated recovery duration and data loss compared against configured service targets.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-bg-elevated text-[11px] text-text-secondary">
                    <tr>
                      <th className="px-3 py-2">Service</th>
                      <th className="px-3 py-2">Target vs Sim RTO</th>
                      <th className="px-3 py-2">Target vs Sim RPO</th>
                      <th className="px-3 py-2">MTPD Check</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle font-mono">
                    {simResult.service_outcomes.map((svc) => (
                      <tr key={svc.service_uid} className="hover:bg-bg-elevated/40">
                        <td className="px-3 py-2 font-sans">
                          <p className="font-semibold text-text-primary">{svc.name}</p>
                          <p className="font-mono text-[10px] text-text-muted">
                            P{svc.recovery_priority} · {svc.business_criticality}
                          </p>
                        </td>
                        <td className="px-3 py-2">
                          <span>
                            {svc.target_rto_minutes}m / {svc.simulated_rto_minutes}m
                          </span>{" "}
                          <Badge variant={svc.rto_compliant ? "secure" : "critical"}>
                            {svc.rto_compliant ? "Met" : "Breach"}
                          </Badge>
                        </td>
                        <td className="px-3 py-2">
                          <span>
                            {svc.target_rpo_minutes}m / {svc.simulated_rpo_minutes}m
                          </span>{" "}
                          <Badge variant={svc.rpo_compliant ? "secure" : "critical"}>
                            {svc.rpo_compliant ? "Met" : "Breach"}
                          </Badge>
                        </td>
                        <td className="px-3 py-2">
                          {svc.exceeds_mtpd ? (
                            <Badge variant="critical">Exceeds {svc.mtpd_minutes}m MTPD</Badge>
                          ) : (
                            <Badge variant="secure">Within {svc.mtpd_minutes}m</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Documented Simulation Assumptions</CardTitle>
                  <CardDescription>Transparent model inputs &amp; penalties.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="rounded-xl border border-border-subtle bg-bg-primary p-3 space-y-1 font-mono text-[11px]">
                  <p>
                    Backup Chain Penalty:{" "}
                    <strong className="text-brand-burgundy">
                      +{simResult.metrics.backup_chain_penalty_minutes}m
                    </strong>
                  </p>
                  <p>
                    Immutability Gap Penalty:{" "}
                    <strong className="text-brand-burgundy">
                      +{simResult.metrics.immutability_penalty_minutes}m
                    </strong>
                  </p>
                  <p>
                    Remaining Operational Risk:{" "}
                    <strong className="text-[#9F1D35]">
                      {simResult.metrics.remaining_operational_risk}/100
                    </strong>
                  </p>
                </div>
                <ul className="list-disc pl-4 space-y-1.5 text-text-secondary">
                  {simResult.assumptions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: 6-STRATEGY RECOVERY COMPARISON DASHBOARD                     */}
      {/* =================================================================== */}
      {activeTab === "comparison" && compareResult && (
        <div className="space-y-6">
          {/* Explainable Multi-Angle Recommendations */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {compareResult.recommendations.map((rec) => (
              <Card key={rec.angle} className="p-4 border-brand-burgundy/20">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-brand-purple">
                  {rec.angle}
                </p>
                <p className="mt-1 font-serif text-lg font-semibold text-brand-burgundy">
                  {rec.strategy}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
                  {rec.rationale}
                </p>
              </Card>
            ))}
          </div>

          {/* Comparative Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Recovery Duration (RTO) vs. Data Loss (RPO)</CardTitle>
                  <CardDescription>
                    Identical starting conditions for {compareResult.disaster.name} ({compareResult.failover_mode} failover).
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={compareResult.comparisons}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                    <XAxis dataKey="short_label" tick={{ fontSize: 10.5, fill: "#795D70" }} />
                    <YAxis unit="m" tick={{ fontSize: 11, fill: "#795D70" }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="recovery_duration_minutes" name="Recovery Duration (m)" fill="#501B3D" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="estimated_data_loss_minutes" name="Est. Data Loss (m)" fill="#FFAB65" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Estimated Downtime Cost vs. Monthly DR Infrastructure Cost</CardTitle>
                  <CardDescription>
                    Trade-off between ongoing standby infrastructure spend and single-incident outage cost (USD).
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={compareResult.comparisons}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                    <XAxis dataKey="short_label" tick={{ fontSize: 10.5, fill: "#795D70" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#795D70" }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="estimated_downtime_cost_usd" name="Downtime Cost ($)" fill="#9F1D35" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="monthly_infrastructure_cost_usd" name="Monthly DR Infra ($)" fill="#C99AE5" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Complete 8-Metric Comparison Table */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Recovery Strategy Comparison Matrix</CardTitle>
                <CardDescription>
                  Click any strategy row to load it directly into the live Failover &amp; Failback Simulator.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-bg-elevated text-[11px] text-text-secondary">
                  <tr>
                    <th className="px-3 py-2.5">Strategy</th>
                    <th className="px-3 py-2.5">Recovery</th>
                    <th className="px-3 py-2.5">Data Loss</th>
                    <th className="px-3 py-2.5">Downtime Cost</th>
                    <th className="px-3 py-2.5">DR Infra / mo</th>
                    <th className="px-3 py-2.5">Restored %</th>
                    <th className="px-3 py-2.5">RTO / RPO Met</th>
                    <th className="px-3 py-2.5">Residual Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle font-mono">
                  {compareResult.comparisons.map((row) => (
                    <tr
                      key={row.strategy_id}
                      onClick={() => {
                        setRecoveryStrategy(row.strategy_id);
                        setActiveTab("simulator");
                        api
                          .runDrSimulation({
                            scenario: selectedScenarioSlug,
                            disaster_type: disasterType,
                            recovery_strategy: row.strategy_id,
                            failover_mode: failoverMode,
                          })
                          .then((res) => {
                            setSimResult(res);
                            setStepIndex(0);
                          })
                          .catch(() => undefined);
                      }}
                      className="cursor-pointer hover:bg-bg-elevated/60"
                    >
                      <td className="px-3 py-2.5 font-sans">
                        <p className="font-semibold text-brand-burgundy">{row.strategy_name}</p>
                        <p className="text-[10.5px] text-text-muted">{row.tier}</p>
                      </td>
                      <td className="px-3 py-2.5">{row.recovery_duration_minutes}m</td>
                      <td className="px-3 py-2.5">{row.estimated_data_loss_minutes}m</td>
                      <td className="px-3 py-2.5">${row.estimated_downtime_cost_usd.toLocaleString()}</td>
                      <td className="px-3 py-2.5">${row.monthly_infrastructure_cost_usd.toLocaleString()}</td>
                      <td className="px-3 py-2.5">{row.services_restored_pct}%</td>
                      <td className="px-3 py-2.5">
                        {row.rto_compliance_pct}% / {row.rpo_compliance_pct}%
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge
                          variant={
                            row.remaining_operational_risk < 25
                              ? "secure"
                              : row.remaining_operational_risk < 55
                                ? "medium"
                                : "critical"
                          }
                        >
                          {row.remaining_operational_risk}/100
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: VIRTUAL DISASTER RECOVERY EXERCISES                          */}
      {/* =================================================================== */}
      {activeTab === "exercises" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {catalog.exercises.map((ex) => {
              const selected = exerciseType === ex.id;
              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => setExerciseType(ex.id)}
                  className={`rounded-xl border p-4 text-left transition-all ${
                    selected
                      ? "border-brand-burgundy bg-brand-blush/55 ring-2 ring-brand-lavender/50"
                      : "border-border-subtle bg-bg-card hover:border-border-strong"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-serif text-base font-semibold text-text-primary">
                      {ex.name}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-brand-purple">
                    {ex.disruption_level} · {ex.recommended_cadence}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-text-secondary">
                    {ex.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              onClick={() => exerciseMutation.mutate()}
              disabled={exerciseMutation.isPending}
            >
              <Play className="h-3.5 w-3.5" />
              Run Virtual {catalog.exercises.find((e) => e.id === exerciseType)?.name}
            </Button>
            <span className="text-xs text-text-muted">
              Evaluated entirely virtually against current scenario synthetic data — zero disruption to real systems.
            </span>
          </div>

          {exerciseResult && (
            <Card className="border-brand-burgundy/25">
              <CardHeader>
                <div>
                  <CardTitle>
                    {exerciseResult.exercise.name} Debrief — {exerciseResult.disaster.name}
                  </CardTitle>
                  <CardDescription>{exerciseResult.virtual_safety_notice}</CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      exerciseResult.readiness_score >= 80
                        ? "secure"
                        : exerciseResult.readiness_score >= 55
                          ? "medium"
                          : "critical"
                    }
                  >
                    {exerciseResult.readiness_score}/100 · {exerciseResult.outcome_label}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {exerciseResult.checkpoints.map((cp) => (
                  <div
                    key={cp.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border-subtle bg-bg-primary p-3.5 text-xs"
                  >
                    <div className="space-y-1 max-w-2xl">
                      <p className="font-semibold text-text-primary flex items-center gap-1.5">
                        {cp.status === "pass" ? (
                          <CheckCircle2 className="h-4 w-4 text-[#216944]" />
                        ) : cp.status === "warning" ? (
                          <AlertTriangle className="h-4 w-4 text-[#A84A12]" />
                        ) : (
                          <XCircle className="h-4 w-4 text-[#9F1D35]" />
                        )}
                        {cp.title}
                      </p>
                      <p className="text-text-secondary">{cp.finding}</p>
                      <p className="font-mono text-[11px] text-brand-burgundy">
                        Recommended Action: {cp.action}
                      </p>
                    </div>
                    <Badge
                      variant={
                        cp.status === "pass"
                          ? "secure"
                          : cp.status === "warning"
                            ? "medium"
                            : "critical"
                      }
                      className="uppercase"
                    >
                      {cp.status}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
