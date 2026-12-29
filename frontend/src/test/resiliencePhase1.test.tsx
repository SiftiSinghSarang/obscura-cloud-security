import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider } from "@/context/AppContext";
import { BackupManagementPage } from "@/pages/BackupManagementPage";
import { RecoveryPlanningPage } from "@/pages/RecoveryPlanningPage";
import { ResilienceOverviewPage } from "@/pages/ResilienceOverviewPage";
import { ResiliencePhase2PreviewPage } from "@/pages/ResiliencePhase2PreviewPage";
import { ResourceManagementPage } from "@/pages/ResourceManagementPage";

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

function installResilienceFetchMock() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input.toString();
    const ok = (payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });

    if (url.includes("/auth/me")) {
      return ok({
        username: "demo-viewer",
        full_name: "Demo Visitor",
        email: "viewer@obscura.local",
        role: "viewer",
        is_demo_readonly: true,
      });
    }
    if (url.includes("/scenarios")) {
      return ok([
        {
          id: 1,
          slug: "enterprise",
          name: "Enterprise Multi-Cloud Environment",
          description: "Synthetic enterprise",
          seed: 42,
          target_resource_count: 540,
          is_active: true,
          is_seeded: true,
        },
      ]);
    }
    if (url.includes("/resilience/overview")) {
      return ok({
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        scenario_seed: 42,
        readiness: {
          score: 72.4,
          tier: "Developing",
          projected_score_after_improvements: 84.2,
          confidence_level: "Moderate",
          factors: [
            { key: "backup_coverage", label: "Backup Coverage", raw_score: 82, weight: 0.2, weighted_contribution: 16.4 },
            { key: "rto_compliance", label: "RTO Compliance", raw_score: 71.4, weight: 0.2, weighted_contribution: 14.28 },
            { key: "rpo_compliance", label: "RPO Compliance", raw_score: 71.4, weight: 0.2, weighted_contribution: 14.28 },
            { key: "redundancy", label: "Infrastructure Redundancy", raw_score: 64, weight: 0.15, weighted_contribution: 9.6 },
            { key: "restoration_testing", label: "Restoration Testing", raw_score: 58, weight: 0.15, weighted_contribution: 8.7 },
            { key: "dependency_resilience", label: "Dependency Resilience", raw_score: 91.4, weight: 0.1, weighted_contribution: 9.14 },
          ],
          missing_evidence: ["1 business service lacks verified RTO/RPO drill evidence."],
          confidence_limitations: ["All telemetry is synthetic."],
          why_this_score: "Experimental score is 72.4/100 driven by strong dependency resilience.",
          recommended_improvements: [
            { factor: "Restoration Testing", current_pct: 58, target_pct: 83, projected_score_gain: 3.75, action: "Schedule sandbox restoration tests." },
          ],
          formula: "Resilience = 0.20*Backup + ...",
          experimental_disclaimer: "Custom experimental OBSCURA resilience readiness model.",
        },
        kpis: {
          resilience_score: 72.4,
          measured_availability_pct: 99.842,
          backup_coverage_pct: 82.0,
          recovery_readiness_pct: 66.9,
          redundancy_coverage_pct: 64.0,
          single_points_of_failure: 19,
          rto_compliance_pct: 71.4,
          rpo_compliance_pct: 71.4,
          failed_backup_jobs: 8,
          critical_resources_without_recovery_plan: 4,
          backup_success_rate_pct: 92.5,
          verified_restorable_jobs: 42,
        },
        availability_trend: [{ date: "Dec 28", availability_pct: 99.84, outage_count: 1, downtime_minutes: 14 }],
        backup_health: { succeeded: 112, failed: 8, broken_chains: 5, verified_restorable: 42, untested_succeeded: 70, success_rate_pct: 92.5 },
        redundancy_distribution: [{ model: "multi_zone", label: "Multi Zone", count: 160 }],
        recovery_readiness_heatmap: [{ provider: "AWS", criticality: "critical", resource_count: 30, readiness_pct: 78.2, spof_count: 2 }],
        provider_comparison: [{ provider: "aws", label: "Amazon Web Services", resource_count: 180, availability_pct: 99.85, redundancy_pct: 65, backup_success_pct: 93, spof_count: 6 }],
        outage_timeline: [
          {
            event_uid: "OUT-ENT-001",
            occurred_at: "2026-12-20T10:00:00Z",
            provider: "aws",
            region: "ca-central-1",
            service_name: "Payment Processing",
            cause_category: "zone_failure",
            duration_minutes: 12.5,
            recovered_via_failover: true,
            availability_impact_pct: 0.009,
            summary: "Simulated zone failure affecting Payment Processing.",
          },
        ],
        sla_reference_table: [
          { availability_pct: 99, nines_label: "99%", annual_downtime_hours: 87.66, annual_downtime_minutes: 5259.6, annual_downtime_seconds: 315576, monthly_downtime_minutes: 438.3, daily_downtime_seconds: 864, human_readable_annual: "87h 40m / yr" },
          { availability_pct: 99.999, nines_label: "99.999%", annual_downtime_hours: 0.0877, annual_downtime_minutes: 5.26, annual_downtime_seconds: 315.6, monthly_downtime_minutes: 0.44, daily_downtime_seconds: 0.86, human_readable_annual: "5m 16s / yr" },
        ],
        simulated_disclaimer: "All cloud resilience figures are synthetic.",
      });
    }
    if (url.includes("/resilience/availability-calculator")) {
      return ok({
        topology: "parallel",
        component_availabilities_pct: [99.9, 99.9],
        shared_failure_beta: 0.05,
        ideal_independent: { availability_pct: 99.9999, nines_label: "99.9999%", annual_downtime_hours: 0.0088, annual_downtime_minutes: 0.53, annual_downtime_seconds: 31.6, monthly_downtime_minutes: 0.04, daily_downtime_seconds: 0.09, human_readable_annual: "31.6s / yr" },
        with_shared_failure_domain: { availability_pct: 99.9949, nines_label: "99.9949%", annual_downtime_hours: 0.446, annual_downtime_minutes: 26.8, annual_downtime_seconds: 1609, monthly_downtime_minutes: 2.23, daily_downtime_seconds: 4.4, human_readable_annual: "26m 49s / yr" },
        formula: "A_shared_domain = ...",
        assumptions: ["Shared failure domain beta=0.05"],
        standard_sla_table: [],
      });
    }
    if (url.includes("/resilience/resources/simulate")) {
      return ok({
        action: "add_redundancy",
        target_resource_uid: null,
        affected_resources_count: 19,
        sample_affected_uids: ["aws-db-001"],
        current: { avg_cpu_pct: 48, avg_memory_pct: 52, avg_storage_pct: 61, total_monthly_cost_usd: 124000, underutilized_count: 52, spof_count: 19, avg_availability_pct: 99.84, resilience_score: 72.4 },
        projected: { avg_cpu_pct: 48, avg_memory_pct: 52, avg_storage_pct: 61, total_monthly_cost_usd: 131500, underutilized_count: 52, spof_count: 0, avg_availability_pct: 99.94, resilience_score: 78.6 },
        deltas: { monthly_cost_usd: 7500, avg_cpu_pct: 0, avg_storage_pct: 0, spof_count: -19, underutilized_count: 0, resilience_score: 6.2 },
        reversible_notice: "Non-mutating in-memory simulation; baseline synthetic dataset remains unchanged.",
      });
    }
    if (url.includes("/resilience/resources")) {
      return ok({
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        summary: {
          total_resources: 540,
          active_resources: 460,
          idle_or_underutilized: 52,
          single_points_of_failure: 19,
          avg_cpu_pct: 48.2,
          avg_memory_pct: 52.4,
          avg_storage_pct: 61.0,
          avg_network_pct: 35.1,
          total_allocated_units: 62000,
          total_consumed_units: 31400,
          capacity_utilization_pct: 50.6,
          avg_availability_pct: 99.842,
          total_monthly_cost_usd: 124000,
          potential_idle_savings_usd: 9420,
          resilience_score: 72.4,
        },
        charts: {
          utilization_trends: [{ period: "W-1", cpu_pct: 48, memory_pct: 52, storage_pct: 61, network_pct: 35 }],
          by_provider: [{ provider: "AWS", label: "Amazon Web Services", count: 180, monthly_cost_usd: 45000, allocated_units: 22000, consumed_units: 11200, underutilized_count: 18 }],
          by_criticality: [{ criticality: "Critical", count: 95, monthly_cost_usd: 48000, allocated_units: 20000, consumed_units: 12000 }],
          by_department: [{ department: "Payments", count: 80, monthly_cost_usd: 36000, underutilized_count: 6, avg_cpu_pct: 58 }],
        },
        departments: ["Payments", "Platform Engineering"],
        total_filtered: 1,
        items: [
          {
            id: 1,
            resource_id: 1,
            resource_uid: "aws-db-001",
            name: "payments-ledger-db",
            provider: "aws",
            resource_type: "managed_database",
            region: "ca-central-1",
            environment: "prod",
            owner: "Payments SRE",
            business_criticality: "critical",
            data_sensitivity: "restricted",
            backup_enabled: true,
            lifecycle_state: "active",
            provisioning_status: "healthy",
            department: "Payments",
            tier_size: "xlarge",
            cpu_utilization_pct: 74,
            memory_utilization_pct: 79,
            storage_utilization_pct: 68,
            network_utilization_pct: 44,
            allocated_capacity_units: 500,
            consumed_capacity_units: 382,
            storage_capacity_gb: 5000,
            storage_used_gb: 3400,
            is_underutilized: false,
            monthly_cost_usd: 1580,
            availability_model: "single_instance",
            primary_zone: "ca-central-1-a",
            secondary_zone: null,
            replica_count: 1,
            load_balanced: false,
            multi_zone: false,
            multi_region: false,
            measured_availability_pct: 99.21,
            is_single_point_of_failure: true,
            spof_reason: "Critical managed database runs as single instance.",
            backup_location: "aws-offsite-ca-west-1-vault",
            dependency_count: 5,
          },
        ],
      });
    }
    if (url.includes("/resilience/backups/simulate")) {
      return ok({
        action: "recover_failed_backup",
        steps_executed: ["Re-ran 8 failed/corrupted backup(s) and verified restoration."],
        current: { backup_success_rate_pct: 92.5, broken_chains: 5, verified_restorable_jobs: 42, full_321_compliant_pct: 56, restoration_testing_coverage_pct: 58, resilience_score: 72.4 },
        projected: { backup_success_rate_pct: 100.0, broken_chains: 0, verified_restorable_jobs: 50, full_321_compliant_pct: 62, restoration_testing_coverage_pct: 68, resilience_score: 75.1 },
        deltas: { broken_chains: -5, verified_restorable_jobs: 8, full_321_compliant_pct: 6, restoration_testing_coverage_pct: 10, resilience_score: 2.7 },
        reversible_notice: "Non-mutating in-memory backup simulation.",
      });
    }
    if (url.includes("/resilience/backups")) {
      return ok({
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        summary: {
          eligible_resources: 200,
          protected_resources: 164,
          backup_coverage_pct: 82.0,
          total_backup_jobs: 240,
          succeeded_jobs: 222,
          failed_jobs: 18,
          broken_chains: 9,
          backup_success_rate_pct: 92.5,
          verified_restorable_jobs: 84,
          untested_succeeded_jobs: 138,
          unknown_restoration_tests: 95,
          strategy_321: {
            three_copies_pct: 68.0,
            two_media_types_pct: 74.0,
            one_offsite_copy_pct: 64.0,
            full_321_compliant_count: 92,
            full_321_compliant_pct: 56.1,
          },
          separate_controls: {
            immutability_coverage_pct: 48.2,
            restoration_testing_coverage_pct: 58.0,
            distinction_note: "A successful backup job confirms data was copied, NOT that it can be restored within RTO.",
          },
        },
        type_distribution: [{ backup_type: "immutable", label: "Immutable", count: 72 }],
        total_filtered: 1,
        items: [
          {
            id: 1,
            resource_id: 1,
            resource_uid: "aws-db-001",
            resource_name: "payments-ledger-db",
            provider: "aws",
            environment: "prod",
            business_criticality: "critical",
            backup_uid: "BKP-ENT-0001",
            backup_type: "incremental",
            chain_root_uid: "BKP-ENT-0000",
            parent_backup_uid: "BKP-ENT-0000",
            frequency: "hourly",
            last_backup_at: "2026-12-28T11:00:00Z",
            next_scheduled_at: "2026-12-28T12:00:00Z",
            size_gb: 24.5,
            storage_location: "aws-offsite-ca-west-1-vault",
            storage_media_type: "object_storage",
            is_offsite: true,
            copy_count: 3,
            retention_days: 90,
            encrypted: true,
            immutable: false,
            job_status: "succeeded",
            integrity_status: "verified",
            restoration_test_status: "not_tested",
            last_restoration_test_at: null,
            estimated_restore_minutes: 32,
            rpo_gap_minutes: 14,
            chain_valid: true,
            chain_depth: 2,
            chain_lineage: ["BKP-ENT-0000", "BKP-ENT-0001"],
            chain_break_reason: null,
            verified_restorable: false,
          },
        ],
      });
    }
    if (url.includes("/resilience/recovery-plans")) {
      return ok({
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        summary: {
          total_services: 2,
          rto_compliant_count: 1,
          rto_known_count: 1,
          rto_compliance_pct: 50.0,
          rpo_compliant_count: 1,
          rpo_known_count: 1,
          rpo_compliance_pct: 50.0,
          unknown_evidence_services: 1,
          dependency_resilient_pct: 100.0,
          avg_mttr_minutes: 42.5,
          avg_mtbf_hours: 1240.0,
        },
        services: [
          {
            id: 1,
            service_uid: "SVC-PAY-001",
            name: "Payment Processing",
            description: "Real-time authorization ledger.",
            department: "Payments",
            business_criticality: "critical",
            recovery_priority: 1,
            target_rto_minutes: 15,
            target_rpo_minutes: 5,
            mtpd_minutes: 60,
            simulated_recovery_minutes: 12,
            simulated_data_loss_minutes: 4,
            mttr_minutes: 25,
            mtbf_hours: 1400,
            latest_recoverable_backup_uid: "BKP-ENT-0001",
            linked_resource_uids_json: ["aws-db-001"],
            dependency_service_uids_json: [],
            rto_status: "compliant",
            rpo_status: "compliant",
            overall_status: "compliant",
            mtpd_consistent: true,
            rto_gap_minutes: 0,
            rpo_gap_minutes: 0,
            steady_state_availability_pct: 99.97,
            dependency_issues: [],
            recommendations: ["Maintain quarterly restoration testing."],
          },
          {
            id: 2,
            service_uid: "SVC-COM-007",
            name: "Internal Communication",
            description: "Corporate chat & incident relay.",
            department: "Corporate IT",
            business_criticality: "medium",
            recovery_priority: 7,
            target_rto_minutes: 240,
            target_rpo_minutes: 120,
            mtpd_minutes: 1440,
            simulated_recovery_minutes: null,
            simulated_data_loss_minutes: null,
            mttr_minutes: 60,
            mtbf_hours: 1080,
            latest_recoverable_backup_uid: null,
            linked_resource_uids_json: [],
            dependency_service_uids_json: [],
            rto_status: "unknown",
            rpo_status: "unknown",
            overall_status: "unknown",
            mtpd_consistent: true,
            rto_gap_minutes: null,
            rpo_gap_minutes: null,
            steady_state_availability_pct: 99.91,
            dependency_issues: [],
            recommendations: ["Execute a verified restoration drill to replace Unknown evidence."],
          },
        ],
        ha_models: [
          { model: "active_active", label: "Active Active", count: 90, avg_availability_pct: 99.994, spof_count: 0, is_redundant: true },
        ],
        sla_reference_table: [],
        resilience_score: 72.4,
      });
    }
    return ok({});
  });
}

