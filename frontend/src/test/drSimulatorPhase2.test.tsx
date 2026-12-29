import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider } from "@/context/AppContext";
import { DisasterRecoverySimulatorPage } from "@/pages/DisasterRecoverySimulatorPage";

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AppProvider>{ui}</AppProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function makeMockStage(stepIndex: number, title: string, elapsed: number, primaryState: string) {
  return {
    step_index: stepIndex,
    phase_key: `phase_${stepIndex}`,
    title,
    phase_tag: stepIndex < 4 ? "Failover" : "Failback",
    elapsed_minutes: elapsed,
    step_duration_minutes: stepIndex === 0 ? 0 : 8,
    summary: `Stage ${stepIndex + 1}: ${title}`,
    nodes: [
      { id: "load_balancer", label: "Global Load Balancer", subtitle: "Traffic", metric_summary: "120 LB", zone_group: "edge", state: "healthy" },
      { id: "primary_az", label: "Primary Availability Zone", subtitle: "AZ-a", metric_summary: "540 assets", zone_group: "primary", state: primaryState },
      { id: "primary_server", label: "Primary Servers", subtitle: "Compute", metric_summary: "80 compute", zone_group: "primary", state: primaryState },
      { id: "primary_db", label: "Primary Databases", subtitle: "DB", metric_summary: "45 DBs", zone_group: "primary", state: primaryState },
      { id: "primary_storage", label: "Primary Storage", subtitle: "Storage", metric_summary: "60 buckets", zone_group: "primary", state: primaryState },
      { id: "backup_vault", label: "Backup Storage Vault", subtitle: "Vault", metric_summary: "42 verified", zone_group: "backup", state: "healthy" },
      { id: "secondary_az", label: "Secondary Servers (AZ-b)", subtitle: "Standby", metric_summary: "160 replicas", zone_group: "dr", state: "recovering" },
      { id: "dr_database", label: "DR Recovery Database", subtitle: "DR DB", metric_summary: "52% immutable", zone_group: "dr", state: "recovering" },
      { id: "dr_site", label: "Disaster Recovery Site", subtitle: "DR Region", metric_summary: "DR target", zone_group: "dr", state: "restored" },
    ],
    edges: [
      { id: "e-lb-primary", source: "load_balancer", target: "primary_server", label: "Primary Traffic", status: "failed", animated: false },
      { id: "e-lb-secondary", source: "load_balancer", target: "secondary_az", label: "Failover Traffic Redirect", status: "redirected", animated: true },
    ],
  };
}

