import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Database,
  FlaskConical,
  Globe2,
  Lock,
  RotateCcw,
  ShieldAlert,
  Sliders,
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
import { useAppContext } from "@/context/AppContext";
import { api, type PrivacyLabResponse, type PrivacyTechnique } from "@/lib/api";
import { cn } from "@/lib/utils";

const TECHNIQUES: Array<{ key: PrivacyTechnique; label: string; tag: string }> = [
  { key: "masking", label: "Data Masking", tag: "Obfuscation" },
  { key: "pseudonymization", label: "Pseudonymization", tag: "HMAC-SHA256" },
  { key: "tokenization", label: "Tokenization", tag: "Vault Tokens" },
  { key: "generalization", label: "Generalization", tag: "Coarsening" },
  { key: "k_anonymity", label: "k-Anonymity", tag: "Equivalence Classes" },
  { key: "differential_privacy", label: "Differential Privacy", tag: "OpenDP 0.16" },
];

const MAX_PRIVACY_BUDGET_EPS = 10.0;

export function PrivacyPage() {
  const { selectedScenarioSlug } = useAppContext();
  const [activeTab, setActiveTab] = useState<"inventory" | "lab" | "utility">("inventory");
  const [piiSearch, setPiiSearch] = useState("");

  // Privacy Lab controls
  const [technique, setTechnique] = useState<PrivacyTechnique>("k_anonymity");
  const [datasetSize, setDatasetSize] = useState(200);
  const [genLevel, setGenLevel] = useState(2);
  const [kValue, setKValue] = useState(5);
  const [epsilon, setEpsilon] = useState(1.0);
  const [budgetSpent, setBudgetSpent] = useState(0.0);
  const [dpQueryRuns, setDpQueryRuns] = useState(0);
  const [labResult, setLabResult] = useState<PrivacyLabResponse | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["privacy-overview", selectedScenarioSlug],
    queryFn: () => api.privacyOverview(selectedScenarioSlug),
  });

  const initialLabQuery = useQuery({
    queryKey: ["privacy-lab-initial", technique, datasetSize, genLevel, kValue, epsilon],
    enabled: activeTab === "lab" && labResult === null,
    queryFn: async () => {
      const res = await api.runPrivacyLab({
        technique,
        dataset_size: datasetSize,
        seed: 42,
        generalization_level: genLevel,
        k_value: kValue,
        epsilon,
      });
      setLabResult(res);
      if (technique === "differential_privacy" && res.details.differential_privacy) {
        setBudgetSpent((prev) =>
          Number((prev + res.details.differential_privacy!.epsilon_verified).toFixed(4)),
        );
        setDpQueryRuns((n) => n + 1);
      }
      return res;
    },
  });

  const labMutation = useMutation({
    mutationFn: (params: {
      technique: PrivacyTechnique;
      dataset_size: number;
      generalization_level: number;
      k_value: number;
      epsilon: number;
    }) => api.runPrivacyLab({ ...params, seed: 42 }),
    onSuccess: (res) => {
      setLabResult(res);
      if (res.technique === "differential_privacy" && res.details.differential_privacy) {
        setBudgetSpent((prev) =>
          Number((prev + res.details.differential_privacy!.epsilon_verified).toFixed(4)),
        );
        setDpQueryRuns((n) => n + 1);
      }
    },
  });

  const sweepQuery = useQuery({
    queryKey: ["privacy-utility-sweep", datasetSize],
    enabled: activeTab === "utility",
    queryFn: () => api.runPrivacyUtilitySweep({ dataset_size: datasetSize, seed: 42 }),
  });

  const triggerLab = (nextTech: PrivacyTechnique = technique) => {
    setTechnique(nextTech);
    labMutation.mutate({
      technique: nextTech,
      dataset_size: datasetSize,
      generalization_level: genLevel,
      k_value: kValue,
      epsilon,
    });
  };

  const ov = overviewQuery.data;
  const filteredInventory = (ov?.inventory ?? []).filter((item) => {
    const q = piiSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.resource_uid.toLowerCase().includes(q) ||
      item.resource_name.toLowerCase().includes(q) ||
      item.data_category.toLowerCase().includes(q) ||
      item.geo_region.toLowerCase().includes(q) ||
      item.owner.toLowerCase().includes(q)
    );
  });

  const budgetPct = Math.min(100, (budgetSpent / MAX_PRIVACY_BUDGET_EPS) * 100);
  const activeLab = labResult ?? initialLabQuery.data ?? null;

  return (
    <div className="space-y-6">
      {/* Module Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Privacy modules"
          className="inline-flex flex-wrap rounded-xl border border-border-subtle bg-bg-card p-1"
        >
          {(
            [
              { id: "inventory", label: "PII Inventory & Posture" },
              { id: "lab", label: "Interactive Privacy Lab" },
              { id: "utility", label: "Privacy vs. Utility" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
                activeTab === tab.id
                  ? "bg-brand-burgundy text-white"
                  : "text-text-secondary hover:text-text-primary",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* ==================== TAB 1: PRIVACY ENGINEERING DASHBOARD ==================== */}
      {activeTab === "inventory" && (
        <>
          {overviewQuery.isError && (
            <ErrorAlert
              message={
                overviewQuery.error instanceof Error
                  ? overviewQuery.error.message
                  : "Failed to load privacy inventory."
              }
              onRetry={() => void overviewQuery.refetch()}
            />
          )}

          {overviewQuery.isLoading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-28 w-full" />
              ))}
            </div>
          ) : ov ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="bg-brand-plum text-white border-brand-plum">
                  <CardContent className="pt-5">
                    <p className="text-[11px] uppercase tracking-wider text-brand-lavender">
                      Synthetic PII Stores
                    </p>
                    <p className="mt-1 font-serif text-3xl font-semibold">
                      {ov.summary.total_pii_assets}
                    </p>
                    <p className="mt-1 font-mono text-xs text-brand-blush/85">
                      {ov.summary.total_synthetic_records.toLocaleString()} fictional records
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="pt-5">
                    <p className="text-[11px] uppercase tracking-wider text-text-muted">
                      PII Encryption (Rest / Transit)
                    </p>
                    <p className="mt-1 font-serif text-3xl font-semibold text-brand-burgundy">
                      {ov.summary.encryption_at_rest_pct.toFixed(1)}%
                    </p>
                    <p className="mt-1 text-xs text-text-secondary">
                      In transit: <span className="font-mono">{ov.summary.encryption_in_transit_pct.toFixed(1)}%</span>
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="pt-5">
                    <p className="text-[11px] uppercase tracking-wider text-text-muted">
                      Retention &amp; Minimization
                    </p>
                    <p className="mt-1 font-serif text-3xl font-semibold text-brand-burgundy">
                      {ov.summary.retention_compliance_pct.toFixed(1)}%
                    </p>
                    <p className="mt-1 text-xs text-text-secondary">
                      Minimization: <span className="font-mono">{ov.summary.minimization_compliance_pct.toFixed(1)}%</span>
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="pt-5">
                    <p className="text-[11px] uppercase tracking-wider text-text-muted">
                      Ownership &amp; Masking
                    </p>
                    <p className="mt-1 font-serif text-3xl font-semibold text-brand-burgundy">
                      {ov.summary.ownership_coverage_pct.toFixed(1)}%
                    </p>
                    <p className="mt-1 text-xs text-text-secondary">
                      Masked/Pseudo: <span className="font-mono">{ov.summary.protection_transform_pct.toFixed(1)}%</span>
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Risk Indicators + Geographic Residency */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-brand-burgundy" />
                      Privacy Risk Indicators
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {ov.privacy_indicators.map((ind) => (
                      <div
                        key={ind.key}
                        className="flex items-center justify-between rounded-xl border border-border-subtle bg-bg-primary/70 px-3.5 py-2.5"
                      >
                        <span className="text-xs font-medium text-text-primary">{ind.label}</span>
                        <Badge
                          variant={
                            ind.count === 0
                              ? "secure"
                              : ind.severity === "critical"
                                ? "critical"
                                : ind.severity === "high"
                                  ? "high"
                                  : "medium"
                          }
                        >
                          {ind.count}
                        </Badge>
                      </div>
                    ))}
                    <p className="pt-1 text-[11px] text-text-muted">{ov.synthetic_notice}</p>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-2">
                  <CardHeader>
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <Globe2 className="h-4 w-4 text-brand-burgundy" />
                        Data Location by Geographic Region
                      </CardTitle>
                      <CardDescription>
                        Synthetic personal data repositories distributed by cloud residency region.
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={ov.geographic_distribution}>
                          <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
                          <XAxis
                            dataKey="geo_region"
                            tick={{ fill: "#795D70", fontSize: 10.5 }}
                          />
                          <YAxis tick={{ fill: "#795D70", fontSize: 11 }} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#FFFAF8",
                              border: "1px solid #E5CED7",
                              borderRadius: "12px",
                              fontSize: "12px",
                            }}
                          />
                          <Bar dataKey="asset_count" name="PII Assets" fill="#501B3D" radius={[6, 6, 0, 0]} />
                          <Bar
                            dataKey="retention_violations"
                            name="Retention Breaches"
                            fill="#FFAB65"
                            radius={[6, 6, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Synthetic PII Inventory Table */}
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Database className="h-4 w-4 text-brand-burgundy" />
                      Synthetic Personal Information Inventory
                    </CardTitle>
                    <CardDescription>
                      Fictional data stores with sensitivity, encryption, retention, minimization,
                      and residency status.
                    </CardDescription>
                  </div>
                  <input
                    type="text"
                    value={piiSearch}
                    onChange={(e) => setPiiSearch(e.target.value)}
                    placeholder="Filter asset, category, region..."
                    className="rounded-xl border border-border-subtle bg-bg-primary px-3 py-1.5 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
                  />
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border-subtle text-[10.5px] uppercase tracking-wider text-text-muted">
                        <tr>
                          <th className="py-2.5 pr-3">Resource</th>
                          <th className="py-2.5 pr-3">Category &amp; Fields</th>
                          <th className="py-2.5 pr-3">Region</th>
                          <th className="py-2.5 pr-3">Records</th>
                          <th className="py-2.5 pr-3">Encryption</th>
                          <th className="py-2.5 pr-3">Retention</th>
                          <th className="py-2.5 pr-3">Owner</th>
                          <th className="py-2.5">Risk</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {filteredInventory.slice(0, 30).map((item) => (
                          <tr key={item.id} className="hover:bg-bg-primary/60">
                            <td className="py-2.5 pr-3">
                              <p className="font-mono text-[11px] font-semibold text-brand-burgundy">
                                {item.resource_uid}
                              </p>
                              <p className="text-[11px] text-text-muted">
                                {item.provider.toUpperCase()} · {item.environment}
                              </p>
                            </td>
                            <td className="py-2.5 pr-3">
                              <p className="font-medium text-text-primary">{item.data_category}</p>
                              <p className="font-mono text-[10px] text-text-muted">
                                {item.pii_fields.slice(0, 3).join(", ")}
                              </p>
                            </td>
                            <td className="py-2.5 pr-3 text-text-secondary">{item.geo_region}</td>
                            <td className="py-2.5 pr-3 font-mono">
                              {item.synthetic_record_count.toLocaleString()}
                            </td>
                            <td className="py-2.5 pr-3">
                              <Badge variant={item.encryption_at_rest ? "secure" : "critical"}>
                                {item.encryption_at_rest ? "Encrypted" : "Unencrypted"}
                              </Badge>
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[11px]">
                              <span
                                className={
                                  item.retention_compliant ? "text-emerald-700" : "text-[#9F1D35]"
                                }
                              >
                                {item.actual_retention_days}d / {item.retention_policy_days}d
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-text-secondary">{item.owner}</td>
                            <td className="py-2.5">
                              <Badge
                                variant={
                                  item.privacy_risk_level === "critical"
                                    ? "critical"
                                    : item.privacy_risk_level === "high"
                                      ? "high"
                                      : item.privacy_risk_level === "medium"
                                        ? "medium"
                                        : "secure"
                                }
                              >
                                {item.privacy_risk_level}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : null}
        </>
      )}

      {/* ==================== TAB 2: INTERACTIVE DATA PRIVACY LAB ==================== */}
      {activeTab === "lab" && (
        <div className="space-y-6">
          {/* Technique Selector & Parameter Controls */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <FlaskConical className="h-4 w-4 text-brand-burgundy" />
                  Interactive Data Privacy Lab (Fictional Canadian Customer Dataset)
                </CardTitle>
                <CardDescription>
                  Compare privacy-enhancing transformations side by side. Experiment with k-Anonymity
                  equivalence classes and vetted OpenDP Differential Privacy with live budget tracking.
                </CardDescription>
              </div>
              <Button
                variant="primary"
                onClick={() => triggerLab(technique)}
                disabled={labMutation.isPending}
              >
                <Sliders className="h-3.5 w-3.5" />
                {labMutation.isPending ? "Running..." : "Run Transformation"}
              </Button>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* 6 Technique Pills */}
              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-6">
                {TECHNIQUES.map((t) => {
                  const selected = technique === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => triggerLab(t.key)}
                      className={cn(
                        "rounded-xl border px-3 py-2.5 text-left transition-all",
                        selected
                          ? "border-brand-burgundy bg-brand-burgundy text-white shadow-editorial"
                          : "border-border-subtle bg-bg-primary text-text-primary hover:border-brand-burgundy/50",
                      )}
                    >
                      <p className="text-xs font-semibold">{t.label}</p>
                      <p
                        className={cn(
                          "mt-0.5 font-mono text-[10px]",
                          selected ? "text-brand-lavender" : "text-text-muted",
                        )}
                      >
                        {t.tag}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Adjustable Sliders + Privacy Budget Tracker */}
              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-border-subtle bg-bg-primary/65 p-4 md:grid-cols-3">
                <div>
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-text-primary">Synthetic Dataset Size (N)</span>
                    <span className="font-mono font-semibold text-brand-burgundy">{datasetSize} rows</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={500}
                    step={50}
                    value={datasetSize}
                    onChange={(e) => setDatasetSize(Number(e.target.value))}
                    className="mt-2 w-full accent-brand-burgundy"
                  />
                </div>

                {technique === "k_anonymity" && (
                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-text-primary">Target k-Anonymity (k)</span>
                      <span className="font-mono font-semibold text-brand-burgundy">k = {kValue}</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={20}
                      step={1}
                      value={kValue}
                      onChange={(e) => setKValue(Number(e.target.value))}
                      className="mt-2 w-full accent-brand-burgundy"
                    />
                  </div>
                )}

                {technique === "generalization" && (
                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-text-primary">Generalization Level</span>
                      <span className="font-mono font-semibold text-brand-burgundy">Level {genLevel}</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={1}
                      value={genLevel}
                      onChange={(e) => setGenLevel(Number(e.target.value))}
                      className="mt-2 w-full accent-brand-burgundy"
                    />
                  </div>
                )}

                {technique === "differential_privacy" && (
                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-text-primary">
                        Privacy Parameter (ε per run)
                      </span>
                      <span className="font-mono font-semibold text-brand-burgundy">
                        ε = {epsilon.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={5.0}
                      step={0.1}
                      value={epsilon}
                      onChange={(e) => setEpsilon(Number(e.target.value))}
                      className="mt-2 w-full accent-brand-burgundy"
                    />
                  </div>
                )}

                {/* Cumulative DP Privacy Budget Meter */}
                <div className="rounded-xl border border-border-subtle bg-bg-card p-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-text-primary">
                      Cumulative DP Budget (ε)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setBudgetSpent(0);
                        setDpQueryRuns(0);
                      }}
                      className="inline-flex items-center gap-1 font-mono text-[10.5px] text-brand-burgundy hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset
                    </button>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-brand-blush">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        budgetPct > 80 ? "bg-[#9F1D35]" : "bg-brand-purple",
                      )}
                      style={{ width: `${budgetPct}%` }}
                    />
                  </div>
                  <p className="mt-1 font-mono text-[10.5px] text-text-secondary">
                    Spent: {budgetSpent.toFixed(2)} / {MAX_PRIVACY_BUDGET_EPS.toFixed(1)} ε ({dpQueryRuns} DP runs)
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {activeLab && (
            <>
              {/* Explanation & Explicit Non-Anonymity / Limitation Warning */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <Card className="lg:col-span-2">
                  <CardContent className="pt-5 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="neutral">{activeLab.technique.replace("_", " ")}</Badge>
                      <span className="font-mono text-xs text-text-muted">
                        N = {activeLab.dataset_size} · {activeLab.processing_time_ms} ms
                      </span>
                    </div>
                    <p className="text-sm text-text-primary">{activeLab.explanation}</p>
                    <div className="flex items-start gap-2.5 rounded-xl border border-brand-burgundy/25 bg-brand-blush/50 p-3 text-xs text-text-primary">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-brand-burgundy" />
                      <p>{activeLab.anonymity_warning}</p>
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-brand-plum text-white border-brand-plum">
                  <CardContent className="pt-5 grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-[11px] uppercase text-brand-lavender">Data Utility</p>
                      <p className="mt-1 font-serif text-3xl font-semibold text-white">
                        {activeLab.data_utility_pct.toFixed(1)}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase text-brand-lavender">Info Loss / Err</p>
                      <p className="mt-1 font-serif text-3xl font-semibold text-brand-apricot">
                        {activeLab.information_loss_pct.toFixed(1)}%
                      </p>
                    </div>
                    <div className="col-span-2 border-t border-white/15 pt-2.5 text-[11px] text-brand-blush/85">
                      Measured dynamically on {activeLab.dataset_size} synthetic customer rows
                      (seed {activeLab.seed}).
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Technique-Specific Deep Analysis: k-Anonymity */}
              {activeLab.details.k_anonymity && (
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>k-Anonymity Equivalence Class Verification</CardTitle>
                      <CardDescription>
                        Quasi-identifiers generalized: Age (L
                        {activeLab.details.k_anonymity.generalization_levels.age_level}), Postal (L
                        {activeLab.details.k_anonymity.generalization_levels.postal_level}), Province
                        (L{activeLab.details.k_anonymity.generalization_levels.province_level}).
                      </CardDescription>
                    </div>
                    <Badge
                      variant={activeLab.details.k_anonymity.k_satisfied ? "secure" : "critical"}
                    >
                      k achieved = {activeLab.details.k_anonymity.k_achieved} (target{" "}
                      {activeLab.details.k_anonymity.k_requested})
                    </Badge>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-3 text-center">
                        <div className="rounded-xl border border-border-subtle bg-bg-primary p-3">
                          <p className="text-[10.5px] uppercase text-text-muted">Eq. Classes</p>
                          <p className="mt-1 font-serif text-2xl font-semibold text-brand-burgundy">
                            {activeLab.details.k_anonymity.equivalence_class_count}
                          </p>
                        </div>
                        <div className="rounded-xl border border-border-subtle bg-bg-primary p-3">
                          <p className="text-[10.5px] uppercase text-text-muted">Avg Size</p>
                          <p className="mt-1 font-serif text-2xl font-semibold text-text-primary">
                            {activeLab.details.k_anonymity.avg_class_size}
                          </p>
                        </div>
                        <div className="rounded-xl border border-border-subtle bg-bg-primary p-3">
                          <p className="text-[10.5px] uppercase text-text-muted">Suppressed</p>
                          <p className="mt-1 font-serif text-2xl font-semibold text-[#9F1D35]">
                            {activeLab.details.k_anonymity.suppressed_records} (
                            {activeLab.details.k_anonymity.suppressed_pct}%)
                          </p>
                        </div>
                      </div>
                      <div className="rounded-xl border border-border-subtle bg-bg-primary/70 p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-purple">
                          Documented Limitations of k-Anonymity
                        </p>
                        <ul className="mt-2 space-y-1.5 text-xs text-text-secondary list-disc pl-4">
                          {activeLab.details.k_anonymity.limitations.map((lim, idx) => (
                            <li key={idx}>{lim}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={activeLab.details.k_anonymity.class_size_distribution}>
                          <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="bucket" tick={{ fill: "#795D70", fontSize: 11 }} />
                          <YAxis tick={{ fill: "#795D70", fontSize: 11 }} />
                          <Tooltip />
                          <Bar
                            dataKey="classes"
                            name="Equivalence Classes"
                            fill="#7B2465"
                            radius={[6, 6, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Technique-Specific Deep Analysis: OpenDP Differential Privacy */}
              {activeLab.details.differential_privacy && (
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <Lock className="h-4 w-4 text-brand-burgundy" />
                        Vetted Differential Privacy Results (OpenDP)
                      </CardTitle>
                      <CardDescription>
                        {activeLab.details.differential_privacy.library} ·{" "}
                        {activeLab.details.differential_privacy.composition_theorem}
                      </CardDescription>
                    </div>
                    <Badge variant="neutral">
                      Verified ε = {activeLab.details.differential_privacy.epsilon_verified}
                    </Badge>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="overflow-x-auto rounded-xl border border-border-subtle">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-bg-primary text-[10.5px] uppercase tracking-wider text-text-muted">
                          <tr>
                            <th className="px-3 py-2">Aggregate Query</th>
                            <th className="px-3 py-2 text-right">True Value</th>
                            <th className="px-3 py-2 text-right">Noisy DP Output</th>
                            <th className="px-3 py-2 text-right">Rel. Error</th>
                            <th className="px-3 py-2 text-right">Sensitivity (Δf)</th>
                            <th className="px-3 py-2 text-right">ε Spent</th>
                            <th className="px-3 py-2">Clamping Bounds</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle font-mono text-[11px]">
                          {activeLab.details.differential_privacy.queries.map((q) => (
                            <tr key={q.metric}>
                              <td className="px-3 py-2 font-sans font-medium text-text-primary">
                                {q.metric}
                              </td>
                              <td className="px-3 py-2 text-right">
                                {q.true_value.toLocaleString()}
                              </td>
                              <td className="px-3 py-2 text-right font-semibold text-brand-burgundy">
                                {q.noisy_value.toLocaleString()}
                              </td>
                              <td className="px-3 py-2 text-right">{q.relative_error_pct}%</td>
                              <td className="px-3 py-2 text-right">{q.sensitivity}</td>
                              <td className="px-3 py-2 text-right">{q.epsilon_spent}</td>
                              <td className="px-3 py-2 font-sans text-text-secondary">
                                {q.clamping_bounds}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="rounded-xl border border-border-subtle bg-bg-primary/70 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-purple">
                        Documented Sensitivity Assumptions
                      </p>
                      <ul className="mt-1.5 space-y-1 text-xs text-text-secondary list-disc pl-4">
                        {activeLab.details.differential_privacy.sensitivity_assumptions.map(
                          (a, idx) => (
                            <li key={idx}>{a}</li>
                          ),
                        )}
                      </ul>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Side-by-Side Original vs Transformed Synthetic Dataset */}
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Original Fictional Dataset (Sample)</CardTitle>
                    <Badge variant="neutral">Synthetic Input</Badge>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead className="border-b border-border-subtle text-[10px] uppercase text-text-muted">
                          <tr>
                            <th className="py-2 pr-2">ID</th>
                            <th className="py-2 pr-2">Name</th>
                            <th className="py-2 pr-2">Age</th>
                            <th className="py-2 pr-2">Postal</th>
                            <th className="py-2 pr-2">Prov</th>
                            <th className="py-2">Income</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle font-mono">
                          {activeLab.original_sample.slice(0, 8).map((row, idx) => (
                            <tr key={idx}>
                              <td className="py-2 pr-2 text-text-secondary">{String(row.customer_id)}</td>
                              <td className="py-2 pr-2 font-sans">{String(row.full_name)}</td>
                              <td className="py-2 pr-2">{String(row.age)}</td>
                              <td className="py-2 pr-2">{String(row.postal_code)}</td>
                              <td className="py-2 pr-2">{String(row.province)}</td>
                              <td className="py-2">${Number(row.income_cad).toLocaleString()}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-brand-burgundy/30">
                  <CardHeader>
                    <CardTitle>Transformed Output ({activeLab.technique.replace("_", " ")})</CardTitle>
                    <Badge variant="secure">Protected View</Badge>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead className="border-b border-border-subtle text-[10px] uppercase text-text-muted">
                          <tr>
                            <th className="py-2 pr-2">ID</th>
                            <th className="py-2 pr-2">Name</th>
                            <th className="py-2 pr-2">Age</th>
                            <th className="py-2 pr-2">Postal</th>
                            <th className="py-2 pr-2">Prov</th>
                            <th className="py-2">Income</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle font-mono">
                          {activeLab.transformed_sample.slice(0, 8).map((row, idx) => (
                            <tr key={idx}>
                              <td className="py-2 pr-2 text-brand-burgundy">{String(row.customer_id)}</td>
                              <td className="py-2 pr-2 font-sans">{String(row.full_name)}</td>
                              <td className="py-2 pr-2 font-semibold">{String(row.age)}</td>
                              <td className="py-2 pr-2">{String(row.postal_code)}</td>
                              <td className="py-2 pr-2">{String(row.province)}</td>
                              <td className="py-2">
                                {typeof row.income_cad === "number"
                                  ? `$${row.income_cad.toLocaleString()}`
                                  : String(row.income_cad)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== TAB 3: PRIVACY VS DATA UTILITY SWEEP ==================== */}
      {activeTab === "utility" && (
        <div className="space-y-6">
          {sweepQuery.isLoading ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Skeleton className="h-80 w-full" />
              <Skeleton className="h-80 w-full" />
            </div>
          ) : sweepQuery.data ? (
            <>
              <div className="rounded-2xl border border-brand-burgundy/25 bg-brand-blush/45 px-4 py-3 text-xs text-text-primary">
                <strong>Methodological Separation:</strong> {sweepQuery.data.methodology_note}{" "}
                <span className="font-mono text-text-secondary">
                  ({sweepQuery.data.entropy_scale_note})
                </span>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Chart 1: k-Anonymity Sweep */}
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>k-Anonymity: Parameter k vs. Information Loss &amp; Utility</CardTitle>
                      <CardDescription>
                        Live NCP information loss, retained data utility, and query accuracy across
                        k = 2 to 20 (N = {sweepQuery.data.dataset_size}).
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={sweepQuery.data.k_anonymity_sweep}>
                          <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="k" tickFormatter={(v) => `k=${v}`} tick={{ fill: "#795D70", fontSize: 11 }} />
                          <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fill: "#795D70", fontSize: 11 }} />
                          <Tooltip />
                          <Legend />
                          <Line type="monotone" dataKey="data_utility_pct" name="Data Utility %" stroke="#501B3D" strokeWidth={2.5} />
                          <Line type="monotone" dataKey="information_loss_pct" name="Info Loss (NCP %)" stroke="#FFAB65" strokeWidth={2.5} />
                          <Line type="monotone" dataKey="aggregate_query_accuracy_pct" name="Query Accuracy %" stroke="#7B2465" strokeDasharray="4 4" strokeWidth={2} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>

                {/* Chart 2: OpenDP Differential Privacy Sweep */}
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>Differential Privacy (OpenDP): ε vs. Query Accuracy</CardTitle>
                      <CardDescription>
                        Empirical aggregate accuracy &amp; relative error (5 OpenDP trials averaged
                        per ε; smaller ε = stronger privacy).
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={sweepQuery.data.differential_privacy_sweep}>
                          <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="epsilon" tickFormatter={(v) => `ε=${v}`} tick={{ fill: "#795D70", fontSize: 11 }} />
                          <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fill: "#795D70", fontSize: 11 }} />
                          <Tooltip />
                          <Legend />
                          <Line type="monotone" dataKey="aggregate_query_accuracy_pct" name="Aggregate Query Accuracy %" stroke="#501B3D" strokeWidth={2.5} />
                          <Line type="monotone" dataKey="avg_relative_error_pct" name="Avg Relative Error %" stroke="#9F1D35" strokeWidth={2} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Technique Comparison & Processing Time Table */}
              <Card>
                <CardHeader>
                  <CardTitle>Experimental Comparison Under Identical Dataset Conditions</CardTitle>
                  <CardDescription>{sweepQuery.data.math_reference}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border-subtle text-[10.5px] uppercase tracking-wider text-text-muted">
                        <tr>
                          <th className="py-2.5 pr-3">Technique</th>
                          <th className="py-2.5 pr-3">Privacy Model</th>
                          <th className="py-2.5 pr-3 text-right">Info Loss</th>
                          <th className="py-2.5 pr-3 text-right">Data Utility</th>
                          <th className="py-2.5 pr-3 text-right">Runtime (ms)</th>
                          <th className="py-2.5">Guarantees Anonymity Alone?</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {sweepQuery.data.technique_comparison.map((row) => (
                          <tr key={row.technique}>
                            <td className="py-2.5 pr-3 font-semibold capitalize text-text-primary">
                              {row.technique.replace("_", " ")}
                            </td>
                            <td className="py-2.5 pr-3 text-text-secondary">{row.privacy_model}</td>
                            <td className="py-2.5 pr-3 text-right font-mono">{row.information_loss_pct}%</td>
                            <td className="py-2.5 pr-3 text-right font-mono font-semibold text-brand-burgundy">
                              {row.data_utility_pct}%
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono">{row.processing_time_ms} ms</td>
                            <td className="py-2.5">
                              <Badge variant="medium">No — see threat model</Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
