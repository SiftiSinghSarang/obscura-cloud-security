import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  BookOpen,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Gauge,
  History,
  Pause,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Square,
} from "lucide-react";
import { ALGO_COLORS, ALGO_LABELS } from "@/components/research/constants";
import { ResearchChartsGrid } from "@/components/research/ResearchCharts";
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
import {
  api,
  type ResearchAlgorithmKey,
  type ResearchPilotResponse,
  type SensitivityAnalysisResponse,
} from "@/lib/api";
import { cn, formatUtcTimestamp } from "@/lib/utils";

type LabTab = "runner" | "charts" | "stats" | "sensitivity" | "history" | "methodology";

const ALL_ALG_KEYS: ResearchAlgorithmKey[] = [
  "severity_first",
  "context_aware",
  "risk_per_effort",
  "knapsack_01",
  "random_baseline",
];

export function ResearchLabPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<LabTab>("runner");

  // Experiment configuration state
  const [expName, setExpName] = useState("Quick Interactive Study (5 seeds)");
  const [mode, setMode] = useState<"quick" | "full">("quick");
  const [scenarios, setScenarios] = useState<string[]>(["enterprise"]);
  const [datasetSizes, setDatasetSizes] = useState<number[]>([100, 300]);
  const [budgetMode, setBudgetMode] = useState<"fixed_cad" | "normalized_pct">("fixed_cad");
  const [budgets, setBudgets] = useState<number[]>([1000, 5000, 10000]);
  const [algorithms, setAlgorithms] = useState<ResearchAlgorithmKey[]>([...ALL_ALG_KEYS]);
  const [numSeeds, setNumSeeds] = useState(5);
  const [seedStart, setSeedStart] = useState(1000);
  const [aggMethod, setAggMethod] = useState("dominant_bounded_residual");
  const [missingStrategy, setMissingStrategy] = useState("conservative_midpoint");

  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [compareA, setCompareA] = useState<number | null>(null);
  const [compareB, setCompareB] = useState<number | null>(null);
  const [pilotResult, setPilotResult] = useState<ResearchPilotResponse | null>(null);

  // Sensitivity Analysis controls (weights stored as integer percentages summing to 100)
  const [wSev, setWSev] = useState(30);
  const [wCrit, setWCrit] = useState(25);
  const [wSens, setWSens] = useState(20);
  const [wExp, setWExp] = useState(15);
  const [wGap, setWGap] = useState(10);
  const [sensMissing, setSensMissing] = useState("conservative_midpoint");
  const [sensAgg, setSensAgg] = useState("dominant_bounded_residual");
  const [sensResult, setSensResult] = useState<SensitivityAnalysisResponse | null>(null);

  const metaQuery = useQuery({
    queryKey: ["research-metadata"],
    queryFn: () => api.researchMetadata(),
  });

  const runsQuery = useQuery({
    queryKey: ["research-runs"],
    queryFn: () => api.listResearchRuns(),
    refetchInterval: (q) => {
      const hasActive = q.state.data?.some((r) => r.status === "running" || r.status === "paused");
      return hasActive ? 1200 : false;
    },
  });

  // Auto-select latest completed/running experiment when runs load
  useEffect(() => {
    if (selectedRunId === null && runsQuery.data && runsQuery.data.length > 0) {
      setSelectedRunId(runsQuery.data[0].id);
    }
  }, [runsQuery.data, selectedRunId]);

  const runDetailQuery = useQuery({
    queryKey: ["research-run-detail", selectedRunId],
    enabled: selectedRunId !== null,
    queryFn: () => api.getResearchRun(selectedRunId!),
    refetchInterval: (q) => {
      const st = q.state.data?.status;
      return st === "running" || st === "paused" ? 1000 : false;
    },
  });

  const compareQuery = useQuery({
    queryKey: ["research-compare", compareA, compareB],
    enabled: compareA !== null && compareB !== null && compareA !== compareB,
    queryFn: () => api.compareResearchRuns(compareA!, compareB!),
  });

  const pilotMutation = useMutation({
    mutationFn: () =>
      api.runResearchPilot({
        scenarios,
        dataset_sizes: datasetSizes,
        budget_mode: budgetMode,
        budgets,
        algorithms,
        full_num_seeds: Math.max(30, numSeeds),
        seed_start: seedStart,
      }),
    onSuccess: (res) => setPilotResult(res),
  });

  const launchMutation = useMutation({
    mutationFn: () =>
      api.launchResearchRun({
        name: expName,
        mode,
        scenarios,
        dataset_sizes: datasetSizes,
        budget_mode: budgetMode,
        budgets,
        algorithms,
        num_seeds: numSeeds,
        seed_start: seedStart,
        aggregation_method: aggMethod,
        missing_data_strategy: missingStrategy,
      }),
    onSuccess: (run) => {
      setSelectedRunId(run.id);
      void queryClient.invalidateQueries({ queryKey: ["research-runs"] });
    },
  });

  const pauseMutation = useMutation({
    mutationFn: (id: number) => api.pauseResearchRun(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["research-run-detail"] }),
  });

  const resumeMutation = useMutation({
    mutationFn: (id: number) => api.resumeResearchRun(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["research-run-detail"] }),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: number) => api.cancelResearchRun(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["research-run-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["research-runs"] });
    },
  });

  const repeatMutation = useMutation({
    mutationFn: (id: number) => api.repeatResearchRun(id),
    onSuccess: (run) => {
      setSelectedRunId(run.id);
      setActiveTab("runner");
      void queryClient.invalidateQueries({ queryKey: ["research-runs"] });
    },
  });

  const sensitivityMutation = useMutation({
    mutationFn: () =>
      api.runSensitivityAnalysis({
        scenario_slug: scenarios[0] ?? "enterprise",
        dataset_size: 300,
        budget_cad: 10000,
        num_seeds: 8,
        seed_start: seedStart,
        w_severity: wSev / 100,
        w_criticality: wCrit / 100,
        w_sensitivity: wSens / 100,
        w_exposure: wExp / 100,
        w_control_gap: wGap / 100,
        missing_data_strategy: sensMissing,
        aggregation_method: sensAgg,
      }),
    onSuccess: (res) => setSensResult(res),
  });

  const applyPresetMode = (nextMode: "quick" | "full") => {
    setMode(nextMode);
    if (nextMode === "quick") {
      setExpName("Quick Interactive Study (5 seeds)");
      setScenarios(["enterprise"]);
      setDatasetSizes([100, 300]);
      setBudgetMode("fixed_cad");
      setBudgets([1000, 5000, 10000]);
      setNumSeeds(5);
    } else {
      setExpName("Full Research Matrix (30 seeds)");
      setScenarios(["startup", "enterprise"]);
      setDatasetSizes([100, 300, 500]);
      setBudgetMode("fixed_cad");
      setBudgets([1000, 2500, 5000, 10000, 25000]);
      setNumSeeds(30);
    }
  };

  const toggleItem = <T,>(arr: T[], val: T, minKeep = 1): T[] => {
    if (arr.includes(val)) {
      return arr.length > minKeep ? arr.filter((x) => x !== val) : arr;
    }
    return [...arr, val];
  };

  const weightTotal = wSev + wCrit + wSens + wExp + wGap;
  const activeRun = runDetailQuery.data;
  const isRunBusy = activeRun?.status === "running" || activeRun?.status === "paused";
  const hasStats = Boolean(activeRun?.statistics?.descriptive?.length);

  return (
    <div className="space-y-6">
      {/* Top Research Navigation Tabs & Export Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Research Lab sections"
          className="inline-flex flex-wrap rounded-xl border border-border-subtle bg-bg-card p-1"
        >
          {(
            [
              { id: "runner", label: "Experiment Runner", icon: FlaskConical },
              { id: "charts", label: "Comparative Charts (8)", icon: BarChart3 },
              { id: "stats", label: "Statistical Analysis", icon: Activity },
              { id: "sensitivity", label: "Sensitivity Analysis", icon: SlidersHorizontal },
              { id: "history", label: "History & Compare", icon: History },
              { id: "methodology", label: "Methodology", icon: BookOpen },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => setActiveTab(t.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                  activeTab === t.id
                    ? "bg-brand-burgundy text-white"
                    : "text-text-secondary hover:text-text-primary",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {activeRun && activeRun.status === "completed" && (
          <div className="flex flex-wrap items-center gap-1.5">
            <a
              href={api.researchExportUrl(activeRun.id, "raw_csv")}
              download
              className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-bg-card px-3 py-1.5 text-[11px] font-semibold text-text-primary hover:border-brand-burgundy"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-brand-burgundy" /> Raw CSV
            </a>
            <a
              href={api.researchExportUrl(activeRun.id, "summary_csv")}
              download
              className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-bg-card px-3 py-1.5 text-[11px] font-semibold text-text-primary hover:border-brand-burgundy"
            >
              <Download className="h-3.5 w-3.5 text-brand-purple" /> Stats CSV
            </a>
            <a
              href={api.researchExportUrl(activeRun.id, "config_json")}
              download
              className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-bg-card px-3 py-1.5 text-[11px] font-semibold text-text-primary hover:border-brand-burgundy"
            >
              <FileJson className="h-3.5 w-3.5 text-brand-purple" /> Config JSON
            </a>
            <a
              href={api.researchExportUrl(activeRun.id, "report_pdf")}
              download
              className="inline-flex items-center gap-1 rounded-xl bg-brand-burgundy px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-plum"
            >
              <FileText className="h-3.5 w-3.5" /> Report PDF
            </a>
          </div>
        )}
      </div>

      {/* Research Question Banner */}
      {metaQuery.data && (
        <div className="rounded-2xl border border-brand-burgundy/25 bg-brand-plum p-5 text-white shadow-editorial">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] uppercase tracking-widest text-brand-lavender">
              Pre-Registered Research Question · Non-Circular Evaluation (Primary Metric: ISIR)
            </span>
            <Badge variant="neutral" className="bg-white/15 text-brand-blush border-white/20">
              Python {metaQuery.data.environment.python_version} · SciPy{" "}
              {metaQuery.data.environment.scipy_version}
            </Badge>
          </div>
          <p className="mt-2 font-serif text-xl font-medium leading-snug text-white">
            {metaQuery.data.research_question}
          </p>
        </div>
      )}

      {/* ==================== TAB 1: EXPERIMENT RUNNER & PILOT ==================== */}
      {activeTab === "runner" && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader>
              <div>
                <CardTitle>Experiment Configuration</CardTitle>
                <CardDescription>
                  Configure Quick Mode for interactive trials or Full Research Mode (30+ seeds)
                  across identical paired synthetic environments.
                </CardDescription>
              </div>
              <div className="inline-flex rounded-xl border border-border-subtle bg-bg-primary p-1">
                <button
                  type="button"
                  onClick={() => applyPresetMode("quick")}
                  className={cn(
                    "rounded-lg px-3 py-1 text-xs font-semibold",
                    mode === "quick" ? "bg-brand-burgundy text-white" : "text-text-secondary",
                  )}
                >
                  Quick Mode
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetMode("full")}
                  className={cn(
                    "rounded-lg px-3 py-1 text-xs font-semibold",
                    mode === "full" ? "bg-brand-burgundy text-white" : "text-text-secondary",
                  )}
                >
                  Full Research (30+ Seeds)
                </button>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold uppercase text-text-muted">
                    Experiment Name
                  </label>
                  <input
                    type="text"
                    value={expName}
                    onChange={(e) => setExpName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase text-text-muted">
                      Seeds
                    </label>
                    <input
                      type="number"
                      min={3}
                      max={60}
                      value={numSeeds}
                      onChange={(e) => setNumSeeds(Math.max(3, Math.min(60, Number(e.target.value))))}
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-bg-primary px-3 py-2 font-mono text-xs text-text-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase text-text-muted">
                      Start Seed
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={seedStart}
                      onChange={(e) => setSeedStart(Math.max(1, Number(e.target.value)))}
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-bg-primary px-3 py-2 font-mono text-xs text-text-primary"
                    />
                  </div>
                </div>
              </div>

              {/* Algorithms */}
              <div>
                <p className="text-[11px] font-semibold uppercase text-text-muted">
                  Algorithms to Compare (min 2)
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {ALL_ALG_KEYS.map((alg) => {
                    const active = algorithms.includes(alg);
                    return (
                      <button
                        key={alg}
                        type="button"
                        onClick={() => setAlgorithms((prev) => toggleItem(prev, alg, 2))}
                        className={cn(
                          "inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                          active
                            ? "border-brand-burgundy bg-brand-blush/55 text-brand-plum"
                            : "border-border-subtle bg-bg-primary text-text-muted",
                        )}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: ALGO_COLORS[alg] }}
                        />
                        {ALGO_LABELS[alg]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dataset Sizes & Organization Scenarios */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase text-text-muted">
                    Dataset Sizes (Synthetic Resources)
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {[100, 300, 500, 1000].map((sz) => {
                      const active = datasetSizes.includes(sz);
                      return (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setDatasetSizes((prev) => toggleItem(prev, sz, 1))}
                          className={cn(
                            "rounded-xl border px-3 py-1.5 font-mono text-xs font-semibold",
                            active
                              ? "border-brand-burgundy bg-brand-burgundy text-white"
                              : "border-border-subtle bg-bg-primary text-text-secondary",
                          )}
                        >
                          {sz.toLocaleString()}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase text-text-muted">
                    Organization Scenarios
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(["startup", "ecommerce", "financial", "enterprise"] as const).map((sc) => {
                      const active = scenarios.includes(sc);
                      return (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => setScenarios((prev) => toggleItem(prev, sc, 1))}
                          className={cn(
                            "rounded-xl border px-3 py-1.5 text-xs font-semibold capitalize",
                            active
                              ? "border-brand-burgundy bg-brand-burgundy text-white"
                              : "border-border-subtle bg-bg-primary text-text-secondary",
                          )}
                        >
                          {sc}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Budget Mode & Levels */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase text-text-muted">
                    Budget Configuration
                  </p>
                  <div className="inline-flex rounded-lg border border-border-subtle bg-bg-primary p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setBudgetMode("fixed_cad");
                        setBudgets([1000, 2500, 5000, 10000, 25000]);
                      }}
                      className={cn(
                        "rounded-md px-2.5 py-1 font-semibold",
                        budgetMode === "fixed_cad"
                          ? "bg-brand-burgundy text-white"
                          : "text-text-secondary",
                      )}
                    >
                      Fixed CAD
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBudgetMode("normalized_pct");
                        setBudgets([10, 25, 50, 75]);
                      }}
                      className={cn(
                        "rounded-md px-2.5 py-1 font-semibold",
                        budgetMode === "normalized_pct"
                          ? "bg-brand-burgundy text-white"
                          : "text-text-secondary",
                      )}
                    >
                      Normalized % of Total Cost
                    </button>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap gap-2">
                  {(budgetMode === "fixed_cad"
                    ? [1000, 2500, 5000, 10000, 25000]
                    : [10, 25, 50, 75]
                  ).map((b) => {
                    const active = budgets.includes(b);
                    return (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setBudgets((prev) => toggleItem(prev, b, 1))}
                        className={cn(
                          "rounded-xl border px-3 py-1.5 font-mono text-xs font-semibold",
                          active
                            ? "border-brand-burgundy bg-brand-blush text-brand-plum"
                            : "border-border-subtle bg-bg-primary text-text-secondary",
                        )}
                      >
                        {budgetMode === "fixed_cad" ? `$${b.toLocaleString()} CAD` : `${b}%`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Aggregation & Missing-Data Controls */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-text-muted">
                    Resource Risk Aggregation
                  </label>
                  <select
                    value={aggMethod}
                    onChange={(e) => setAggMethod(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary"
                  >
                    <option value="dominant_bounded_residual">
                      Dominant Finding + Bounded Residual (Default)
                    </option>
                    <option value="probabilistic_union">
                      Probabilistic Union (Experimental Comparison)
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-text-muted">
                    Missing-Data Strategy
                  </label>
                  <select
                    value={missingStrategy}
                    onChange={(e) => setMissingStrategy(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary"
                  >
                    <option value="conservative_midpoint">Conservative Midpoint (50/100)</option>
                    <option value="penalize_unknown">Penalize Unknown (85/100)</option>
                    <option value="exclude_and_flag">Exclude &amp; Re-Normalize</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-border-subtle">
                <Button
                  variant="secondary"
                  onClick={() => pilotMutation.mutate()}
                  disabled={pilotMutation.isPending}
                >
                  <Gauge className="h-4 w-4" />
                  {pilotMutation.isPending ? "Running 3-Seed Pilot..." : "Run Pilot Estimate"}
                </Button>
                <Button
                  variant="primary"
                  onClick={() => launchMutation.mutate()}
                  disabled={launchMutation.isPending}
                >
                  <Play className="h-4 w-4 fill-current" />
                  {launchMutation.isPending
                    ? "Launching..."
                    : `Run Experiment (${scenarios.length * datasetSizes.length * numSeeds * budgets.length * algorithms.length} trials)`}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Right Column: Live Progress & Pilot Estimator */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Execution Monitor</CardTitle>
                  <CardDescription>
                    {activeRun ? `${activeRun.experiment_uid} · ${activeRun.name}` : "No experiment selected"}
                  </CardDescription>
                </div>
                {activeRun && (
                  <Badge
                    variant={
                      activeRun.status === "completed"
                        ? "secure"
                        : activeRun.status === "cancelled" || activeRun.status === "failed"
                          ? "critical"
                          : "medium"
                    }
                  >
                    {activeRun.status}
                  </Badge>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                {activeRun ? (
                  <>
                    <div>
                      <div className="flex justify-between font-mono text-xs text-text-secondary">
                        <span>{activeRun.progress.progress_pct.toFixed(1)}%</span>
                        <span>
                          Elapsed: {activeRun.progress.elapsed_seconds}s
                          {isRunBusy ? ` · ETA: ${activeRun.progress.eta_seconds}s` : ""}
                        </span>
                      </div>
                      <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-brand-blush">
                        <div
                          className="h-full rounded-full bg-brand-burgundy transition-all duration-300"
                          style={{ width: `${activeRun.progress.progress_pct}%` }}
                        />
                      </div>
                      <p className="mt-1.5 font-mono text-[11px] text-text-muted">
                        {activeRun.progress.current_label}
                      </p>
                    </div>

                    {isRunBusy && (
                      <div className="flex items-center gap-2">
                        {activeRun.status === "running" ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => pauseMutation.mutate(activeRun.id)}
                          >
                            <Pause className="h-3.5 w-3.5" /> Pause
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => resumeMutation.mutate(activeRun.id)}
                          >
                            <Play className="h-3.5 w-3.5" /> Resume
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => cancelMutation.mutate(activeRun.id)}
                        >
                          <Square className="h-3.5 w-3.5" /> Cancel
                        </Button>
                      </div>
                    )}

                    {activeRun.status === "completed" && hasStats && (
                      <div className="space-y-2 rounded-xl border border-border-subtle bg-bg-primary/70 p-3.5 text-xs">
                        <p className="font-semibold text-brand-burgundy">
                          Completed {activeRun.total_trials} paired trials in{" "}
                          {activeRun.elapsed_seconds}s
                        </p>
                        <p className="text-text-secondary">
                          Dataset SHA-256 checksums recorded:{" "}
                          <span className="font-mono font-semibold">
                            {Object.keys(activeRun.dataset_checksums || {}).length}
                          </span>
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <Button size="sm" variant="primary" onClick={() => setActiveTab("charts")}>
                            Inspect 8 Charts
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => setActiveTab("stats")}>
                            Statistical Tests
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <EmptyState
                    title="Ready to Run"
                    description="Run a 3-seed pilot estimate or launch a Quick/Full Research experiment."
                  />
                )}
              </CardContent>
            </Card>

            {/* Pilot Resource Estimate Card */}
            {pilotResult && (
              <Card className="border-brand-burgundy/35">
                <CardHeader>
                  <CardTitle className="text-base">Pilot Runtime &amp; Memory Projection</CardTitle>
                  <Badge variant="neutral">{pilotResult.pilot_seeds} pilot seeds</Badge>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-text-secondary">Pilot Executed</span>
                    <span className="font-mono font-semibold">
                      {pilotResult.pilot_trials_executed} trials in {pilotResult.pilot_elapsed_seconds}s
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-secondary">Measured Peak Memory</span>
                    <span className="font-mono font-semibold">{pilotResult.pilot_peak_memory_mb} MB</span>
                  </div>
                  <div className="flex justify-between border-t border-border-subtle pt-2">
                    <span className="text-text-secondary">Full Matrix ({pilotResult.full_matrix_trials} trials)</span>
                    <span className="font-mono font-semibold text-brand-burgundy">
                      ~{pilotResult.estimated_full_runtime_seconds}s · ~{pilotResult.estimated_full_memory_mb} MB
                    </span>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: COMPARATIVE CHARTS (8 VISUALIZATIONS) ==================== */}
      {activeTab === "charts" && (
        <>
          {activeRun?.charts && activeRun.charts.bar_comparison?.length > 0 ? (
            <ResearchChartsGrid
              charts={activeRun.charts}
              algorithms={
                (activeRun.config?.algorithms as ResearchAlgorithmKey[] | undefined) ?? ALL_ALG_KEYS
              }
            />
          ) : (
            <EmptyState
              title="No completed experiment charts yet"
              description="Launch a Quick Mode or Full Research Mode experiment in the Experiment Runner tab to populate all 8 comparative visualizations."
            />
          )}
        </>
      )}

      {/* ==================== TAB 3: PAIRED STATISTICAL ANALYSIS ==================== */}
      {activeTab === "stats" && (
        <div className="space-y-6">
          {activeRun?.statistics?.descriptive?.length ? (
            <>
              <div className="rounded-2xl border border-brand-burgundy/25 bg-brand-blush/45 px-4 py-3 text-xs text-text-primary">
                <strong>Uncertainty &amp; Statistical Discipline:</strong>{" "}
                {activeRun.statistics.uncertainty_note}
              </div>

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>
                      Descriptive Statistics &amp; 95% Student-t CIs (Primary Metric: ISIR)
                    </CardTitle>
                    <CardDescription>
                      Measured across {activeRun.total_trials} paired trials ({activeRun.num_seeds}{" "}
                      independent seeds).
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border-subtle text-[10.5px] uppercase tracking-wider text-text-muted">
                        <tr>
                          <th className="py-2.5 pr-3">Algorithm</th>
                          <th className="py-2.5 pr-2 text-right">n</th>
                          <th className="py-2.5 pr-2 text-right">Mean</th>
                          <th className="py-2.5 pr-2 text-right">Median</th>
                          <th className="py-2.5 pr-2 text-right">SD</th>
                          <th className="py-2.5 pr-2 text-right">Min / Max</th>
                          <th className="py-2.5 pr-2 text-right">IQR</th>
                          <th className="py-2.5 pr-2 text-right">95% CI</th>
                          <th className="py-2.5 pr-2 text-right">Runtime (ms)</th>
                          <th className="py-2.5 text-right">Peak Mem (KB)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle font-mono text-[11px]">
                        {activeRun.statistics.descriptive.map((d) => (
                          <tr key={d.strategy} className="hover:bg-bg-primary/60">
                            <td className="py-2.5 pr-3 font-sans font-semibold text-text-primary flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: ALGO_COLORS[d.strategy] }}
                              />
                              {ALGO_LABELS[d.strategy]}
                            </td>
                            <td className="py-2.5 pr-2 text-right">{d.n}</td>
                            <td className="py-2.5 pr-2 text-right font-semibold text-brand-burgundy">
                              {d.mean.toFixed(2)}
                            </td>
                            <td className="py-2.5 pr-2 text-right">{d.median.toFixed(2)}</td>
                            <td className="py-2.5 pr-2 text-right">{d.std.toFixed(2)}</td>
                            <td className="py-2.5 pr-2 text-right">
                              {d.min.toFixed(1)} / {d.max.toFixed(1)}
                            </td>
                            <td className="py-2.5 pr-2 text-right">{d.iqr.toFixed(2)}</td>
                            <td className="py-2.5 pr-2 text-right">
                              [{d.ci95_low.toFixed(2)}, {d.ci95_high.toFixed(2)}]
                            </td>
                            <td className="py-2.5 pr-2 text-right">{d.avg_runtime_ms.toFixed(2)}</td>
                            <td className="py-2.5 text-right">{d.avg_memory_kb.toFixed(1)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>
                      Paired Hypothesis Tests vs. Severity-First ({activeRun.statistics.multiple_comparison_method})
                    </CardTitle>
                    <CardDescription>
                      Shapiro-Wilk normality diagnostics select Paired t-test (Cohen&apos;s dz) vs.
                      Wilcoxon Signed-Rank (rank-biserial r) automatically.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border-subtle text-[10.5px] uppercase tracking-wider text-text-muted">
                        <tr>
                          <th className="py-2.5 pr-3">Strategy vs. Baseline</th>
                          <th className="py-2.5 pr-2 text-right">Mean Diff (95% CI)</th>
                          <th className="py-2.5 pr-2 text-right">% Change</th>
                          <th className="py-2.5 pr-2 text-right">Shapiro p</th>
                          <th className="py-2.5 pr-2">Selected Test</th>
                          <th className="py-2.5 pr-2 text-right">Raw p</th>
                          <th className="py-2.5 pr-2 text-right">Holm Adj. p</th>
                          <th className="py-2.5 text-right">Effect Size</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle font-mono text-[11px]">
                        {activeRun.statistics.paired_comparisons.map((c) => (
                          <tr key={c.strategy} className="hover:bg-bg-primary/60">
                            <td className="py-2.5 pr-3 font-sans font-semibold text-text-primary">
                              {ALGO_LABELS[c.strategy]}
                            </td>
                            <td className="py-2.5 pr-2 text-right">
                              {c.mean_difference >= 0 ? "+" : ""}
                              {c.mean_difference.toFixed(2)}{" "}
                              <span className="text-text-muted">
                                [{c.diff_ci95_low.toFixed(1)}, {c.diff_ci95_high.toFixed(1)}]
                              </span>
                            </td>
                            <td className="py-2.5 pr-2 text-right">
                              {c.pct_improvement !== null
                                ? `${c.pct_improvement >= 0 ? "+" : ""}${c.pct_improvement.toFixed(1)}%`
                                : "N/A"}
                            </td>
                            <td className="py-2.5 pr-2 text-right">
                              {c.shapiro_wilk_p !== null ? c.shapiro_wilk_p.toFixed(4) : "—"}
                            </td>
                            <td className="py-2.5 pr-2 font-sans text-text-secondary">
                              {c.selected_test}
                            </td>
                            <td className="py-2.5 pr-2 text-right">{c.raw_p_value.toFixed(4)}</td>
                            <td className="py-2.5 pr-2 text-right font-semibold text-brand-burgundy">
                              {c.p_adjusted_holm.toFixed(4)}
                            </td>
                            <td className="py-2.5 text-right">
                              dz={c.cohens_dz} · r={c.rank_biserial_r}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : (
            <EmptyState
              title="Run an experiment to inspect paired statistics"
              description="Descriptive summaries, 95% confidence intervals, Shapiro-Wilk checks, and Holm-Bonferroni tests will appear once an experiment completes."
            />
          )}
        </div>
      )}

      {/* ==================== TAB 4: SENSITIVITY ANALYSIS ==================== */}
      {activeTab === "sensitivity" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Risk Weight, Missing-Data &amp; Aggregation Sensitivity Analysis</CardTitle>
                <CardDescription>
                  Adjust the five risk-scoring weights (must sum to 100%) and modeling assumptions
                  to test whether algorithm rankings and remediation selections stay stable.
                </CardDescription>
              </div>
              <Badge variant={weightTotal === 100 ? "secure" : "critical"}>
                Weight Sum: {weightTotal}%
              </Badge>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
                {[
                  { label: "Severity", val: wSev, set: setWSev },
                  { label: "Criticality", val: wCrit, set: setWCrit },
                  { label: "Sensitivity", val: wSens, set: setWSens },
                  { label: "Exposure", val: wExp, set: setWExp },
                  { label: "Control Gap", val: wGap, set: setWGap },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-border-subtle bg-bg-primary/65 p-3">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-text-primary">{item.label}</span>
                      <span className="font-mono font-semibold text-brand-burgundy">{item.val}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={60}
                      step={5}
                      value={item.val}
                      onChange={(e) => item.set(Number(e.target.value))}
                      className="mt-2 w-full accent-brand-burgundy"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 items-end">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-text-muted">
                    Alternative Missing-Data Strategy
                  </label>
                  <select
                    value={sensMissing}
                    onChange={(e) => setSensMissing(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border-subtle bg-bg-primary px-3 py-2 text-xs"
                  >
                    <option value="conservative_midpoint">Conservative Midpoint (50)</option>
                    <option value="penalize_unknown">Penalize Unknown (85)</option>
                    <option value="exclude_and_flag">Exclude &amp; Re-Normalize</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-text-muted">
                    Alternative Aggregation Formula
                  </label>
                  <select
                    value={sensAgg}
                    onChange={(e) => setSensAgg(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border-subtle bg-bg-primary px-3 py-2 text-xs"
                  >
                    <option value="dominant_bounded_residual">Dominant + Bounded Residual</option>
                    <option value="probabilistic_union">Probabilistic Union</option>
                  </select>
                </div>
                <Button
                  variant="primary"
                  disabled={weightTotal !== 100 || sensitivityMutation.isPending}
                  onClick={() => sensitivityMutation.mutate()}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  {sensitivityMutation.isPending ? "Evaluating..." : "Run Sensitivity Analysis"}
                </Button>
              </div>
              {sensitivityMutation.isError && (
                <ErrorAlert
                  message={
                    sensitivityMutation.error instanceof Error
                      ? sensitivityMutation.error.message
                      : "Sensitivity analysis failed."
                  }
                />
              )}
            </CardContent>
          </Card>

          {sensResult && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Sensitivity Outcome — Rank Stability &amp; Recommendation Overlap</CardTitle>
                  <CardDescription>{sensResult.stability_summary}</CardDescription>
                </div>
                <div className="flex gap-2">
                  <Badge variant={sensResult.rankings_identical ? "secure" : "medium"}>
                    Spearman ρ = {sensResult.spearman_rank_rho}
                  </Badge>
                  <Badge variant="neutral">Kendall τ = {sensResult.kendall_rank_tau}</Badge>
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border-subtle text-[10.5px] uppercase text-text-muted">
                      <tr>
                        <th className="py-2 pr-3">Algorithm</th>
                        <th className="py-2 pr-2 text-center">Rank (Base → Pert)</th>
                        <th className="py-2 pr-2 text-right">ISIR (Base → Pert)</th>
                        <th className="py-2 pr-2 text-right">Modeled Risk (Base → Pert)</th>
                        <th className="py-2 text-right">Selection Jaccard Overlap</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle font-mono text-[11px]">
                      {sensResult.comparison_rows.map((r) => (
                        <tr key={r.strategy}>
                          <td className="py-2.5 pr-3 font-sans font-semibold text-text-primary">
                            {ALGO_LABELS[r.strategy]}
                          </td>
                          <td className="py-2.5 pr-2 text-center">
                            #{r.baseline_rank} → #{r.perturbed_rank}{" "}
                            {r.rank_changed && <Badge variant="medium">shifted</Badge>}
                          </td>
                          <td className="py-2.5 pr-2 text-right">
                            {r.baseline_impact_mean.toFixed(1)} → {r.perturbed_impact_mean.toFixed(1)}
                          </td>
                          <td className="py-2.5 pr-2 text-right">
                            {r.baseline_risk_mean.toFixed(1)} → {r.perturbed_risk_mean.toFixed(1)}
                          </td>
                          <td className="py-2.5 text-right font-semibold text-brand-burgundy">
                            {r.recommendation_jaccard_overlap}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* ==================== TAB 5: EXPERIMENT HISTORY & COMPARE ==================== */}
      {activeTab === "history" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Experiment History</CardTitle>
                <CardDescription>
                  Load, repeat, export, or compare any two previous research experiments.
                </CardDescription>
              </div>
              <Button size="sm" variant="secondary" onClick={() => void runsQuery.refetch()}>
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </Button>
            </CardHeader>
            <CardContent>
              {runsQuery.isLoading ? (
                <Skeleton className="h-40 w-full" />
              ) : runsQuery.data && runsQuery.data.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border-subtle text-[10.5px] uppercase text-text-muted">
                      <tr>
                        <th className="py-2 pr-3">ID &amp; Name</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Seeds / Sizes</th>
                        <th className="py-2 pr-3">Trials</th>
                        <th className="py-2 pr-3">Created</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {runsQuery.data.map((r) => (
                        <tr key={r.id} className="hover:bg-bg-primary/60">
                          <td className="py-2.5 pr-3">
                            <p className="font-mono text-[11px] font-semibold text-brand-burgundy">
                              {r.experiment_uid}
                            </p>
                            <p className="font-medium text-text-primary">{r.name}</p>
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge variant={r.status === "completed" ? "secure" : "medium"}>
                              {r.status}
                            </Badge>
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-text-secondary">
                            {r.num_seeds} seeds · N={r.dataset_sizes.join(",")}
                          </td>
                          <td className="py-2.5 pr-3 font-mono">{r.total_trials}</td>
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-text-muted">
                            {formatUtcTimestamp(r.created_at)}
                          </td>
                          <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setSelectedRunId(r.id);
                                setActiveTab("charts");
                              }}
                            >
                              Open
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => repeatMutation.mutate(r.id)}
                            >
                              Repeat
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  title="No saved experiments yet"
                  description="Run your first experiment in Quick Mode or Full Research Mode."
                />
              )}
            </CardContent>
          </Card>

          {runsQuery.data && runsQuery.data.length >= 2 && (
            <Card>
              <CardHeader>
                <CardTitle>Compare Two Experiments Side by Side</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-3">
                  <select
                    aria-label="Experiment A"
                    value={compareA ?? ""}
                    onChange={(e) => setCompareA(Number(e.target.value) || null)}
                    className="rounded-xl border border-border-subtle bg-bg-primary px-3 py-2 text-xs"
                  >
                    <option value="">Select Experiment A...</option>
                    {runsQuery.data.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.experiment_uid} — {r.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Experiment B"
                    value={compareB ?? ""}
                    onChange={(e) => setCompareB(Number(e.target.value) || null)}
                    className="rounded-xl border border-border-subtle bg-bg-primary px-3 py-2 text-xs"
                  >
                    <option value="">Select Experiment B...</option>
                    {runsQuery.data.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.experiment_uid} — {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                {compareQuery.data && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="border-b border-border-subtle text-[10.5px] uppercase text-text-muted">
                        <tr>
                          <th className="py-2 pr-3 font-sans">Algorithm</th>
                          <th className="py-2 pr-3 text-right">{compareQuery.data.run_a.experiment_uid} Mean</th>
                          <th className="py-2 pr-3 text-right">{compareQuery.data.run_b.experiment_uid} Mean</th>
                          <th className="py-2 text-right">Delta (B - A)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {compareQuery.data.comparison.map((row) => (
                          <tr key={row.strategy}>
                            <td className="py-2 pr-3 font-sans font-semibold">{row.strategy}</td>
                            <td className="py-2 pr-3 text-right">{row.run_a_mean.toFixed(2)}</td>
                            <td className="py-2 pr-3 text-right">{row.run_b_mean.toFixed(2)}</td>
                            <td className="py-2 text-right font-semibold text-brand-burgundy">
                              {row.delta >= 0 ? "+" : ""}
                              {row.delta.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* ==================== TAB 6: METHODOLOGY & ALGORITHMS ==================== */}
      {activeTab === "methodology" && metaQuery.data && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Hypotheses &amp; Primary Evaluation Metric</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs leading-relaxed text-text-secondary">
                <p>
                  <strong className="text-text-primary">Primary Metric:</strong>{" "}
                  {metaQuery.data.primary_metric.name} — {metaQuery.data.primary_metric.rationale}
                </p>
                <p>
                  <strong className="text-text-primary">Null Hypothesis:</strong>{" "}
                  {metaQuery.data.null_hypothesis}
                </p>
                <p>
                  <strong className="text-text-primary">Alternative Hypothesis:</strong>{" "}
                  {metaQuery.data.alternative_hypothesis}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Independent Synthetic Impact Model (Non-Circular)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <pre className="overflow-x-auto rounded-xl border border-border-subtle bg-bg-primary p-3 font-mono text-[11px] text-brand-plum">
                  {metaQuery.data.independent_impact_model.formula}
                </pre>
                <ul className="list-disc space-y-1 pl-4 text-text-secondary">
                  {metaQuery.data.independent_impact_model.assumptions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {metaQuery.data.algorithms.map((alg) => (
              <Card key={alg.key}>
                <CardHeader>
                  <div>
                    <p className="font-mono text-[10.5px] uppercase text-brand-purple">
                      {alg.code}
                    </p>
                    <CardTitle className="text-base">{alg.name}</CardTitle>
                  </div>
                  <div className="flex gap-1.5">
                    <Badge variant="neutral">Time: {alg.time_complexity}</Badge>
                    <Badge variant="neutral">Space: {alg.space_complexity}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  <p className="text-text-primary">{alg.formulation}</p>
                  <pre className="overflow-x-auto rounded-xl border border-border-subtle bg-bg-primary p-2.5 font-mono text-[10.5px] text-text-secondary">
                    {alg.pseudocode}
                  </pre>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