function installDrFetchMock() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input.toString();
    const ok = (payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });

    if (url.includes("/auth/me")) {
      return ok({ username: "demo-viewer", full_name: "Demo", email: "viewer@obscura.local", role: "viewer", is_demo_readonly: true });
    }
    if (url.includes("/scenarios")) {
      return ok([{ id: 1, slug: "enterprise", name: "Enterprise Multi-Cloud Environment", description: "Synthetic", seed: 42, target_resource_count: 540, is_active: true, is_seeded: true }]);
    }
    if (url.includes("/resilience/dr/catalog")) {
      return ok({
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        disasters: [
          { id: "cloud_region_outage", name: "Cloud Region Outage", category: "Regional", severity: "critical", blast_radius: "Region", description: "Simulated regional outage", downtime_cost_per_min_usd: 1450, requires_immutable_backups: false },
          { id: "ransomware_disruption", name: "Simulated Ransomware-Related Service Disruption", category: "Cyber-Resilience", severity: "critical", blast_radius: "Primary", description: "Defensive simulation", downtime_cost_per_min_usd: 1750, requires_immutable_backups: true },
        ],
        strategies: [
          { id: "warm_standby", name: "Warm Standby", short_label: "Warm Standby", tier: "Scaled-Down Live", base_rpo_min: 10, infra_cost_multiplier: 0.52, assumptions: ["Scaled-down secondary runs continuously."] },
          { id: "active_active", name: "Active-Active Redundancy", short_label: "Active-Active", tier: "Multi-Site Live", base_rpo_min: 0.5, infra_cost_multiplier: 1.12, assumptions: ["Dual live regions."] },
        ],
        exercises: [
          { id: "tabletop", name: "Tabletop Exercise", disruption_level: "Zero", recommended_cadence: "Quarterly", duration_minutes: 60, description: "Discussion walkthrough.", objectives: ["Verify roles."] },
          { id: "parallel", name: "Parallel Testing", disruption_level: "Virtual Sandbox", recommended_cadence: "Semi-Annual", duration_minutes: 150, description: "Isolated standby test.", objectives: ["Test restores."] },
        ],
        baseline_context: {
          total_resources: 540,
          single_points_of_failure: 22,
          monthly_fleet_cost_usd: 140000,
          backup_coverage_pct: 82,
          broken_backup_chains: 4,
          immutability_coverage_pct: 52,
          restoration_testing_coverage_pct: 58,
          total_services: 7,
          unknown_evidence_services: 1,
        },
        virtual_disclaimer: "100% virtual simulation — no live services interrupted.",
      });
    }
    if (url.includes("/resilience/dr/simulate")) {
      return ok({
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        disaster: { id: "cloud_region_outage", name: "Cloud Region Outage", category: "Regional", severity: "critical", blast_radius: "Region", description: "Simulated regional outage", downtime_cost_per_min_usd: 1450, requires_immutable_backups: false },
        strategy: { id: "warm_standby", name: "Warm Standby", short_label: "Warm Standby", tier: "Scaled-Down Live", base_rpo_min: 10, infra_cost_multiplier: 0.52, assumptions: ["Scaled-down secondary runs continuously."] },
        failover_mode: "automatic",
        metrics: {
          simulated_recovery_minutes: 42.5,
          full_failback_minutes: 76.0,
          estimated_data_loss_minutes: 14.2,
          estimated_downtime_cost_usd: 61625,
          monthly_dr_infrastructure_cost_usd: 72800,
          services_restored_pct: 96.8,
          rto_compliance_pct: 71.4,
          rpo_compliance_pct: 71.4,
          remaining_operational_risk: 28.4,
          backup_chain_penalty_minutes: 2.1,
          immutability_penalty_minutes: 0.0,
        },
        service_outcomes: [
          { service_uid: "SVC-PAY-001", name: "Payment Processing", business_criticality: "critical", recovery_priority: 1, target_rto_minutes: 15, simulated_rto_minutes: 36.1, rto_compliant: false, target_rpo_minutes: 5, simulated_rpo_minutes: 12.8, rpo_compliant: false, mtpd_minutes: 60, exceeds_mtpd: false },
        ],
        timeline: [
          makeMockStage(0, "Disaster Occurrence", 0, "offline"),
          makeMockStage(1, "Incident Detection", 3.5, "offline"),
          makeMockStage(2, "Secondary Resource Activation", 15.0, "offline"),
          makeMockStage(3, "Traffic Redirection & Failover Completion", 26.0, "offline"),
          makeMockStage(4, "Data Sync & Service Restoration", 42.5, "recovering"),
          makeMockStage(5, "Data Integrity Verification", 51.0, "recovering"),
          makeMockStage(6, "Primary Restoration & Controlled Failback", 76.0, "restored"),
        ],
        assumptions: ["Scaled-down secondary runs continuously."],
        reversible_notice: "100% virtual simulation.",
      });
    }
    if (url.includes("/resilience/dr/compare")) {
      return ok({
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        disaster: { id: "cloud_region_outage", name: "Cloud Region Outage", category: "Regional", severity: "critical", blast_radius: "Region", description: "Simulated regional outage", downtime_cost_per_min_usd: 1450, requires_immutable_backups: false },
        failover_mode: "automatic",
        comparisons: [
          { strategy_id: "backup_and_restore", strategy_name: "Backup & Restore", short_label: "Backup & Restore", tier: "Cold", recovery_duration_minutes: 220, full_failback_minutes: 300, estimated_data_loss_minutes: 150, estimated_downtime_cost_usd: 319000, monthly_infrastructure_cost_usd: 19600, total_first_incident_cost_usd: 338600, services_restored_pct: 86, rto_compliance_pct: 28.6, rpo_compliance_pct: 14.3, remaining_operational_risk: 72.1 },
          { strategy_id: "warm_standby", strategy_name: "Warm Standby", short_label: "Warm Standby", tier: "Scaled-Down Live", recovery_duration_minutes: 42.5, full_failback_minutes: 76, estimated_data_loss_minutes: 14.2, estimated_downtime_cost_usd: 61625, monthly_infrastructure_cost_usd: 72800, total_first_incident_cost_usd: 134425, services_restored_pct: 96.8, rto_compliance_pct: 71.4, rpo_compliance_pct: 71.4, remaining_operational_risk: 28.4 },
        ],
        recommendations: [
          { angle: "Lowest Recovery Time & Data Loss", strategy: "Warm Standby", rationale: "Fastest recovery in mock comparison." },
        ],
        virtual_disclaimer: "100% virtual simulation.",
      });
    }
    if (url.includes("/resilience/dr/exercise")) {
      return ok({
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        exercise: { id: "tabletop", name: "Tabletop Exercise", disruption_level: "Zero", recommended_cadence: "Quarterly", duration_minutes: 60, description: "Discussion walkthrough.", objectives: ["Verify roles."] },
        disaster: { id: "cloud_region_outage", name: "Cloud Region Outage", category: "Regional", severity: "critical", blast_radius: "Region", description: "Simulated regional outage", downtime_cost_per_min_usd: 1450, requires_immutable_backups: false },
        strategy: { id: "warm_standby", name: "Warm Standby", short_label: "Warm Standby", tier: "Scaled-Down Live", base_rpo_min: 10, infra_cost_multiplier: 0.52, assumptions: [] },
        readiness_score: 68.0,
        outcome_label: "Passed with Remediation Items",
        checkpoints: [
          { id: "cp-evidence", title: "Service Recovery Evidence", status: "warning", finding: "1 service marked Unknown.", action: "Run sandbox drill." },
        ],
        simulated_metrics: { simulated_recovery_minutes: 42.5, full_failback_minutes: 76, estimated_data_loss_minutes: 14.2, estimated_downtime_cost_usd: 61625, monthly_dr_infrastructure_cost_usd: 72800, services_restored_pct: 96.8, rto_compliance_pct: 71.4, rpo_compliance_pct: 71.4, remaining_operational_risk: 28.4, backup_chain_penalty_minutes: 2.1, immutability_penalty_minutes: 0 },
        virtual_safety_notice: "100% Virtual Exercise — zero disruption.",
      });
    }
    return ok({});
  });
}

