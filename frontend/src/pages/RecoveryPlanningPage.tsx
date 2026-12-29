import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  GitBranch,
  HelpCircle,
  Layers,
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
  Modal,
  Skeleton,
} from "@/components/ui/primitives";
import { useApp } from "@/context/AppContext";
import { api, type BusinessServiceRecoveryItem } from "@/lib/api";

function statusBadge(status: "compliant" | "non_compliant" | "unknown") {
  if (status === "compliant") {
    return (
      <Badge variant="secure">
        <CheckCircle2 className="h-3 w-3" />
        Compliant
      </Badge>
    );
  }
  if (status === "unknown") {
    return (
      <Badge variant="medium">
        <HelpCircle className="h-3 w-3" />
        Unknown
      </Badge>
    );
  }
  return (
    <Badge variant="critical">
      <XCircle className="h-3 w-3" />
      Gap
    </Badge>
  );
}

export function RecoveryPlanningPage() {
  const { selectedScenarioSlug } = useApp();
  const queryClient = useQueryClient();

  const [editing, setEditing] = useState<BusinessServiceRecoveryItem | null>(null);
  const [targetRto, setTargetRto] = useState(30);
  const [targetRpo, setTargetRpo] = useState(15);
  const [mtpd, setMtpd] = useState(120);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const plansQuery = useQuery({
    queryKey: ["resilience-recovery", selectedScenarioSlug],
    queryFn: () => api.resilienceRecoveryPlans(selectedScenarioSlug),
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editing) throw new Error("No service selected.");
      return api.updateRecoveryPlan(editing.service_uid, {
        scenario: selectedScenarioSlug,
        target_rto_minutes: targetRto,
        target_rpo_minutes: targetRpo,
        mtpd_minutes: mtpd,
      });
    },
    onSuccess: async (res) => {
      setFormError(null);
      setEditing(null);
      setSaveBanner(
        res.simulated_only
          ? `Validated & recomputed ${res.service.name} in read-only demo mode (RTO=${res.service.target_rto_minutes}m, RPO=${res.service.target_rpo_minutes}m, MTPD=${res.service.mtpd_minutes}m).`
          : `Saved recovery objectives for ${res.service.name} and updated resilience score to ${res.resilience_score}/100.`,
      );
      await queryClient.invalidateQueries({ queryKey: ["resilience-recovery"] });
      await queryClient.invalidateQueries({ queryKey: ["resilience-overview"] });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : "Failed to update recovery targets.");
    },
  });

  if (plansQuery.isLoading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (plansQuery.isError || !plansQuery.data) {
    return (
      <ErrorAlert
        message={plansQuery.error instanceof Error ? plansQuery.error.message : "Failed to load recovery planning data."}
        onRetry={() => void plansQuery.refetch()}
      />
    );
  }

  const data = plansQuery.data;
  const s = data.summary;

  const openEditor = (svc: BusinessServiceRecoveryItem) => {
    setEditing(svc);
    setTargetRto(svc.target_rto_minutes);
    setTargetRpo(svc.target_rpo_minutes);
    setMtpd(svc.mtpd_minutes);
    setFormError(null);
  };

  return (
    <div className="space-y-6">
      {saveBanner && (
        <div className="rounded-xl border border-[#BEDEC9] bg-[#E8F3EC] px-4 py-3 text-xs font-medium text-[#216944]">
          {saveBanner}
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-5">
        <Card className="p-4">
          <p className="text-[11px] font-medium text-text-secondary">
            RTO Compliance <TermTooltip term="RTO" />
          </p>
          <p className="mt-1 font-serif text-2xl font-semibold text-brand-burgundy">
            {s.rto_compliance_pct}%
          </p>
          <p className="text-[11px] text-text-muted">
            {s.rto_compliant_count} / {s.total_services} services
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-text-secondary">
            RPO Compliance <TermTooltip term="RPO" />
          </p>
          <p className="mt-1 font-serif text-2xl font-semibold text-brand-burgundy">
            {s.rpo_compliance_pct}%
          </p>
          <p className="text-[11px] text-text-muted">
            {s.rpo_compliant_count} / {s.total_services} services
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-text-secondary">
            Unknown Evidence
          </p>
          <p className="mt-1 font-serif text-2xl font-semibold text-[#8B5E0B]">
            {s.unknown_evidence_services}
          </p>
          <p className="text-[11px] text-text-muted">Missing drill telemetry</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-text-secondary">
            Avg MTTR <TermTooltip term="MTTR" />
          </p>
          <p className="mt-1 font-serif text-2xl font-semibold text-text-primary">
            {s.avg_mttr_minutes}m
          </p>
          <p className="text-[11px] text-text-muted">Mean time to restore</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-text-secondary">
            Avg MTBF <TermTooltip term="MTBF" />
          </p>
          <p className="mt-1 font-serif text-2xl font-semibold text-text-primary">
            {s.avg_mtbf_hours}h
          </p>
          <p className="text-[11px] text-text-muted">Mean time between failures</p>
        </Card>
      </div>

      {/* Business Service Recovery Matrix */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-brand-burgundy" />
              Business Service Recovery Objectives (RTO, RPO &amp; MTPD)
              <TermTooltip term="MTPD" />
            </CardTitle>
            <CardDescription>
              Configure targets for 7 fictional business services. RTO compliance requires Simulated Recovery ≤ Target RTO; RTO must never exceed MTPD. Missing recovery evidence is explicitly flagged as Unknown.
            </CardDescription>
          </div>
          <Badge variant="accent">Dependency Resilience: {s.dependency_resilient_pct}%</Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-border-subtle">
            <table className="w-full text-left text-xs">
              <thead className="bg-bg-elevated text-[11px] text-text-secondary">
                <tr>
                  <th className="px-3.5 py-2.5">Priority &amp; Service</th>
                  <th className="px-3.5 py-2.5">Target RTO / Sim</th>
                  <th className="px-3.5 py-2.5">Target RPO / Sim</th>
                  <th className="px-3.5 py-2.5">MTPD / MTTR / MTBF</th>
                  <th className="px-3.5 py-2.5">Dependencies &amp; Backup</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Configure</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {data.services.map((svc) => (
                  <tr key={svc.service_uid} className="hover:bg-bg-elevated/50 align-top">
                    <td className="px-3.5 py-3">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-plum font-mono text-[10px] font-bold text-white">
                          P{svc.recovery_priority}
                        </span>
                        <div>
                          <p className="font-semibold text-text-primary">{svc.name}</p>
                          <p className="font-mono text-[10px] text-text-muted">
                            {svc.service_uid} · {svc.department} · {svc.business_criticality}
                          </p>
                        </div>
                      </div>
                      <p className="mt-1 text-[11px] text-text-secondary">{svc.description}</p>
                    </td>
                    <td className="px-3.5 py-3 font-mono">
                      <p>Target: {svc.target_rto_minutes}m</p>
                      <p className="text-[11px] text-text-secondary">
                        Sim:{" "}
                        {svc.simulated_recovery_minutes !== null
                          ? `${svc.simulated_recovery_minutes}m`
                          : "Unknown"}
                      </p>
                      <div className="mt-1">{statusBadge(svc.rto_status)}</div>
                    </td>
                    <td className="px-3.5 py-3 font-mono">
                      <p>Target: {svc.target_rpo_minutes}m</p>
                      <p className="text-[11px] text-text-secondary">
                        Sim:{" "}
                        {svc.simulated_data_loss_minutes !== null
                          ? `${svc.simulated_data_loss_minutes}m`
                          : "Unknown"}
                      </p>
                      <div className="mt-1">{statusBadge(svc.rpo_status)}</div>
                    </td>
                    <td className="px-3.5 py-3 font-mono text-[11px] space-y-0.5">
                      <p>MTPD: {svc.mtpd_minutes}m</p>
                      <p>MTTR: {svc.mttr_minutes}m</p>
                      <p>MTBF: {svc.mtbf_hours}h</p>
                      <p className="text-brand-burgundy">
                        Steady A: {svc.steady_state_availability_pct}%
                      </p>
                    </td>
                    <td className="px-3.5 py-3 text-[11px]">
                      <p className="font-mono text-text-primary">
                        Backup: {svc.latest_recoverable_backup_uid ?? "None"}
                      </p>
                      <p className="mt-1 flex items-center gap-1 text-text-muted">
                        <GitBranch className="h-3 w-3 shrink-0" />
                        {svc.dependency_service_uids_json.length > 0
                          ? svc.dependency_service_uids_json.join(", ")
                          : "No upstream deps"}
                      </p>
                      {svc.dependency_issues.length > 0 && (
                        <p className="mt-1 text-[#9F1D35] font-medium">
                          {svc.dependency_issues[0]}
                        </p>
                      )}
                    </td>
                    <td className="px-3.5 py-3">
                      {statusBadge(svc.overall_status)}
                      <p className="mt-1.5 text-[10.5px] leading-snug text-text-secondary max-w-[200px]">
                        {svc.recommendations[0]}
                      </p>
                    </td>
                    <td className="px-3.5 py-3 text-right">
                      <Button size="sm" variant="secondary" onClick={() => openEditor(svc)}>
                        <Edit3 className="h-3 w-3" />
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* High Availability & Redundancy Models Overview */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-brand-burgundy" />
              High Availability &amp; Redundancy Architecture Models
            </CardTitle>
            <CardDescription>
              Measured synthetic availability and SPOF exposure across active-active, standby, multi-zone, multi-region, and load-balanced tiers.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.ha_models.map((m) => (
              <div
                key={m.model}
                className="rounded-xl border border-border-subtle bg-bg-primary p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-text-primary">{m.label}</p>
                  <Badge variant={m.is_redundant ? "secure" : "high"}>
                    {m.is_redundant ? "Redundant" : "Standby / Single"}
                  </Badge>
                </div>
                <p className="font-serif text-xl font-bold text-brand-burgundy">
                  {m.avg_availability_pct.toFixed(3)}%
                </p>
                <p className="font-mono text-[11px] text-text-muted">
                  {m.count} resources · {m.spof_count} SPOF(s)
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Edit Service RTO/RPO/MTPD Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Configure Recovery Targets — ${editing.name}` : "Configure Recovery"}
        description="Target RTO must remain less than or equal to Maximum Tolerable Period of Disruption (MTPD)."
      >
        <div className="space-y-4 text-xs">
          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-[#EDBBC4] bg-[#FBE3E6] p-3 text-[#9F1D35]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div>
            <label htmlFor="edit-rto" className="block font-semibold text-text-secondary">
              Target RTO (minutes)
            </label>
            <input
              id="edit-rto"
              type="number"
              min={1}
              value={targetRto}
              onChange={(e) => setTargetRto(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label htmlFor="edit-rpo" className="block font-semibold text-text-secondary">
              Target RPO (minutes)
            </label>
            <input
              id="edit-rpo"
              type="number"
              min={0}
              value={targetRpo}
              onChange={(e) => setTargetRpo(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label htmlFor="edit-mtpd" className="block font-semibold text-text-secondary">
              Maximum Tolerable Period of Disruption — MTPD (minutes)
            </label>
            <input
              id="edit-mtpd"
              type="number"
              min={1}
              value={mtpd}
              onChange={(e) => setMtpd(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 font-mono text-xs"
            />
          </div>
          {targetRto > mtpd && (
            <p className="text-[#9F1D35] font-medium">
              Invalid configuration: Target RTO ({targetRto}m) cannot exceed MTPD ({mtpd}m).
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={targetRto > mtpd || targetRto <= 0 || updateMutation.isPending}
              onClick={() => updateMutation.mutate()}
            >
              Apply Targets
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
