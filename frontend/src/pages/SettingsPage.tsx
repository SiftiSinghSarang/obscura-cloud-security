import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, RotateCcw, Save } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorAlert,
  Skeleton,
} from "@/components/ui/primitives";
import { useApp } from "@/context/AppContext";
import {
  api,
  type AggregationMethod,
  type MissingDataStrategy,
  type RiskModelUpdatePayload,
} from "@/lib/api";

const DEFAULT_WEIGHTS: RiskModelUpdatePayload = {
  w_severity: 0.3,
  w_criticality: 0.25,
  w_sensitivity: 0.2,
  w_exposure: 0.15,
  w_control_gap: 0.1,
  missing_data_strategy: "conservative_midpoint",
  aggregation_method: "dominant_bounded_residual",
  residual_alpha: 0.15,
};

export function SettingsPage() {
  const { principal, selectedScenarioSlug, setLoginModalOpen } = useApp();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["risk-model"],
    queryFn: api.getRiskModel,
  });

  const { data: policies = [], isLoading: isLoadingPolicies } = useQuery({
    queryKey: ["policies", selectedScenarioSlug],
    queryFn: () => api.listPolicies({ scenario: selectedScenarioSlug }),
  });

  const [policyCategoryFilter, setPolicyCategoryFilter] = useState("all");
  const [form, setForm] = useState<RiskModelUpdatePayload>(DEFAULT_WEIGHTS);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const togglePolicyMutation = useMutation({
    mutationFn: ({ code, enabled }: { code: string; enabled: boolean }) =>
      api.togglePolicy(code, enabled),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["policies"] });
      await queryClient.invalidateQueries({ queryKey: ["overview"] });
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
    },
  });

  useEffect(() => {
    if (data) {
      setForm({
        w_severity: data.w_severity,
        w_criticality: data.w_criticality,
        w_sensitivity: data.w_sensitivity,
        w_exposure: data.w_exposure,
        w_control_gap: data.w_control_gap,
        missing_data_strategy: data.missing_data_strategy,
        aggregation_method: data.aggregation_method,
        residual_alpha: data.residual_alpha,
      });
    }
  }, [data]);

  const mutation = useMutation({
    mutationFn: (payload: RiskModelUpdatePayload) => api.updateRiskModel(payload),
    onSuccess: async () => {
      setStatusMessage("Experimental risk model updated and logged to the audit trail.");
      await queryClient.invalidateQueries({ queryKey: ["risk-model"] });
      await queryClient.invalidateQueries({ queryKey: ["overview"] });
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
    },
  });

  const weightSum =
    form.w_severity +
    form.w_criticality +
    form.w_sensitivity +
    form.w_exposure +
    form.w_control_gap;
  const isSumValid = Math.abs(weightSum - 1.0) <= 0.0005;
  const canEdit = principal?.role === "admin";
  const canTogglePolicies = principal?.role === "admin" || principal?.role === "analyst";

  const categories = Array.from(new Set(policies.map((p) => p.category))).sort();
  const visiblePolicies =
    policyCategoryFilter === "all"
      ? policies
      : policies.filter((p) => p.category === policyCategoryFilter);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setStatusMessage(null);
    if (!canEdit) {
      setLoginModalOpen(true);
      return;
    }
    if (!isSumValid) return;
    mutation.mutate(form);
  };

  if (isError) {
    return (
      <ErrorAlert
        message={error instanceof Error ? error.message : "Unable to load settings."}
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <div className="space-y-8">
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Experimental Risk Scoring Model Configuration</CardTitle>
          <Badge variant={isSumValid ? "secure" : "critical"}>
            Weight Sum: {(weightSum * 100).toFixed(1)}%
          </Badge>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {!canEdit && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-brand-blush/55 px-4 py-3 text-xs">
                  <div className="flex items-center gap-2 text-text-primary">
                    <Lock className="h-4 w-4 text-brand-burgundy" />
                    <span>
                      Read-only mode ({principal?.role ?? "viewer"}). Sign in as{" "}
                      <code className="font-mono font-semibold">admin</code> to update risk weights.
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    type="button"
                    onClick={() => setLoginModalOpen(true)}
                  >
                    Sign In
                  </Button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {(
                  [
                    ["w_severity", "Finding Severity (default 0.30)"],
                    ["w_criticality", "Business Criticality (default 0.25)"],
                    ["w_sensitivity", "Data Sensitivity (default 0.20)"],
                    ["w_exposure", "Exposure Classification (default 0.15)"],
                    ["w_control_gap", "Control Coverage Gap (default 0.10)"],
                  ] as const
                ).map(([field, label]) => (
                  <div key={field}>
                    <label
                      htmlFor={field}
                      className="block text-xs font-medium text-text-secondary"
                    >
                      {label}
                    </label>
                    <input
                      id={field}
                      type="number"
                      step="0.01"
                      min="0"
                      max="1"
                      disabled={!canEdit}
                      value={form[field]}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          [field]: Number.parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 font-mono text-xs text-text-primary disabled:opacity-60 focus:border-brand-burgundy focus:outline-none"
                    />
                  </div>
                ))}

                <div>
                  <label
                    htmlFor="residual_alpha"
                    className="block text-xs font-medium text-text-secondary"
                  >
                    Bounded Residual Factor α (0.05 – 0.50)
                  </label>
                  <input
                    id="residual_alpha"
                    type="number"
                    step="0.01"
                    min="0.05"
                    max="0.50"
                    disabled={!canEdit}
                    value={form.residual_alpha}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        residual_alpha: Number.parseFloat(e.target.value) || 0.15,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 font-mono text-xs text-text-primary disabled:opacity-60 focus:border-brand-burgundy focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="missing_data_strategy"
                    className="block text-xs font-medium text-text-secondary"
                  >
                    Missing Attribute Strategy
                  </label>
                  <select
                    id="missing_data_strategy"
                    disabled={!canEdit}
                    value={form.missing_data_strategy}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        missing_data_strategy: e.target.value as MissingDataStrategy,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary disabled:opacity-60 focus:border-brand-burgundy focus:outline-none"
                  >
                    <option value="conservative_midpoint">
                      Conservative Midpoint (50/100 + Unknown Badge) [Default]
                    </option>
                    <option value="penalize_unknown">
                      Penalize Unknown (75/100 Risk Factor)
                    </option>
                    <option value="exclude_and_flag">
                      Exclude Unknown Factor &amp; Flag Coverage Gap
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="aggregation_method"
                    className="block text-xs font-medium text-text-secondary"
                  >
                    Resource-Level Risk Aggregation
                  </label>
                  <select
                    id="aggregation_method"
                    disabled={!canEdit}
                    value={form.aggregation_method}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        aggregation_method: e.target.value as AggregationMethod,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary disabled:opacity-60 focus:border-brand-burgundy focus:outline-none"
                  >
                    <option value="dominant_bounded_residual">
                      Dominant Finding + Bounded Residual [Default]
                    </option>
                    <option value="probabilistic_union">
                      Probabilistic Union (Experimental Comparison)
                    </option>
                  </select>
                </div>
              </div>

              {!isSumValid && (
                <p className="text-xs font-medium text-[#9F1D35]">
                  Weights must sum to exactly 1.00 (100%). Current total is{" "}
                  {(weightSum * 100).toFixed(1)}%.
                </p>
              )}

              {mutation.isError && (
                <ErrorAlert
                  title="Update Rejected"
                  message={
                    mutation.error instanceof Error
                      ? mutation.error.message
                      : "Failed to save risk model."
                  }
                />
              )}

              {statusMessage && (
                <div className="rounded-xl border border-[#BEDEC9] bg-[#E8F3EC] px-3.5 py-2.5 text-xs text-[#216944]">
                  {statusMessage}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-4">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!canEdit}
                  onClick={() => setForm(DEFAULT_WEIGHTS)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore Proposed Defaults
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!canEdit || !isSumValid || mutation.isPending}
                >
                  <Save className="h-3.5 w-3.5" />
                  {mutation.isPending ? "Saving..." : "Save Risk Model"}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Methodology Notes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs leading-relaxed text-text-secondary">
          <p>
            <strong className="text-text-primary">Deduplication:</strong> Findings are
            uniquely keyed by{" "}
            <code className="font-mono text-text-primary">(scenario, resource, policy)</code>{" "}
            so repeated evaluations never inflate aggregate scores.
          </p>
          <p>
            <strong className="text-text-primary">Dominant + Bounded Residual:</strong>{" "}
            Highlights the worst risk driver while adding bounded incremental weight for
            compounding failures without runaway summation.
          </p>
          <p>
            <strong className="text-text-primary">Probabilistic Union:</strong> Experimental
            Research Lab alternative assuming statistical independence across findings.
          </p>
          <p>
            <strong className="text-text-primary">Conservative Midpoint (50/100):</strong>{" "}
            Balances blind-spot risk without falsely asserting zero or maximum risk on
            missing telemetry, paired with explicit <code className="font-mono">unknown</code>{" "}
            indicators.
          </p>
        </CardContent>
      </Card>
    </div>

    {/* Modular Defensive Policy Engine Catalog (28 YAML Policies) */}
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Security Policy Engine Catalog ({policies.length} YAML Policies)</CardTitle>
          <p className="mt-0.5 text-xs text-text-secondary">
            Enable or disable individual defensive policies. Changes immediately re-evaluate the
            active synthetic environment and recalculate risk scores.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter policies by category"
            value={policyCategoryFilter}
            onChange={(e) => setPolicyCategoryFilter(e.target.value)}
            className="rounded-lg border border-border-subtle bg-bg-primary px-3 py-1.5 text-xs font-medium text-text-primary focus:border-brand-burgundy focus:outline-none"
          >
            <option value="all">All Categories ({policies.length})</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat.replace("_", " ")}
              </option>
            ))}
          </select>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {isLoadingPolicies ? (
          <div className="space-y-2.5 p-6">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border-subtle bg-bg-primary/55 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                <tr>
                  <th className="py-3 pl-6 pr-3">Policy</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Severity</th>
                  <th className="py-3 px-3 text-right">Pass</th>
                  <th className="py-3 px-3 text-right">Fail</th>
                  <th className="py-3 px-3 text-right">Unknown</th>
                  <th className="py-3 pl-3 pr-6 text-right">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {visiblePolicies.map((pol) => (
                  <tr key={pol.policy_code} className="hover:bg-bg-primary/65">
                    <td className="py-3.5 pl-6 pr-3">
                      <p className="font-semibold text-text-primary">{pol.title}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-text-muted">
                        {pol.policy_code} · Effort: {pol.effort_hours}h
                      </p>
                    </td>
                    <td className="py-3.5 px-3 capitalize text-text-secondary">
                      {pol.category.replace("_", " ")}
                    </td>
                    <td className="py-3.5 px-3">
                      <Badge variant={pol.severity} className="capitalize">
                        {pol.severity}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-[#216944]">
                      {pol.pass_count}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-[#9F1D35]">
                      {pol.fail_count}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-text-secondary">
                      {pol.unknown_count}
                    </td>
                    <td className="py-3.5 pl-3 pr-6 text-right">
                      <Button
                        size="sm"
                        variant={pol.enabled ? "primary" : "secondary"}
                        disabled={togglePolicyMutation.isPending}
                        onClick={() => {
                          if (!canTogglePolicies) {
                            setLoginModalOpen(true);
                            return;
                          }
                          togglePolicyMutation.mutate({
                            code: pol.policy_code,
                            enabled: !pol.enabled,
                          });
                        }}
                      >
                        {pol.enabled ? "Enabled" : "Disabled"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
    </div>
  );
}
