import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Columns3,
  History,
  RotateCcw,
  Search,
  ShieldCheck,
  Table2,
  Wrench,
  X,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorAlert,
  Skeleton,
} from "@/components/ui/primitives";
import { useAppContext } from "@/context/AppContext";
import {
  api,
  ApiError,
  type RemediationItem,
  type RemediationStatus,
} from "@/lib/api";
import { cn, formatUtcTimestamp } from "@/lib/utils";

const STATUS_META: Array<{
  key: RemediationStatus;
  label: string;
  accent: string;
}> = [
  { key: "open", label: "Open", accent: "border-t-[#9F1D35]" },
  { key: "under_review", label: "Under Review", accent: "border-t-brand-purple" },
  { key: "in_progress", label: "In Progress", accent: "border-t-brand-apricot" },
  { key: "resolved", label: "Resolved (Verified)", accent: "border-t-emerald-700" },
  { key: "accepted_risk", label: "Accepted Risk", accent: "border-t-text-muted" },
];

function sevBadge(sev: string) {
  if (sev === "critical") return "critical" as const;
  if (sev === "high") return "high" as const;
  if (sev === "medium") return "medium" as const;
  return "low" as const;
}

export function RemediationPage() {
  const { selectedScenarioSlug } = useAppContext();
  const queryClient = useQueryClient();

  const [viewMode, setViewMode] = useState<"kanban" | "table">("kanban");
  const [searchQuery, setSearchQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const [selectedFindingId, setSelectedFindingId] = useState<number | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Drawer form state
  const [formStatus, setFormStatus] = useState<RemediationStatus>("open");
  const [formAssignee, setFormAssignee] = useState("");
  const [formDueDate, setFormDueDate] = useState("");
  const [formNotes, setFormNotes] = useState("");

  const boardQuery = useQuery({
    queryKey: [
      "remediation-board",
      selectedScenarioSlug,
      severityFilter,
      providerFilter,
      searchQuery,
    ],
    queryFn: () =>
      api.remediationBoard({
        scenario: selectedScenarioSlug,
        severity: severityFilter === "all" ? undefined : severityFilter,
        provider: providerFilter === "all" ? undefined : providerFilter,
        q: searchQuery.trim() || undefined,
      }),
  });

  const historyQuery = useQuery({
    queryKey: ["remediation-history", selectedFindingId],
    enabled: selectedFindingId !== null,
    queryFn: () => api.remediationHistory(selectedFindingId!),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["remediation-board"] });
    void queryClient.invalidateQueries({ queryKey: ["remediation-history"] });
    void queryClient.invalidateQueries({ queryKey: ["overview"] });
    void queryClient.invalidateQueries({ queryKey: ["compliance-overview"] });
  };

  const updateMutation = useMutation({
    mutationFn: (payload: {
      findingId: number;
      status: RemediationStatus;
      assignee: string | null;
      due_date: string | null;
      notes: string | null;
    }) =>
      api.updateRemediation(payload.findingId, {
        status: payload.status,
        assignee: payload.assignee,
        due_date: payload.due_date || null,
        notes: payload.notes,
      }),
    onSuccess: (res) => {
      setFeedbackBanner({
        type: "success",
        text: `Updated workflow status to "${res.status.replace("_", " ")}" (posture ${res.posture_after.toFixed(1)}/100).`,
      });
      invalidateAll();
    },
    onError: (err) => {
      setFeedbackBanner({
        type: "error",
        text: err instanceof ApiError ? err.message : "Failed to update remediation workflow.",
      });
    },
  });

  const applyFixMutation = useMutation({
    mutationFn: (payload: { findingId: number; assignee?: string; note?: string }) =>
      api.applyRemediationFix(payload.findingId, {
        assignee: payload.assignee,
        note: payload.note,
      }),
    onSuccess: (res) => {
      setFormStatus("resolved");
      setFeedbackBanner({
        type: "success",
        text: `${res.finding_uid}: ${res.change_applied}. Policy re-evaluated: ${res.re_evaluation_outcome.toUpperCase()} (Posture ${res.posture_before.toFixed(1)} → ${res.posture_after.toFixed(1)}).`,
      });
      invalidateAll();
    },
    onError: (err) => {
      setFeedbackBanner({
        type: "error",
        text: err instanceof ApiError ? err.message : "Policy re-evaluation failed.",
      });
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => api.resetRemediationEnvironment(selectedScenarioSlug),
    onSuccess: (res) => {
      setSelectedFindingId(null);
      setFeedbackBanner({ type: "success", text: res.message });
      invalidateAll();
    },
  });

  const openItemDrawer = (item: RemediationItem) => {
    setSelectedFindingId(item.id);
    setFormStatus(item.status);
    setFormAssignee(item.assignee ?? "");
    setFormDueDate(item.due_date ?? "");
    setFormNotes(item.notes ?? "");
    setFeedbackBanner(null);
  };

  const data = boardQuery.data;

  return (
    <div className="space-y-6">
      {/* View & Reset Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border-subtle bg-bg-card p-1">
          <button
            type="button"
            onClick={() => setViewMode("kanban")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              viewMode === "kanban"
                ? "bg-brand-burgundy text-white"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            <Columns3 className="h-3.5 w-3.5" /> Kanban Board
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              viewMode === "table"
                ? "bg-brand-burgundy text-white"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            <Table2 className="h-3.5 w-3.5" /> Table View
          </button>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => resetMutation.mutate()}
          disabled={resetMutation.isPending}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {resetMutation.isPending ? "Restoring..." : "Restore Baseline"}
        </Button>
      </div>

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          className={cn(
            "flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-xs",
            feedbackBanner.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-[#9F1D35]/40 bg-[#FCE8EC] text-[#7A1026]",
          )}
        >
          <div className="flex items-start gap-2.5">
            {feedbackBanner.type === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <p className="font-medium">{feedbackBanner.text}</p>
          </div>
          <button type="button" onClick={() => setFeedbackBanner(null)} aria-label="Dismiss">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Filter Bar + Status Counters */}
      <Card>
        <CardContent className="pt-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-text-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search finding, resource, owner..."
                className="rounded-xl border border-border-subtle bg-bg-primary py-1.5 pl-8 pr-3 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="rounded-xl border border-border-subtle bg-bg-primary px-3 py-1.5 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <select
              aria-label="Filter provider"
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="rounded-xl border border-border-subtle bg-bg-primary px-3 py-1.5 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
            >
              <option value="all">All Providers</option>
              <option value="aws">AWS</option>
              <option value="azure">Azure</option>
              <option value="gcp">GCP</option>
            </select>
          </div>

          {data && (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-mono text-text-secondary">
                Live Posture:{" "}
                <strong className="text-brand-burgundy">{data.posture_score.toFixed(1)}/100</strong>
              </span>
              {STATUS_META.map((s) => (
                <Badge key={s.key} variant="neutral">
                  {s.label}: {data.status_counts[s.key] ?? 0}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {boardQuery.isError && (
        <ErrorAlert
          message={
            boardQuery.error instanceof Error ? boardQuery.error.message : "Failed to load board."
          }
          onRetry={() => void boardQuery.refetch()}
        />
      )}

      {boardQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-80 w-full" />
          ))}
        </div>
      ) : data ? (
        viewMode === "kanban" ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
            {STATUS_META.map((col) => {
              const items = data.columns[col.key] ?? [];
              return (
                <div
                  key={col.key}
                  className={cn(
                    "rounded-2xl border border-border-subtle border-t-4 bg-bg-card p-3.5 shadow-editorial flex flex-col max-h-[640px]",
                    col.accent,
                  )}
                >
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-text-primary">
                      {col.label}
                    </h2>
                    <Badge variant="neutral">{items.length}</Badge>
                  </div>
                  <div className="space-y-2.5 overflow-y-auto pr-1">
                    {items.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-border-subtle p-4 text-center text-[11px] text-text-muted">
                        No findings in this stage
                      </p>
                    ) : (
                      items.slice(0, 20).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => openItemDrawer(item)}
                          className={cn(
                            "w-full rounded-xl border bg-bg-primary/75 p-3 text-left transition-all hover:border-brand-burgundy",
                            selectedFindingId === item.id
                              ? "border-brand-burgundy ring-2 ring-brand-burgundy/20"
                              : "border-border-subtle",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10.5px] font-semibold text-brand-burgundy">
                              {item.finding_uid}
                            </span>
                            <Badge variant={sevBadge(item.severity)}>{item.severity}</Badge>
                          </div>
                          <p className="mt-1.5 text-xs font-semibold text-text-primary line-clamp-2">
                            {item.title}
                          </p>
                          <p className="mt-1 font-mono text-[10px] text-text-muted truncate">
                            {item.resource_uid} · {item.provider.toUpperCase()}
                          </p>
                          <div className="mt-2 flex items-center justify-between text-[10.5px] text-text-secondary">
                            <span>{item.assignee ? item.assignee.split(" (")[0] : "Unassigned"}</span>
                            <span className="font-mono font-semibold">Risk {item.risk_score}</span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Remediation Queue ({data.items.length} shown)</CardTitle>
            </CardHeader>
            <CardContent>
              {data.items.length === 0 ? (
                <EmptyState
                  title="No matching remediation items"
                  description="Broaden your filters to inspect open or resolved findings."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border-subtle text-[10.5px] uppercase tracking-wider text-text-muted">
                      <tr>
                        <th className="py-2.5 pr-3">Finding</th>
                        <th className="py-2.5 pr-3">Resource</th>
                        <th className="py-2.5 pr-3">Severity</th>
                        <th className="py-2.5 pr-3">Status</th>
                        <th className="py-2.5 pr-3">Owner</th>
                        <th className="py-2.5 pr-3 text-right">Risk</th>
                        <th className="py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {data.items.slice(0, 40).map((item) => (
                        <tr key={item.id} className="hover:bg-bg-primary/60">
                          <td className="py-2.5 pr-3">
                            <p className="font-mono text-[11px] font-semibold text-brand-burgundy">
                              {item.finding_uid}
                            </p>
                            <p className="text-text-primary">{item.title}</p>
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-text-secondary">
                            {item.resource_uid}
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge variant={sevBadge(item.severity)}>{item.severity}</Badge>
                          </td>
                          <td className="py-2.5 pr-3 capitalize text-text-secondary">
                            {item.status.replace("_", " ")}
                          </td>
                          <td className="py-2.5 pr-3 text-text-secondary">
                            {item.assignee ?? "Unassigned"}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono font-semibold">
                            {item.risk_score}
                          </td>
                          <td className="py-2.5 text-right">
                            <Button size="sm" variant="secondary" onClick={() => openItemDrawer(item)}>
                              Manage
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
        )
      ) : null}

      {/* Remediation Detail Drawer */}
      {selectedFindingId !== null && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-brand-plum/35 backdrop-blur-[2px]"
          role="dialog"
          aria-label="Remediation details"
        >
          <div className="h-full w-full max-w-xl overflow-y-auto border-l border-border-subtle bg-bg-card p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-border-subtle pb-4">
              <div>
                <p className="font-mono text-xs font-semibold text-brand-purple">
                  {historyQuery.data?.finding_uid ?? `FND-${selectedFindingId}`} ·{" "}
                  {historyQuery.data?.policy_code}
                </p>
                <h2 className="mt-1 font-serif text-2xl font-semibold text-text-primary">
                  {historyQuery.data?.title ?? "Loading finding..."}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFindingId(null)}
                aria-label="Close remediation panel"
                className="rounded-lg p-1.5 text-text-muted hover:bg-bg-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {historyQuery.isLoading ? (
              <Skeleton className="h-64 w-full" />
            ) : historyQuery.data ? (
              <>
                <div className="rounded-xl border border-border-subtle bg-bg-primary/70 p-4 space-y-2 text-xs">
                  <p className="font-semibold text-brand-burgundy">
                    Recommended Defensive Action ({historyQuery.data.resource_uid})
                  </p>
                  <p className="text-text-primary">{historyQuery.data.remediation_guidance}</p>
                  <div className="grid grid-cols-2 gap-2 pt-2 font-mono text-[10.5px]">
                    <div className="rounded-lg bg-bg-card p-2 border border-border-subtle">
                      <span className="text-text-muted block">Expected</span>
                      {JSON.stringify(historyQuery.data.expected_state)}
                    </div>
                    <div className="rounded-lg bg-bg-card p-2 border border-border-subtle">
                      <span className="text-text-muted block">Actual ({historyQuery.data.evaluation_outcome})</span>
                      {JSON.stringify(historyQuery.data.actual_state)}
                    </div>
                  </div>
                </div>

                {/* Live Apply Fix & Mandatory Policy Re-Evaluation */}
                {historyQuery.data.status !== "resolved" && (
                  <div className="rounded-2xl border border-brand-burgundy/30 bg-brand-plum p-4 text-white space-y-2.5">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-brand-apricot" />
                      <h3 className="text-sm font-semibold">
                        Apply Isolated Demo Fix &amp; Re-Evaluate Policy
                      </h3>
                    </div>
                    <p className="text-xs text-brand-blush/90">
                      Marking a finding as Resolved requires a verified PASS from the OBSCURA
                      policy engine. Apply the simulated defensive control below to re-evaluate
                      automatically.
                    </p>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        applyFixMutation.mutate({
                          findingId: historyQuery.data!.finding_id,
                          assignee: formAssignee || undefined,
                          note: formNotes || undefined,
                        })
                      }
                      disabled={applyFixMutation.isPending}
                      className="bg-brand-apricot text-brand-plum border-0 hover:bg-brand-apricot/90 font-semibold"
                    >
                      <Wrench className="h-3.5 w-3.5" />
                      {applyFixMutation.isPending
                        ? "Applying & Re-Evaluating..."
                        : "Apply Fix & Verify Policy PASS"}
                    </Button>
                  </div>
                )}

                {/* Workflow Form */}
                <div className="space-y-3 rounded-2xl border border-border-subtle bg-bg-primary/50 p-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-text-muted">
                        Workflow Status
                      </label>
                      <select
                        value={formStatus}
                        onChange={(e) => setFormStatus(e.target.value as RemediationStatus)}
                        className="mt-1 w-full rounded-xl border border-border-subtle bg-bg-card px-3 py-2 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
                      >
                        {STATUS_META.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-text-muted">
                        Fictional Owner
                      </label>
                      <select
                        value={formAssignee}
                        onChange={(e) => setFormAssignee(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border-subtle bg-bg-card px-3 py-2 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
                      >
                        <option value="">Unassigned</option>
                        {(data?.fictional_owners ?? []).map((owner) => (
                          <option key={owner} value={owner}>
                            {owner}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase text-text-muted">
                      Target Remediation Deadline
                    </label>
                    <input
                      type="date"
                      value={formDueDate}
                      onChange={(e) => setFormDueDate(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-bg-card px-3 py-2 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase text-text-muted">
                      Engineering Notes
                    </label>
                    <textarea
                      rows={3}
                      value={formNotes}
                      onChange={(e) => setFormNotes(e.target.value)}
                      placeholder="Document defensive plan, compensating controls, or review notes..."
                      className="mt-1 w-full rounded-xl border border-border-subtle bg-bg-card px-3 py-2 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
                    />
                  </div>

                  <Button
                    variant="primary"
                    onClick={() =>
                      updateMutation.mutate({
                        findingId: historyQuery.data!.finding_id,
                        status: formStatus,
                        assignee: formAssignee || null,
                        due_date: formDueDate || null,
                        notes: formNotes || null,
                      })
                    }
                    disabled={updateMutation.isPending}
                  >
                    {updateMutation.isPending ? "Saving..." : "Save Workflow Update"}
                  </Button>
                </div>

                {/* Remediation History Timeline */}
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
                    <History className="h-3.5 w-3.5 text-brand-burgundy" />
                    Remediation History ({historyQuery.data.events.length})
                  </h3>
                  <div className="mt-2.5 space-y-2">
                    {historyQuery.data.events.length === 0 ? (
                      <p className="text-xs text-text-muted">
                        No remediation actions recorded yet for this finding.
                      </p>
                    ) : (
                      historyQuery.data.events.map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded-xl border border-border-subtle bg-bg-primary/60 p-3 text-xs"
                        >
                          <div className="flex items-center justify-between font-mono text-[10.5px] text-text-muted">
                            <span>
                              {ev.actor_username} · {ev.action}
                            </span>
                            <span>{formatUtcTimestamp(ev.created_at)}</span>
                          </div>
                          {ev.note && <p className="mt-1 text-text-primary">{ev.note}</p>}
                          {ev.posture_delta !== null && ev.posture_delta !== 0 && (
                            <p className="mt-1 font-mono text-[10.5px] text-emerald-700">
                              Posture delta: {ev.posture_delta > 0 ? "+" : ""}
                              {ev.posture_delta} pts
                            </p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
