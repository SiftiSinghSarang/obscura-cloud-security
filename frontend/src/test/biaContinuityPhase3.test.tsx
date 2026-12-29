import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider } from "@/context/AppContext";
import { BusinessImpactAnalysisPage } from "@/pages/BusinessImpactAnalysisPage";
import { ExecutiveResiliencePage } from "@/pages/ExecutiveResiliencePage";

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

function installPhase3Mock() {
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
    if (url.includes("/resilience/bia/financial-loss")) {
      return ok({
        currency: "CAD",
        inputs: {},
        results: {
          revenue_loss_cad: 144000,
          gross_productivity_loss_cad: 19584,
          overlap_deduction_cad: 4896,
          productivity_loss_cad: 14688,
          direct_recovery_expenditure_cad: 40000,
          total_business_impact_cad: 198688,
          cost_per_minute_cad: 827.87,
        },
        double_counting_guard: "Deducted CAD $4,896.00 (25% overlap) from gross productivity loss.",
        duration_comparison: [{ duration_label: "4h", hours: 4, revenue_loss_cad: 144000, productivity_loss_cad: 14688, direct_recovery_cad: 40000, total_impact_cad: 198688 }],
        strategy_comparison: [{ strategy_id: "warm_standby", strategy_name: "Warm Standby", recovery_hours: 0.7, total_impact_cad: 70000, monthly_dr_cost_cad: 95000 }],
        disclaimer: "Hypothetical CAD simulation estimate.",
      });
    }
    if (url.includes("/resilience/bia/quantitative-risk")) {
      return ok({
        currency: "CAD",
        formulas: { sle: "SLE = AV * EF", ale: "ALE = SLE * ARO", rosi: "ROSI = ..." },
        before: { asset_value_cad: 1250000, exposure_factor: 0.35, aro: 0.45, sle_cad: 437500, ale_cad: 196875 },
        after: { exposure_factor: 0.18, aro: 0.2, sle_cad: 225000, ale_cad: 45000 },
        comparison: { annualized_loss_reduction_cad: 151875, annual_control_cost_cad: 65000, net_annual_benefit_cad: 86875, rosi_pct: 133.7, rosi_display: "+133.7%", cost_effective: true },
        sensitivity: [{ aro_multiplier: "1.00x", ale_before_cad: 196875, ale_after_cad: 45000, net_benefit_cad: 86875, rosi_pct: 133.7 }],
        warnings: [],
        disclaimer: "Hypothetical CAD simulation estimate.",
      });
    }
    if (url.includes("/resilience/bia")) {
      return ok({
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        tiers: [
          { key: "tier_1_mission_critical", label: "Tier 1: Mission Critical", short_label: "Tier 1", target_mtpd_range: "<= 2 hours", description: "Immediate operations", service_count: 3 },
          { key: "tier_4_non_critical", label: "Tier 4: Non-Critical", short_label: "Tier 4", target_mtpd_range: "> 24 hours", description: "Archives", service_count: 1 },
        ],
        services: [
          {
            service_uid: "SVC-IDM-004",
            name: "Identity Management",
            description: "SSO and MFA plane.",
            department: "Security & Identity",
            tier: "tier_1_mission_critical",
            tier_label: "Tier 1: Mission Critical",
            recovery_priority: 1,
            mtpd_minutes: 60,
            target_rto_minutes: 15,
            target_rpo_minutes: 5,
            overall_recovery_status: "compliant",
            operational_impact: 98,
            financial_impact: 88,
            reputational_impact: 86,
            customer_impact: 94,
            composite_criticality_score: 91.9,
            hourly_revenue_exposure_cad: 44000,
            affected_customers_per_hour: 6500,
            linked_resource_uids: ["aws-iam-001"],
            upstream_dependencies: [],
            downstream_impacted_services: [
              { service_uid: "SVC-PAY-001", name: "Payment Processing", department: "Payments", hop_distance: 1, impact_type: "Direct Dependent" },
            ],
          },
        ],
        heatmap: [{ service_uid: "SVC-IDM-004", service_name: "Identity Management", tier_label: "Tier 1", operational: 98, financial: 88, reputational: 86, customer: 94, composite: 91.9 }],
        summary: { total_services: 8, tier_1_count: 3, tier_2_count: 3, tier_3_count: 1, tier_4_count: 1, total_hourly_revenue_exposure_cad: 189650, highest_cascade_service: "Identity Management" },
        disclaimer: "Hypothetical CAD simulation estimate.",
      });
    }
    if (url.includes("/resilience/bcp")) {
      return ok({
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        plan_version: "OBSCURA BCP v2.0 (Synthetic)",
        service_inventory: [],
        response_team: [{ role: "Incident Commander (Fictional)", lead: "Morgan Chen", backup: "Alex Rivera", responsibilities: "Declares continuity events." }],
        communication_procedures: ["Page war-room within 15m."],
        alternative_working_arrangements: ["Secondary SSO region fallback."],
        backup_and_restoration_requirements: { backup_coverage_pct: 82, full_321_compliant_pct: 52, immutability_coverage_pct: 49, restoration_testing_coverage_pct: 56, broken_chains: 12, policy_standard: "3-2-1 + WORM" },
        escalation_procedures: [{ level: "L1 (0-15m)", trigger: "Health probe alert", owner: "On-Call SRE" }],
        recovery_validation_checklist: ["Confirm Identity Management SSO healthy."],
        exercise_schedule: [{ exercise: "Tabletop Exercise", cadence: "Quarterly", scope: "Executive escalation" }],
        lessons_learned: ["Close Unknown recovery evidence via sandbox drills."],
        pdf_report_type: "business_continuity_plan",
      });
    }
    if (url.includes("/resilience/optimizer")) {
      return ok({
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        constraints: {},
        feasible: false,
        feasible_count: 0,
        recommended_strategy: null,
        recommendation_summary: "No DR strategy satisfies all constraints simultaneously.",
        infeasibility_report: {
          status: "INFEASIBLE",
          reason: "No DR strategy satisfies your monthly CAD budget and RTO constraints simultaneously.",
          min_budget_for_technical_targets_cad: 145000,
          fastest_achievable_recovery_minutes: 18,
          fastest_achievable_strategy: "Active-Active Redundancy",
          suggested_relaxations: ["Increase monthly budget to at least CAD $145,000/mo."],
        },
        strategies: [
          {
            strategy_id: "warm_standby",
            strategy_name: "Warm Standby",
            short_label: "Warm Standby",
            tier: "Scaled-Down Live",
            estimated_monthly_cost_cad: 145000,
            annualized_operational_cost_cad: 1740000,
            estimated_recovery_minutes: 45,
            estimated_data_loss_minutes: 14,
            projected_financial_impact_cad: 88000,
            expected_availability_pct: 99.9,
            rto_compliance_pct: 71.4,
            rpo_compliance_pct: 71.4,
            remaining_operational_risk: 28.4,
            resilience_utility_score: 71.5,
            feasible: false,
            constraint_violations: ["Monthly CAD $145,000 exceeds budget."],
          },
        ],
        disclaimer: "Hypothetical CAD simulation estimate.",
      });
    }
    if (url.includes("/resilience/executive")) {
      return ok({
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        distinct_score_notice: "Security Posture Score, Resilience Readiness Score, Business Continuity Readiness, and Financial ALE Exposure are calculated independently and never blended.",
        kpis: {
          security_posture_score: 58.2,
          overall_security_risk: 41.8,
          resilience_readiness_score: 35.6,
          business_continuity_readiness: 46.2,
          backup_coverage_pct: 82.0,
          rto_compliance_pct: 42.9,
          rpo_compliance_pct: 42.9,
          estimated_annualized_loss_cad: 537658,
          projected_annualized_loss_after_cad: 135000,
          estimated_downtime_exposure_cad: 758600,
          single_points_of_failure: 122,
          critical_dependencies_count: 11,
        },
        risk_heatmap: [],
        financial_exposure: [{ service: "Payment Processing", hourly_cad: 52000, four_hour_cad: 208000 }],
        cost_vs_availability: [{ strategy: "Warm Standby", monthly_cost_cad: 103000, downtime_cost_cad: 110000, availability_pct: 99.9, recovery_minutes: 56 }],
        utilization_analytics: { avg_cpu_pct: 43.6, avg_memory_pct: 48.2, avg_storage_pct: 58.2, underutilized_count: 46 },
        before_after_comparison: [{ metric: "Security Posture", current: 58.2, projected: 72.4 }],
        strategy_recommendations: [{ angle: "Best Balance", strategy: "Warm Standby", rationale: "Balanced CAD trade-off." }],
        disclaimer: "Hypothetical CAD simulation estimate.",
      });
    }
    return ok({});
  });
}

