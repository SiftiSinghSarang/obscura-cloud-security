import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  HelpCircle,
  HeartPulse,
  RefreshCw,
  Sliders,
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
  Modal,
  Skeleton,
} from "@/components/ui/primitives";
import { useApp } from "@/context/AppContext";
import { api, type ResilienceReadinessScore } from "@/lib/api";

const PALETTE = ["#501B3D", "#7B2465", "#C99AE5", "#FFAB65", "#9F1D35", "#216944"];

function ReadinessGauge({ score, tier }: { score: number; tier: string }) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative flex h-36 w-36 items-center justify-center shrink-0">
      <svg className="h-36 w-36 -rotate-90" viewBox="0 0 140 140" aria-label={`Resilience score ${score} out of 100`}>
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="rgba(243, 223, 226, 0.22)"
          strokeWidth="11"
        />
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="#FFAB65"
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-serif text-3xl font-bold text-white">{score.toFixed(1)}</span>
        <span className="font-mono text-[10px] uppercase tracking-widest text-brand-apricot">
          {tier}
        </span>
      </div>
    </div>
  );
}

export function ResilienceOverviewPage() {
  const { selectedScenarioSlug } = useApp();
  const [whyOpen, setWhyOpen] = useState(false);
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [liveReadiness, setLiveReadiness] = useState<ResilienceReadinessScore | null>(null);
  const [weightNotice, setWeightNotice] = useState<string | null>(null);

  const [weights, setWeights] = useState({
    w_backup_coverage: 20,
    w_rto_compliance: 20,
    w_rpo_compliance: 20,
    w_redundancy: 15,
    w_restoration_testing: 15,
    w_dependency_resilience: 10,
  });

  // Availability calculator state
  const [topology, setTopology] = useState<"parallel" | "series">("parallel");
  const [compA, setCompA] = useState(99.9);
  const [compB, setCompB] = useState(99.9);
  const [beta, setBeta] = useState(0.05);

  const overviewQuery = useQuery({
    queryKey: ["resilience-overview", selectedScenarioSlug],
    queryFn: () => api.resilienceOverview(selectedScenarioSlug),
  });

  useEffect(() => {
    setLiveReadiness(null);
    setWeightNotice(null);
  }, [selectedScenarioSlug]);

  const weightMutation = useMutation({
    mutationFn: () =>
      api.updateResilienceWeights({
        w_backup_coverage: weights.w_backup_coverage / 100,
        w_rto_compliance: weights.w_rto_compliance / 100,
        w_rpo_compliance: weights.w_rpo_compliance / 100,
        w_redundancy: weights.w_redundancy / 100,
        w_restoration_testing: weights.w_restoration_testing / 100,
        w_dependency_resilience: weights.w_dependency_resilience / 100,
        scenario: selectedScenarioSlug,
      }),
    onSuccess: (res) => {
      setLiveReadiness(res.readiness);
      setWeightNotice(
        res.simulated_only
          ? "Recalculated in isolated read-only demo session (baseline DB unchanged)."
          : "Updated experimental resilience score weights and logged to audit trail.",
      );
    },
  });

  const calcMutation = useMutation({
    mutationFn: () =>
      api.runAvailabilityCalculator({
        component_availabilities_pct: [compA, compB],
        topology,
        shared_failure_beta: beta,
      }),
  });

  useEffect(() => {
    calcMutation.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const weightSum = useMemo(
    () =>
      weights.w_backup_coverage +
      weights.w_rto_compliance +
      weights.w_rpo_compliance +
      weights.w_redundancy +
      weights.w_restoration_testing +
      weights.w_dependency_resilience,
    [weights],
  );

  if (overviewQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-52 w-full" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <ErrorAlert
        message={overviewQuery.error instanceof Error ? overviewQuery.error.message : "Failed to load resilience overview."}
        onRetry={() => void overviewQuery.refetch()}
      />
    );
  }

  const data = overviewQuery.data;
  const readiness = liveReadiness ?? data.readiness;
  const k = data.kpis;

  const backupHealthChart = [
    { name: "Verified Restorable", count: data.backup_health.verified_restorable, fill: "#216944" },
    { name: "Succeeded (Untested)", count: data.backup_health.untested_succeeded, fill: "#FFAB65" },
    { name: "Failed Jobs", count: data.backup_health.failed, fill: "#9F1D35" },
    { name: "Broken Chains", count: data.backup_health.broken_chains, fill: "#7B2465" },
  ];

  return (
    <div className="space-y-6">
      {/* Experimental Model & Synthetic Disclaimer */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-brand-blush/45 px-4 py-3 text-xs text-text-secondary">
        <div className="flex items-center gap-2">
          <HeartPulse className="h-4 w-4 text-brand-burgundy shrink-0" />
          <span>{readiness.experimental_disclaimer}</span>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/resilience/backups" className="font-semibold text-brand-burgundy hover:underline">
            Backup Governance →
          </Link>
          <Link to="/resilience/recovery-planning" className="font-semibold text-brand-burgundy hover:underline">
            Recovery Planning →
          </Link>
        </div>
      </div>

      {/* Deep Plum Resilience Readiness Hero Card */}
      <div className="relative overflow-hidden rounded-2xl bg-brand-plum p-6 text-white shadow-plum lg:p-8">
        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <ReadinessGauge score={readiness.score} tier={readiness.tier} />
            <div className="space-y-2 max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/15 px-3 py-0.5 font-mono text-[10px] uppercase tracking-widest text-brand-apricot">
                  Experimental Resilience Readiness Model
                </span>
                <span className="rounded-full border border-white/20 px-2.5 py-0.5 text-[11px] text-brand-blush">
                  Confidence: {readiness.confidence_level}
                </span>
              </div>
              <h2 className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">
                {data.scenario_name} Resilience Posture
              </h2>
              <p className="text-xs leading-relaxed text-brand-blush/90">
                {readiness.why_this_score}
              </p>
              <p className="font-mono text-[10.5px] text-brand-lavender/90">
                Separate from OBSCURA Cybersecurity Risk Score · Projected after top 3 improvements:{" "}
                <strong className="text-brand-apricot">
                  {readiness.projected_score_after_improvements.toFixed(1)}/100
                </strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Button
              variant="secondary"
              onClick={() => setWhyOpen(true)}
              className="border-white/25 bg-white/10 text-white hover:bg-white/20"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              Why this score?
            </Button>
            <Button
              variant="secondary"
              onClick={() => setWeightsOpen((prev) => !prev)}
              className="border-white/25 bg-white/10 text-white hover:bg-white/20"
            >
              <Sliders className="h-3.5 w-3.5" />
              Configure Weights
            </Button>
          </div>
        </div>

        {/* Factor Strip */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/15 pt-5 sm:grid-cols-3 lg:grid-cols-6">
          {readiness.factors.map((f) => (
            <div key={f.key} className="rounded-xl bg-white/10 px-3 py-2.5">
              <p className="text-[10.5px] text-brand-blush/85">{f.label}</p>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="font-serif text-lg font-semibold text-white">
                  {f.raw_score.toFixed(1)}%
                </span>
                <span className="font-mono text-[10px] text-brand-apricot">
                  ×{(f.weight * 100).toFixed(0)}%
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Configurable Weights Panel */}
      {weightsOpen && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Configure Experimental Resilience Score Weights</CardTitle>
              <CardDescription>
                Weights must sum to 100%. Adjust to test sensitivity of the readiness score independently from security risk.
              </CardDescription>
            </div>
            <Badge variant={weightSum === 100 ? "secure" : "critical"}>
              Total: {weightSum}%
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  ["w_backup_coverage", "Backup Coverage"],
                  ["w_rto_compliance", "RTO Compliance"],
                  ["w_rpo_compliance", "RPO Compliance"],
                  ["w_redundancy", "Infrastructure Redundancy"],
                  ["w_restoration_testing", "Restoration Testing"],
                  ["w_dependency_resilience", "Dependency Resilience"],
                ] as const
              ).map(([field, label]) => (
                <div key={field} className="rounded-lg border border-border-subtle bg-bg-primary p-3">
                  <div className="flex justify-between text-xs font-medium">
                    <span>{label}</span>
                    <span className="font-mono text-brand-burgundy">{weights[field]}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    step={5}
                    value={weights[field]}
                    onChange={(e) =>
                      setWeights((prev) => ({ ...prev, [field]: Number(e.target.value) }))
                    }
                    className="mt-2 w-full accent-brand-burgundy"
                  />
                </div>
              ))}
            </div>
            {weightNotice && (
              <p className="text-xs text-[#216944] font-medium">{weightNotice}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                disabled={weightSum !== 100 || weightMutation.isPending}
                onClick={() => weightMutation.mutate()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Recalculate Readiness Score
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  setWeights({
                    w_backup_coverage: 20,
                    w_rto_compliance: 20,
                    w_rpo_compliance: 20,
                    w_redundancy: 15,
                    w_restoration_testing: 15,
                    w_dependency_resilience: 10,
                  })
                }
              >
                Reset Default Weights
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 10 Core Resilience KPI Cards */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-5">
        {[
          {
            label: "Measured Availability",
            value: `${k.measured_availability_pct.toFixed(3)}%`,
            sub: "Synthetic fleet mean",
            term: "MTBF",
          },
          {
            label: "Backup Coverage",
            value: `${k.backup_coverage_pct.toFixed(1)}%`,
            sub: `${k.verified_restorable_jobs} verified restorable`,
            term: "3-2-1",
          },
          {
            label: "Recovery Readiness",
            value: `${k.recovery_readiness_pct.toFixed(1)}%`,
            sub: "RTO + RPO + Restore tests",
            term: "Verified Restorable",
          },
          {
            label: "Redundancy Coverage",
            value: `${k.redundancy_coverage_pct.toFixed(1)}%`,
            sub: "Multi-zone / multi-replica",
          },
          {
            label: "Single Points of Failure",
            value: String(k.single_points_of_failure),
            sub: "Active critical/high SPOFs",
            term: "SPOF",
            alert: k.single_points_of_failure > 0,
          },
          {
            label: "RTO Compliance",
            value: `${k.rto_compliance_pct.toFixed(1)}%`,
            sub: "Services meeting target RTO",
            term: "RTO",
          },
          {
            label: "RPO Compliance",
            value: `${k.rpo_compliance_pct.toFixed(1)}%`,
            sub: "Services meeting target RPO",
            term: "RPO",
          },
          {
            label: "Failed Backup Jobs",
            value: String(k.failed_backup_jobs),
            sub: `${k.backup_success_rate_pct}% job success rate`,
            alert: k.failed_backup_jobs > 0,
          },
          {
            label: "Critical w/o DR Plan",
            value: String(k.critical_resources_without_recovery_plan),
            sub: "Unlinked critical assets",
            alert: k.critical_resources_without_recovery_plan > 0,
          },
          {
            label: "Readiness Score",
            value: `${readiness.score.toFixed(1)}/100`,
            sub: readiness.tier,
          },
        ].map((item) => (
          <Card key={item.label} className="p-4">
            <p className="text-[11px] font-medium text-text-secondary">
              {item.label}
              {item.term && <TermTooltip term={item.term} />}
            </p>
            <p
              className={`mt-1.5 font-serif text-2xl font-semibold ${
                item.alert ? "text-[#9F1D35]" : "text-text-primary"
              }`}
            >
              {item.value}
            </p>
            <p className="mt-0.5 text-[11px] text-text-muted">{item.sub}</p>
          </Card>
        ))}
      </div>

      {/* Row 1 Charts: Availability Trend + Backup Health */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>90-Day Synthetic Availability Trend</CardTitle>
              <CardDescription>
                Weekly availability trajectory incorporating simulated outage durations (Apricot trend line).
              </CardDescription>
            </div>
            <Badge variant="accent">Deterministic Seed {data.scenario_seed}</Badge>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.availability_trend}>
                <defs>
                  <linearGradient id="availApricot" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FFAB65" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#FFAB65" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#795D70" }} />
                <YAxis domain={[98.5, 100]} tick={{ fontSize: 11, fill: "#795D70" }} unit="%" />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="availability_pct"
                  name="Availability %"
                  stroke="#FFAB65"
                  strokeWidth={2.5}
                  fill="url(#availApricot)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Backup Success vs. Restorability</CardTitle>
              <CardDescription>
                Succeeded backups vs. verified restoration drills.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={backupHealthChart} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                <XAxis type="number" tick={{ fontSize: 11, fill: "#795D70" }} />
                <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 10, fill: "#350C28" }} />
                <Tooltip />
                <Bar dataKey="count" radius={[0, 6, 6, 0]}>
                  {backupHealthChart.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Row 2 Charts: Redundancy Distribution + Cloud Provider Resilience Comparison */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Resource Redundancy Distribution</CardTitle>
              <CardDescription>
                Breakdown across Active-Active, Multi-Zone, Standby, and Single-Instance models.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.redundancy_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#795D70" }} angle={-18} textAnchor="end" height={54} />
                <YAxis tick={{ fontSize: 11, fill: "#795D70" }} />
                <Tooltip />
                <Bar dataKey="count" name="Resources" radius={[6, 6, 0, 0]}>
                  {data.redundancy_distribution.map((row, idx) => (
                    <Cell key={row.model} fill={PALETTE[idx % PALETTE.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Cloud Provider Resilience Comparison</CardTitle>
              <CardDescription>
                Redundancy coverage and backup job success rate across AWS, Azure, and GCP.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.provider_comparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#795D70" }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#795D70" }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="redundancy_pct" name="Redundancy %" fill="#501B3D" radius={[6, 6, 0, 0]} />
                <Bar dataKey="backup_success_pct" name="Backup Success %" fill="#C99AE5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Recovery Readiness Heatmap & Historical Outage Timeline */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recovery Readiness Heatmap</CardTitle>
              <CardDescription>
                Provider × Business Criticality resilience readiness score (Redundancy + Backups + SPOF-free ratio).
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {data.recovery_readiness_heatmap.map((cell) => {
                const bg =
                  cell.readiness_pct >= 75
                    ? "bg-[#E8F3EC] border-[#BEDEC9] text-[#216944]"
                    : cell.readiness_pct >= 55
                      ? "bg-[#FBF2DA] border-[#ECD69B] text-[#8B5E0B]"
                      : "bg-[#FBE3E6] border-[#EDBBC4] text-[#9F1D35]";
                return (
                  <div key={`${cell.provider}-${cell.criticality}`} className={`rounded-xl border p-3 ${bg}`}>
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase">
                      <span>{cell.provider}</span>
                      <span>{cell.criticality}</span>
                    </div>
                    <p className="mt-1 font-serif text-xl font-bold">{cell.readiness_pct}%</p>
                    <p className="text-[10px] opacity-85">
                      {cell.resource_count} assets · {cell.spof_count} SPOF
                    </p>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Historical Synthetic Outage Timeline</CardTitle>
              <CardDescription>
                Recent 90-day simulated failure events and automatic failover outcomes.
              </CardDescription>
            </div>
            <Badge variant="neutral">{data.outage_timeline.length} Events</Badge>
          </CardHeader>
          <CardContent className="max-h-72 overflow-y-auto divide-y divide-border-subtle">
            {data.outage_timeline.map((ev) => (
              <div key={ev.event_uid} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-semibold text-brand-purple">
                      {ev.event_uid}
                    </span>
                    <span className="text-xs font-semibold text-text-primary">{ev.service_name}</span>
                  </div>
                  <Badge variant={ev.recovered_via_failover ? "secure" : "high"}>
                    {ev.duration_minutes}m · {ev.recovered_via_failover ? "Auto-Failover" : "Manual Recovery"}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-text-secondary">{ev.summary}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Interactive Availability Calculator & Exact SLA Downtime Table */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-brand-burgundy" />
              Interactive Availability &amp; Shared Failure-Domain Calculator
              <TermTooltip term="Shared Failure Domain" />
            </CardTitle>
            <CardDescription>
              Contrast idealized independent availability against correlated common-cause failures (β-factor), alongside exact annual downtime benchmarks (365.25 days/year).
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="calc-topology" className="block text-[11px] font-semibold text-text-secondary">
                  Topology
                </label>
                <select
                  id="calc-topology"
                  value={topology}
                  onChange={(e) => setTopology(e.target.value as "parallel" | "series")}
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 text-xs"
                >
                  <option value="parallel">Parallel (Redundant)</option>
                  <option value="series">Series (Dependent)</option>
                </select>
              </div>
              <div>
                <label htmlFor="calc-comp-a" className="block text-[11px] font-semibold text-text-secondary">
                  Component A (%)
                </label>
                <input
                  id="calc-comp-a"
                  type="number"
                  step="0.01"
                  min={90}
                  max={99.999}
                  value={compA}
                  onChange={(e) => setCompA(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="calc-comp-b" className="block text-[11px] font-semibold text-text-secondary">
                  Component B (%)
                </label>
                <input
                  id="calc-comp-b"
                  type="number"
                  step="0.01"
                  min={90}
                  max={99.999}
                  value={compB}
                  onChange={(e) => setCompB(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="font-medium text-text-secondary">
                  Shared Failure-Domain Correlation (β)
                </span>
                <span className="font-mono font-semibold text-brand-burgundy">{beta.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={0.4}
                step={0.01}
                value={beta}
                onChange={(e) => setBeta(Number(e.target.value))}
                className="mt-1 w-full accent-brand-burgundy"
              />
            </div>

            <Button variant="primary" onClick={() => calcMutation.mutate()} disabled={calcMutation.isPending}>
              Calculate Composite Availability
            </Button>

            {calcMutation.data && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border-subtle bg-bg-primary p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                    Ideal Independent Model
                  </p>
                  <p className="mt-1 font-serif text-2xl font-bold text-brand-burgundy">
                    {calcMutation.data.ideal_independent.availability_pct}%
                  </p>
                  <p className="font-mono text-xs text-text-secondary">
                    {calcMutation.data.ideal_independent.human_readable_annual}
                  </p>
                </div>
                <div className="rounded-xl border border-brand-burgundy/30 bg-brand-blush/40 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-burgundy">
                    With Shared Failure Domain (β={calcMutation.data.shared_failure_beta})
                  </p>
                  <p className="mt-1 font-serif text-2xl font-bold text-brand-plum">
                    {calcMutation.data.with_shared_failure_domain.availability_pct}%
                  </p>
                  <p className="font-mono text-xs text-text-secondary">
                    {calcMutation.data.with_shared_failure_domain.human_readable_annual}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold text-text-primary">
              Standard Availability SLA Benchmarks (365.25 days = 525,960 min/year)
            </p>
            <div className="overflow-x-auto rounded-xl border border-border-subtle">
              <table className="w-full text-left text-xs">
                <thead className="bg-bg-elevated text-[11px] text-text-secondary">
                  <tr>
                    <th className="px-3 py-2">Availability</th>
                    <th className="px-3 py-2">Annual Downtime</th>
                    <th className="px-3 py-2">Monthly Avg</th>
                    <th className="px-3 py-2">Daily Avg</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle font-mono">
                  {data.sla_reference_table.map((row) => (
                    <tr key={row.nines_label} className="hover:bg-bg-elevated/50">
                      <td className="px-3 py-2 font-semibold text-brand-burgundy">{row.nines_label}</td>
                      <td className="px-3 py-2">{row.human_readable_annual}</td>
                      <td className="px-3 py-2">{row.monthly_downtime_minutes}m</td>
                      <td className="px-3 py-2">{row.daily_downtime_seconds}s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] leading-relaxed text-text-muted">
              Note: Real cloud regions share failure domains (control planes, DNS, IAM, CI/CD rollouts). Ideal independent parallel math overstates true resilience unless β &gt; 0 is modeled.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Why This Score Modal */}
      <Modal
        open={whyOpen}
        onClose={() => setWhyOpen(false)}
        size="lg"
        title="Why This Experimental Resilience Score?"
        description="Transparent 6-factor breakdown, missing evidence disclosure, and projected uplift."
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-border-subtle bg-bg-primary p-3.5 font-mono text-[11px] text-brand-burgundy">
            {readiness.formula}
          </div>

          <div className="space-y-2">
            {readiness.factors.map((f) => (
              <div key={f.key} className="space-y-1">
                <div className="flex justify-between">
                  <span className="font-medium text-text-primary">
                    {f.label} ({(f.weight * 100).toFixed(0)}% weight)
                  </span>
                  <span className="font-mono text-text-secondary">
                    {f.raw_score}% → +{f.weighted_contribution} pts
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-bg-elevated overflow-hidden">
                  <div
                    className="h-full rounded-full bg-brand-burgundy"
                    style={{ width: `${Math.min(100, f.raw_score)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {readiness.missing_evidence.length > 0 && (
            <div className="rounded-xl border border-[#ECD69B] bg-[#FBF2DA]/70 p-3.5">
              <p className="flex items-center gap-1.5 font-semibold text-[#8B5E0B]">
                <AlertTriangle className="h-3.5 w-3.5" />
                Missing Evidence &amp; Conservative Treatment
              </p>
              <ul className="mt-1.5 list-disc pl-4 space-y-1 text-text-secondary">
                {readiness.missing_evidence.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-2">
            <p className="font-semibold text-text-primary">Top Recommended Improvements</p>
            {readiness.recommended_improvements.map((rec) => (
              <div
                key={rec.factor}
                className="flex items-start justify-between gap-3 rounded-xl border border-border-subtle bg-bg-primary p-3"
              >
                <div>
                  <p className="font-semibold text-brand-burgundy">{rec.factor}</p>
                  <p className="mt-0.5 text-text-secondary">{rec.action}</p>
                </div>
                <Badge variant="secure">+{rec.projected_score_gain} pts</Badge>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-border-subtle pt-3 text-[11px] text-text-muted">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#216944]" />
              Separate from OBSCURA Cybersecurity Risk Score
            </span>
            <Link
              to="/resilience/resources"
              onClick={() => setWhyOpen(false)}
              className="inline-flex items-center gap-1 font-semibold text-brand-burgundy hover:underline"
            >
              Simulate Improvements <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </Modal>
    </div>
  );
}
