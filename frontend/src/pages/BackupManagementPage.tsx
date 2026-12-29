import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Link2,
  Lock,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { ProviderIcon } from "@/components/brand/ProviderIcon";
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
import { api, type BackupSimulationResponse } from "@/lib/api";

type BackupSimAction =
  | "create_backup"
  | "schedule_backup"
  | "change_retention"
  | "test_integrity"
  | "restore_resource"
  | "recover_failed_backup";

const TYPE_COLORS = ["#501B3D", "#7B2465", "#C99AE5", "#FFAB65", "#216944"];

export function BackupManagementPage() {
  const { selectedScenarioSlug } = useApp();

  const [provider, setProvider] = useState("all");
  const [backupType, setBackupType] = useState("all");
  const [jobStatus, setJobStatus] = useState("all");
  const [brokenOnly, setBrokenOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedUid, setExpandedUid] = useState<string | null>(null);

  const [simAction, setSimAction] = useState<BackupSimAction>("recover_failed_backup");
  const [simBackupType, setSimBackupType] = useState<
    "full" | "incremental" | "differential" | "snapshot" | "immutable"
  >("immutable");
  const [simRetention, setSimRetention] = useState(90);
  const [simFrequency, setSimFrequency] = useState<"hourly" | "every_6h" | "daily" | "weekly">(
    "hourly",
  );
  const [simResult, setSimResult] = useState<BackupSimulationResponse | null>(null);

  const backupsQuery = useQuery({
    queryKey: [
      "resilience-backups",
      selectedScenarioSlug,
      provider,
      backupType,
      jobStatus,
      brokenOnly,
      search.trim(),
    ],
    queryFn: () =>
      api.resilienceBackups({
        scenario: selectedScenarioSlug,
        provider,
        backup_type: backupType,
        job_status: jobStatus,
        broken_only: brokenOnly,
        search: search.trim() || undefined,
      }),
  });

  const simMutation = useMutation({
    mutationFn: (overrideBackupUid?: string) =>
      api.simulateResilienceBackup({
        scenario: selectedScenarioSlug,
        action: simAction,
        backup_uid: overrideBackupUid,
        backup_type: simBackupType,
        retention_days: simRetention,
        frequency: simFrequency,
      }),
    onSuccess: (res) => setSimResult(res),
  });

  if (backupsQuery.isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (backupsQuery.isError || !backupsQuery.data) {
    return (
      <ErrorAlert
        message={backupsQuery.error instanceof Error ? backupsQuery.error.message : "Failed to load backup governance data."}
        onRetry={() => void backupsQuery.refetch()}
      />
    );
  }

  const data = backupsQuery.data;
  const s = data.summary;

  return (
    <div className="space-y-6">
      {/* Distinction Banner: Backup Succeeded != Verified Restoration */}
      <div className="flex items-start gap-3 rounded-xl border border-brand-burgundy/25 bg-brand-blush/50 px-4 py-3 text-xs text-text-primary">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-burgundy" />
        <div>
          <p className="font-semibold text-brand-burgundy">
            Backup Success ≠ Verified Restoration
            <TermTooltip term="Verified Restorable" />
          </p>
          <p className="mt-0.5 text-text-secondary">
            {s.separate_controls.distinction_note} Currently{" "}
            <strong>{s.untested_succeeded_jobs}</strong> succeeded job(s) have not yet passed a restoration test.
          </p>
        </div>
      </div>

      {/* 3-2-1 Strategy Assessment + Separate Immutability & Restoration Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-1.5">
                Educational 3-2-1 Backup Strategy Assessment
                <TermTooltip term="3-2-1" />
              </CardTitle>
              <CardDescription>
                Evaluated independently across {s.protected_resources} protected stateful resources ({s.backup_coverage_pct}% coverage).
              </CardDescription>
            </div>
            <Badge variant="accent">
              Full 3-2-1: {s.strategy_321.full_321_compliant_pct}%
            </Badge>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              {
                num: "3",
                title: "Three Copies of Data",
                pct: s.strategy_321.three_copies_pct,
                desc: "Primary data plus two independent backup copies.",
              },
              {
                num: "2",
                title: "Two Storage Media Types",
                pct: s.strategy_321.two_media_types_pct,
                desc: "Distinct media tiers (object, snapshot, vault, archive).",
              },
              {
                num: "1",
                title: "One Off-Site Copy",
                pct: s.strategy_321.one_offsite_copy_pct,
                desc: "Geographically separated vault for regional disasters.",
              },
            ].map((rule) => (
              <div key={rule.num} className="rounded-xl border border-border-subtle bg-bg-primary p-4">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-brand-plum font-serif text-sm font-bold text-white">
                  {rule.num}
                </span>
                <p className="mt-2 text-xs font-semibold text-text-primary">{rule.title}</p>
                <p className="mt-1 font-serif text-2xl font-bold text-brand-burgundy">
                  {rule.pct}%
                </p>
                <div className="mt-2 h-1.5 w-full rounded-full bg-bg-elevated overflow-hidden">
                  <div className="h-full rounded-full bg-brand-burgundy" style={{ width: `${rule.pct}%` }} />
                </div>
                <p className="mt-1.5 text-[10.5px] text-text-muted">{rule.desc}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Separate Resilience Controls</CardTitle>
              <CardDescription>Tracked outside classic 3-2-1 compliance.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl border border-border-subtle bg-bg-primary p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-text-primary flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-brand-burgundy" />
                  Immutability (WORM)
                  <TermTooltip term="Immutability" />
                </span>
                <span className="font-serif text-xl font-bold text-brand-burgundy">
                  {s.separate_controls.immutability_coverage_pct}%
                </span>
              </div>
              <p className="mt-1 text-[11px] text-text-muted">
                Protects backup vaults from ransomware encryption or malicious deletion.
              </p>
            </div>
            <div className="rounded-xl border border-border-subtle bg-bg-primary p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-text-primary flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#216944]" />
                  Restoration Testing
                </span>
                <span className="font-serif text-xl font-bold text-[#216944]">
                  {s.separate_controls.restoration_testing_coverage_pct}%
                </span>
              </div>
              <p className="mt-1 text-[11px] text-text-muted">
                {s.verified_restorable_jobs} verified restorable · {s.broken_chains} broken chain(s).
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Backup Type Distribution + Interactive Backup Simulation Studio */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Backup Types</CardTitle>
              <CardDescription>Full, Incremental, Differential, Snapshot &amp; Immutable.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.type_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: "#795D70" }} />
                <YAxis tick={{ fontSize: 11, fill: "#795D70" }} />
                <Tooltip />
                <Bar dataKey="count" name="Jobs" radius={[6, 6, 0, 0]}>
                  {data.type_distribution.map((row, idx) => (
                    <Cell key={row.backup_type} fill={TYPE_COLORS[idx % TYPE_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2 border-brand-burgundy/25">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <DatabaseBackup className="h-4 w-4 text-brand-burgundy" />
                Reversible Backup Governance Simulator
              </CardTitle>
              <CardDescription>
                Simulate creating backups, scheduling, retention changes, integrity verification, sandbox restoration, or repairing failed chains.
              </CardDescription>
            </div>
            {simResult && (
              <Button variant="ghost" size="sm" onClick={() => setSimResult(null)}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label htmlFor="bkp-sim-action" className="block text-[11px] font-semibold text-text-secondary">
                  Backup Action
                </label>
                <select
                  id="bkp-sim-action"
                  value={simAction}
                  onChange={(e) => setSimAction(e.target.value as BackupSimAction)}
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 text-xs"
                >
                  <option value="recover_failed_backup">Recover Failed Backups &amp; Repair Chains</option>
                  <option value="restore_resource">Run Sandbox Restoration Drill (Verify Restorable)</option>
                  <option value="create_backup">Create New Off-Site Synthetic Backup</option>
                  <option value="schedule_backup">Tighten Backup Schedule Frequency</option>
                  <option value="change_retention">Update Retention Window</option>
                  <option value="test_integrity">Run SHA-256 Checksum Integrity Check</option>
                </select>
              </div>
              <div>
                <label htmlFor="bkp-sim-type" className="block text-[11px] font-semibold text-text-secondary">
                  Backup Type
                </label>
                <select
                  id="bkp-sim-type"
                  value={simBackupType}
                  onChange={(e) => setSimBackupType(e.target.value as typeof simBackupType)}
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 text-xs"
                >
                  <option value="immutable">Immutable</option>
                  <option value="full">Full</option>
                  <option value="incremental">Incremental</option>
                  <option value="differential">Differential</option>
                  <option value="snapshot">Snapshot</option>
                </select>
              </div>
              <div>
                <label htmlFor="bkp-sim-ret" className="block text-[11px] font-semibold text-text-secondary">
                  Retention (days) / Freq
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="bkp-sim-ret"
                    type="number"
                    min={7}
                    max={3650}
                    value={simRetention}
                    onChange={(e) => setSimRetention(Number(e.target.value))}
                    className="w-16 rounded-lg border border-border-subtle bg-bg-primary px-2 py-1.5 font-mono text-xs"
                  />
                  <select
                    aria-label="Backup frequency"
                    value={simFrequency}
                    onChange={(e) => setSimFrequency(e.target.value as typeof simFrequency)}
                    className="flex-1 rounded-lg border border-border-subtle bg-bg-primary px-1.5 py-1.5 text-xs"
                  >
                    <option value="hourly">Hourly</option>
                    <option value="every_6h">6h</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>
              </div>
            </div>

            <Button variant="primary" onClick={() => simMutation.mutate(undefined)} disabled={simMutation.isPending}>
              <Play className="h-3.5 w-3.5" />
              {simMutation.isPending ? "Simulating Recovery..." : "Simulate Backup Operation"}
            </Button>

            {simResult && (
              <div className="rounded-xl border border-border-subtle bg-bg-primary p-4 space-y-3">
                {/* Animated Recovery Progress Indicator */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-brand-burgundy">
                      {simResult.steps_executed[0]}
                    </span>
                    <span className="font-mono text-[#216944]">100% Complete</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-bg-elevated overflow-hidden">
                    <div className="h-full w-full rounded-full bg-[#216944] transition-all duration-500" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-lg border border-border-subtle bg-bg-card p-2.5">
                    <p className="text-[10px] text-text-muted">Broken Chains</p>
                    <p className="font-mono text-xs font-semibold">
                      {simResult.current.broken_chains} → {simResult.projected.broken_chains}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-subtle bg-bg-card p-2.5">
                    <p className="text-[10px] text-text-muted">Verified Restorable</p>
                    <p className="font-mono text-xs font-semibold text-[#216944]">
                      {simResult.current.verified_restorable_jobs} → {simResult.projected.verified_restorable_jobs}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-subtle bg-bg-card p-2.5">
                    <p className="text-[10px] text-text-muted">Restore Test Cov.</p>
                    <p className="font-mono text-xs font-semibold">
                      {simResult.current.restoration_testing_coverage_pct}% → {simResult.projected.restoration_testing_coverage_pct}%
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-subtle bg-bg-card p-2.5">
                    <p className="text-[10px] text-text-muted">Resilience Score</p>
                    <p className="font-mono text-xs font-semibold text-brand-burgundy">
                      {simResult.current.resilience_score} → {simResult.projected.resilience_score} ({simResult.deltas.resilience_score >= 0 ? "+" : ""}
                      {simResult.deltas.resilience_score})
                    </p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Backup Inventory & Chain Dependency Table */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Backup Jobs &amp; Chain Dependency Explorer</CardTitle>
            <CardDescription>
              Click any backup job to inspect its ancestor chain lineage (Full → Incremental / Differential), checksum integrity, and restoration status.
            </CardDescription>
          </div>
          <Badge variant="neutral">{data.total_filtered} Jobs</Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-text-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search backup ID, resource UID, storage vault..."
                className="w-full rounded-lg border border-border-subtle bg-bg-primary pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
            <select
              aria-label="Filter backups by provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Providers</option>
              <option value="aws">AWS</option>
              <option value="azure">Azure</option>
              <option value="gcp">GCP</option>
            </select>
            <select
              aria-label="Filter backups by type"
              value={backupType}
              onChange={(e) => setBackupType(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Types</option>
              <option value="full">Full</option>
              <option value="incremental">Incremental</option>
              <option value="differential">Differential</option>
              <option value="snapshot">Snapshot</option>
              <option value="immutable">Immutable</option>
            </select>
            <select
              aria-label="Filter backups by job status"
              value={jobStatus}
              onChange={(e) => setJobStatus(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="succeeded">Succeeded</option>
              <option value="failed">Failed</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={brokenOnly}
                onChange={(e) => setBrokenOnly(e.target.checked)}
                className="accent-brand-burgundy"
              />
              Broken chains only
            </label>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border-subtle">
            <table className="w-full text-left text-xs">
              <thead className="bg-bg-elevated text-[11px] text-text-secondary">
                <tr>
                  <th className="px-3.5 py-2.5">Backup &amp; Resource</th>
                  <th className="px-3.5 py-2.5">Type &amp; Chain</th>
                  <th className="px-3.5 py-2.5">Storage &amp; 3-2-1</th>
                  <th className="px-3.5 py-2.5">Job &amp; Integrity</th>
                  <th className="px-3.5 py-2.5">Restoration Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {data.items.map((b) => {
                  const isOpen = expandedUid === b.backup_uid;
                  return (
                    <tr
                      key={b.backup_uid}
                      onClick={() => setExpandedUid(isOpen ? null : b.backup_uid)}
                      className="cursor-pointer hover:bg-bg-elevated/60 transition-colors"
                    >
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          <ProviderIcon provider={b.provider} />
                          <div>
                            <p className="font-mono font-semibold text-brand-burgundy">
                              {b.backup_uid}
                            </p>
                            <p className="text-[11px] text-text-secondary">
                              {b.resource_name} ({b.resource_uid})
                            </p>
                          </div>
                        </div>
                        {isOpen && (
                          <div className="mt-2 rounded-lg border border-border-subtle bg-bg-primary p-2.5 text-[11px] space-y-1">
                            <p className="flex items-center gap-1.5 font-mono">
                              <Link2 className="h-3 w-3 text-brand-purple" />
                              Chain Lineage ({b.chain_depth}): {b.chain_lineage.join(" → ")}
                            </p>
                            <p>
                              <strong>Retention:</strong> {b.retention_days}d ·{" "}
                              <strong>Size:</strong> {b.size_gb} GB ·{" "}
                              <strong>Est. Restore:</strong> {b.estimated_restore_minutes}m ·{" "}
                              <strong>Encrypted:</strong> {b.encrypted ? "Yes" : "No"}
                            </p>
                            {b.chain_break_reason && (
                              <p className="text-[#9F1D35] font-medium">
                                Chain Break: {b.chain_break_reason}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Badge variant={b.immutable ? "secondary" : "blush"} className="capitalize">
                          {b.backup_type}
                        </Badge>
                        <p className="mt-1 font-mono text-[10.5px] text-text-muted">
                          {b.frequency} · depth {b.chain_depth}
                        </p>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <p className="font-mono text-[11px] text-text-primary">{b.storage_location}</p>
                        <p className="text-[10.5px] text-text-muted">
                          {b.copy_count} copies · {b.is_offsite ? "Off-site" : "Local"} · {b.storage_media_type.replace(/_/g, " ")}
                        </p>
                      </td>
                      <td className="px-3.5 py-2.5 space-y-1">
                        <div>
                          <Badge variant={b.job_status === "succeeded" ? "secure" : "critical"} className="capitalize">
                            {b.job_status}
                          </Badge>
                        </div>
                        <p className="font-mono text-[10.5px] text-text-muted">
                          Integrity: {b.integrity_status}
                        </p>
                      </td>
                      <td className="px-3.5 py-2.5">
                        {b.verified_restorable ? (
                          <Badge variant="secure">
                            <CheckCircle2 className="h-3 w-3" />
                            Verified Restorable
                          </Badge>
                        ) : !b.chain_valid ? (
                          <Badge variant="critical">
                            <XCircle className="h-3 w-3" />
                            Chain Broken
                          </Badge>
                        ) : (
                          <Badge variant="medium">
                            <AlertTriangle className="h-3 w-3" />
                            {b.restoration_test_status.replace(/_/g, " ")}
                          </Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