describe("OBSCURA v2.0 Phase 3 — BIA, Financial, SLE/ALE/ROSI, BCP, Optimizer & Executive UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    installPhase3Mock();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("navigates all 5 tabs of BusinessImpactAnalysisPage including double-counting guard, ROSI, BCP PDF, and infeasible optimizer diagnosis", async () => {
    const user = userEvent.setup();
    render(wrap(<BusinessImpactAnalysisPage />));

    await waitFor(() => {
      expect(screen.getByText(/Interactive Business Criticality Heatmap/i)).toBeInTheDocument();
      expect(screen.getByText("Payment Processing")).toBeInTheDocument();
    });

    // Tab 2: Financial Loss Calculator
    await user.click(screen.getByRole("button", { name: /Financial Loss Calculator/i }));
    await waitFor(() => {
      expect(screen.getByText(/Double-Counting Prevention/i)).toBeInTheDocument();
    });

    // Tab 3: Quantitative Risk (SLE/ALE/ROSI)
    await user.click(screen.getByRole("button", { name: /Quantitative Risk/i }));
    await waitFor(() => {
      expect(screen.getByText(/\+133\.7%/i)).toBeInTheDocument();
    });

    // Tab 4: Business Continuity Plan
    await user.click(screen.getByRole("button", { name: /Business Continuity Plan/i }));
    await waitFor(() => {
      expect(screen.getByText(/Download Business Continuity Plan PDF/i)).toBeInTheDocument();
      expect(screen.getByText(/Incident Commander \(Fictional\)/i)).toBeInTheDocument();
    });

    // Tab 5: DR Strategy Optimizer (verifies explicit infeasibility reporting)
    await user.click(screen.getByRole("button", { name: /DR Strategy Optimizer/i }));
    await waitFor(() => {
      expect(screen.getByText(/Infeasible Constraints Detected/i)).toBeInTheDocument();
    });
  });

  it("renders ExecutiveResiliencePage with mathematically distinct security, resilience, continuity, and ALE indices", async () => {
    render(wrap(<ExecutiveResiliencePage />));
    await waitFor(() => {
      expect(screen.getByText(/Executive Security, Resilience & Financial Exposure/i)).toBeInTheDocument();
      expect(screen.getByText("58.2/100")).toBeInTheDocument();
      expect(screen.getByText("35.6/100")).toBeInTheDocument();
      expect(screen.getByText("46.2/100")).toBeInTheDocument();
      expect(screen.getByText(/Download Executive Resilience PDF/i)).toBeInTheDocument();
    });
  });
});