describe("OBSCURA v2.0 Phase 1 — Cloud Resilience & Recovery UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    installResilienceFetchMock();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders ResilienceOverviewPage with Why This Score modal and SLA benchmarks", async () => {
    const user = userEvent.setup();
    render(wrap(<ResilienceOverviewPage />));

    await waitFor(() => {
      expect(screen.getByText(/Enterprise Multi-Cloud Environment Resilience Posture/i)).toBeInTheDocument();
    });
    expect(screen.getByText("99.999%")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Why this score/i }));
    await waitFor(() => {
      expect(screen.getByText(/Why This Experimental Resilience Score/i)).toBeInTheDocument();
    });
  });

  it("renders ResourceManagementPage and runs an isolated scaling/redundancy simulation", async () => {
    const user = userEvent.setup();
    render(wrap(<ResourceManagementPage />));

    await waitFor(() => {
      expect(screen.getByText("payments-ledger-db")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Run Isolated Simulation/i }));
    await waitFor(() => {
      expect(screen.getByText(/Projected Impact across 19 synthetic resource/i)).toBeInTheDocument();
    });
  });

  it("renders BackupManagementPage with 3-2-1 strategy, distinction banner, and simulation", async () => {
    const user = userEvent.setup();
    render(wrap(<BackupManagementPage />));

    await waitFor(() => {
      expect(screen.getByText(/Backup Success ≠ Verified Restoration/i)).toBeInTheDocument();
      expect(screen.getByText("BKP-ENT-0001")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Simulate Backup Operation/i }));
    await waitFor(() => {
      expect(screen.getByText(/100% Complete/i)).toBeInTheDocument();
    });
  });

  it("renders RecoveryPlanningPage with Unknown evidence badge and RTO <= MTPD validation", async () => {
    const user = userEvent.setup();
    render(wrap(<RecoveryPlanningPage />));

    await waitFor(() => {
      expect(screen.getByText("Payment Processing")).toBeInTheDocument();
      expect(screen.getByText("Internal Communication")).toBeInTheDocument();
    });

    const editBtns = screen.getAllByRole("button", { name: /Edit/i });
    await user.click(editBtns[0]);
    await waitFor(() => {
      expect(screen.getByText(/Configure Recovery Targets — Payment Processing/i)).toBeInTheDocument();
    });

    // Attempt RTO > MTPD and confirm client-side guard disables submit
    const rtoInput = screen.getByLabelText(/Target RTO/i);
    await user.clear(rtoInput);
    await user.type(rtoInput, "500");
    expect(screen.getByText(/Invalid configuration: Target RTO/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Apply Targets/i })).toBeDisabled();
  });

  it("renders Phase 2 preview roadmap page cleanly", () => {
    render(wrap(<ResiliencePhase2PreviewPage module="dr-simulator" />));
    expect(screen.getByText("Disaster Recovery Simulator")).toBeInTheDocument();
    expect(screen.getByText(/v2.0 Phase 2 Roadmap/i)).toBeInTheDocument();
  });
});