describe("OBSCURA v2.0 Phase 2 — Disaster Recovery Simulator UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    installDrFetchMock();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders animated DR topology, steps through failover/failback stages, compares strategies, and runs virtual exercises", async () => {
    const user = userEvent.setup();
    render(wrap(<DisasterRecoverySimulatorPage />));

    await waitFor(() => {
      expect(screen.getByText(/Interactive Failover & Failback Topology/i)).toBeInTheDocument();
      expect(screen.getByText("Payment Processing")).toBeInTheDocument();
    });

    // Step through timeline using Next Stage button
    await user.click(screen.getByRole("button", { name: /Next Stage/i }));
    expect(screen.getByText(/Step 2 of 7/i)).toBeInTheDocument();

    // Jump straight to final Controlled Failback stage
    await user.click(screen.getByRole("button", { name: /Primary Restoration & Controlled Failback/i }));
    expect(screen.getByText(/Step 7 of 7/i)).toBeInTheDocument();

    // Switch to Strategy Comparison tab
    await user.click(screen.getByRole("button", { name: /Strategy Comparison/i }));
    await waitFor(() => {
      expect(screen.getByText(/Recovery Strategy Comparison Matrix/i)).toBeInTheDocument();
      expect(screen.getByText("Backup & Restore")).toBeInTheDocument();
    });

    // Switch to Virtual DR Exercises tab and run Tabletop Exercise
    await user.click(screen.getByRole("button", { name: /Virtual DR Exercises/i }));
    await user.click(screen.getByRole("button", { name: /Run Virtual Tabletop Exercise/i }));
    await waitFor(() => {
      expect(screen.getByText(/Tabletop Exercise Debrief/i)).toBeInTheDocument();
      expect(screen.getByText(/68\/100/i)).toBeInTheDocument();
    });
  });
});
