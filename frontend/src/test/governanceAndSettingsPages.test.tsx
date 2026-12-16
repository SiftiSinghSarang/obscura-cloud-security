import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AppProvider } from "@/context/AppContext";
import { ActivityLogsPage } from "@/pages/ActivityLogsPage";
import { AnalyticsPage } from "@/pages/AnalyticsPage";
import { RemediationPage } from "@/pages/RemediationPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { api, ApiError } from "@/lib/api";

function renderPage(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AppProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </AppProvider>
    </QueryClientProvider>,
  );
}

describe("OBSCURA Frontend Pages — Activity Logs, Analytics, Settings & Remediation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, "listScenarios").mockResolvedValue([
      {
        id: 1,
        slug: "enterprise",
        name: "Enterprise Multi-Cloud",
        description: "Multi-cloud",
        seed: 42,
        target_resource_count: 540,
        is_active: true,
        is_seeded: true,
        created_at: "2026-12-15T00:00:00Z",
      },
    ]);
  });

  it("renders ActivityLogsPage, filters categories/search/actor, and expands sanitized JSON details", async () => {
    vi.spyOn(api, "me").mockResolvedValue({
      username: "demo-viewer",
      email: "demo@synth.obscura",
      full_name: "Demo Viewer",
      role: "viewer",
      is_demo_readonly: true,
    });
    const listSpy = vi.spyOn(api, "listAuditLogs").mockResolvedValue({
      items: [
        {
          id: 42,
          actor_username: "priya.nair",
          actor_role: "analyst",
          event_type: "remediation.fix_applied",
          category: "remediation",
          entity_type: "finding",
          entity_id: "FND-0042",
          summary: "Enabled KMS encryption on vault-bucket-prod-001",
          details_json: { policy_code: "POL-ENC-001", token: "[REDACTED]" },
          created_at: "2026-12-15T14:20:00Z",
        },
      ],
      total: 1,
      limit: 80,
      offset: 0,
      category_counts: { remediation: 1, simulation: 2 },
    });

    renderPage(<ActivityLogsPage />);
    await waitFor(() =>
      expect(screen.getByText(/Enabled KMS encryption on vault-bucket-prod-001/i)).toBeInTheDocument(),
    );

    // Click row to expand redacted details JSON
    fireEvent.click(screen.getByText(/Enabled KMS encryption on vault-bucket-prod-001/i));
    expect(screen.getByText(/\[REDACTED\]/)).toBeInTheDocument();

    // Filter category, search query, actor, and click Refresh
    fireEvent.click(screen.getByRole("button", { name: /Remediation/i }));
    fireEvent.change(screen.getByPlaceholderText(/Search summary or event/i), {
      target: { value: "KMS" },
    });
    fireEvent.change(screen.getByPlaceholderText(/Filter actor/i), {
      target: { value: "priya" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));

    await waitFor(() =>
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({ category: "remediation", q: "KMS", actor: "priya" }),
      ),
    );
  });

  it("renders AnalyticsPage across 7d, 30d, and 90d historical windows", async () => {
    vi.spyOn(api, "me").mockResolvedValue({
      username: "demo-viewer",
      email: "demo@synth.obscura",
      full_name: "Demo Viewer",
      role: "viewer",
      is_demo_readonly: true,
    });
    const analyticsSpy = vi.spyOn(api, "analyticsOverview").mockResolvedValue({
      scenario_slug: "enterprise",
      scenario_name: "Enterprise Multi-Cloud",
      seed: 42,
      window_days: 90,
      summary: {
        current_posture_score: 68.4,
        posture_delta_window: 6.2,
        current_compliance_pct: 71.5,
        compliance_delta_window: 5.5,
        current_open_findings: 192,
        current_resolved_findings: 48,
        avg_mttr_hours: 18.4,
        recurrence_rate_pct: 4.5,
        total_resolved_window: 44,
        total_recurred_window: 2,
      },
      time_series: [
        {
          date: "2026-11-15",
          posture_score: 62.2,
          overall_risk_score: 37.8,
          compliance_pct: 66.0,
          encryption_pct: 72.0,
          mfa_pct: 78.0,
          critical_findings: 24,
          high_findings: 40,
          medium_findings: 60,
          low_findings: 30,
          resolved_count: 3,
          recurred_count: 0,
          mttr_hours: 20.1,
        },
        {
          date: "2026-12-15",
          posture_score: 68.4,
          overall_risk_score: 31.6,
          compliance_pct: 71.5,
          encryption_pct: 79.0,
          mfa_pct: 84.0,
          critical_findings: 18,
          high_findings: 34,
          medium_findings: 54,
          low_findings: 28,
          resolved_count: 5,
          recurred_count: 1,
          mttr_hours: 18.4,
        },
      ],
      findings_by_provider: [
        {
          provider: "AWS",
          provider_key: "aws",
          resource_count: 200,
          open_findings: 70,
          critical_findings: 7,
          high_findings: 20,
          medium_findings: 25,
          low_findings: 18,
          posture_score: 69.0,
          avg_risk_score: 31.0,
        },
      ],
      mttr_by_severity: [
        { severity: "critical", mttr_hours: 6.5, target_hours: 8.0 },
      ],
      findings_by_severity: [
        { severity: "critical", count: 18 },
        { severity: "high", count: 34 },
      ],
      findings_by_environment: [
        { environment: "prod", count: 120 },
      ],
      improvement_effectiveness: [
        {
          category: "encryption",
          label: "Encryption",
          total_findings: 25,
          resolved_findings: 15,
          open_findings: 10,
          resolution_rate_pct: 60.0,
          risk_points_reduced: 820.5,
          remaining_risk_points: 410.0,
        },
      ],
    });

    renderPage(<AnalyticsPage />);
    await waitFor(() => expect(screen.getByText("68.4")).toBeInTheDocument());
    expect(screen.getByText("18.4h")).toBeInTheDocument();
    expect(screen.getByText("Encryption")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "7 Days" }));
    await waitFor(() =>
      expect(analyticsSpy).toHaveBeenCalledWith({ scenario: "enterprise", days: 7 }),
    );
    fireEvent.click(screen.getByRole("button", { name: "30 Days" }));
    await waitFor(() =>
      expect(analyticsSpy).toHaveBeenCalledWith({ scenario: "enterprise", days: 30 }),
    );
  });

  it("validates SettingsPage risk weights, saves as admin, and toggles YAML security policies", async () => {
    vi.spyOn(api, "me").mockResolvedValue({
      username: "admin",
      email: "admin@synth.obscura",
      full_name: "Admin User",
      role: "admin",
      is_demo_readonly: false,
    });
    vi.spyOn(api, "getRiskModel").mockResolvedValue({
      id: 1,
      name: "OBSCURA Default Experimental Model",
      w_severity: 0.3,
      w_criticality: 0.25,
      w_sensitivity: 0.2,
      w_exposure: 0.15,
      w_control_gap: 0.1,
      missing_data_strategy: "conservative_midpoint",
      aggregation_method: "dominant_bounded_residual",
      residual_alpha: 0.15,
      is_active: true,
      updated_by: "system",
      updated_at: "2026-12-15T00:00:00Z",
      methodology_disclaimer: "Experimental model.",
    });
    const updateRiskSpy = vi.spyOn(api, "updateRiskModel").mockResolvedValue({
      id: 1,
      name: "Updated",
      w_severity: 0.3,
      w_criticality: 0.25,
      w_sensitivity: 0.2,
      w_exposure: 0.15,
      w_control_gap: 0.1,
      missing_data_strategy: "penalize_unknown",
      aggregation_method: "probabilistic_union",
      residual_alpha: 0.2,
      is_active: true,
      updated_by: "admin",
      updated_at: "2026-12-15T12:00:00Z",
      methodology_disclaimer: "Experimental model.",
    });
    vi.spyOn(api, "listPolicies").mockResolvedValue([
      {
        id: 1,
        policy_code: "POL-ENC-001",
        title: "Storage Encryption at Rest",
        description: "Verify encryption at rest",
        category: "encryption",
        severity: "critical",
        applicability: {},
        expected_state: { encryption_at_rest: true },
        remediation_guidance: "Enable KMS",
        effort_hours: 4,
        control_refs: [],
        enabled: true,
        version: "1.0.0",
        pass_count: 42,
        fail_count: 8,
        unknown_count: 1,
        not_applicable_count: 100,
      },
      {
        id: 2,
        policy_code: "POL-IAM-001",
        title: "MFA Enforcement",
        description: "Verify MFA",
        category: "identity_access",
        severity: "critical",
        applicability: {},
        expected_state: { mfa_enabled: true },
        remediation_guidance: "Enable MFA",
        effort_hours: 2,
        control_refs: [],
        enabled: false,
        version: "1.0.0",
        pass_count: 35,
        fail_count: 10,
        unknown_count: 0,
        not_applicable_count: 100,
      },
    ]);
    const toggleSpy = vi.spyOn(api, "togglePolicy").mockResolvedValue({
      id: 1,
      policy_code: "POL-ENC-001",
      title: "Storage Encryption at Rest",
      description: "Verify encryption at rest",
      category: "encryption",
      severity: "critical",
      applicability: {},
      expected_state: { encryption_at_rest: true },
      remediation_guidance: "Enable KMS",
      effort_hours: 4,
      control_refs: [],
      enabled: false,
      version: "1.0.0",
      pass_count: 0,
      fail_count: 0,
      unknown_count: 0,
      not_applicable_count: 151,
    });

    renderPage(<SettingsPage />);
    await waitFor(() => expect(screen.getByText(/Storage Encryption at Rest/i)).toBeInTheDocument());

    // Break weight sum -> expect inline validation message
    const sevInput = screen.getByLabelText(/Finding Severity/i);
    fireEvent.change(sevInput, { target: { value: "0.50" } });
    expect(screen.getByText(/Weights must sum to exactly 1\.00/i)).toBeInTheDocument();

    // Restore defaults -> sum valid again -> change strategy & submit
    fireEvent.click(screen.getByRole("button", { name: /Restore Proposed Defaults/i }));
    fireEvent.change(screen.getByLabelText(/Missing Attribute Strategy/i), {
      target: { value: "penalize_unknown" },
    });
    fireEvent.change(screen.getByLabelText(/Resource-Level Risk Aggregation/i), {
      target: { value: "probabilistic_union" },
    });
    fireEvent.change(screen.getByLabelText(/Bounded Residual Factor/i), {
      target: { value: "0.20" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Risk Model/i }));
    await waitFor(() => expect(updateRiskSpy).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByText(/Experimental risk model updated/i)).toBeInTheDocument(),
    );

    // Filter policy catalog & toggle a policy
    fireEvent.change(screen.getByLabelText(/Filter policies by category/i), {
      target: { value: "encryption" },
    });
    expect(screen.queryByText(/MFA Enforcement/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enabled" }));
    await waitFor(() => expect(toggleSpy).toHaveBeenCalledWith("POL-ENC-001", false));
  });

  it("exercises RemediationPage Kanban/Table views, drawer history, Apply Fix gate, and Restore Baseline", async () => {
    vi.spyOn(api, "me").mockResolvedValue({
      username: "analyst",
      email: "analyst@synth.obscura",
      full_name: "Analyst",
      role: "analyst",
      is_demo_readonly: false,
    });
    const sampleItem = {
      id: 101,
      finding_uid: "FND-0101",
      policy_code: "POL-ENC-001",
      title: "Storage Bucket Missing Encryption at Rest",
      category: "encryption",
      severity: "critical" as const,
      status: "open" as const,
      risk_score: 86.5,
      risk_tier: "critical",
      effort_hours: 4.0,
      assignee: null,
      due_date: null,
      notes: null,
      remediation_guidance: "Enable KMS encryption at rest.",
      resource_uid: "aws-stor-ent-0001",
      resource_name: "vault-bucket-prod-001",
      provider: "aws" as const,
      environment: "prod" as const,
      detected_at: "2026-12-15T00:00:00Z",
      updated_at: "2026-12-15T00:00:00Z",
      resolved_at: null,
    };

    vi.spyOn(api, "remediationBoard").mockResolvedValue({
      scenario_slug: "enterprise",
      scenario_name: "Enterprise Multi-Cloud",
      posture_score: 65.0,
      total_matching: 1,
      status_counts: {
        open: 1,
        under_review: 0,
        in_progress: 0,
        resolved: 0,
        accepted_risk: 0,
      },
      fictional_owners: ["Priya Nair (IAM Engineering)", "Devon Brooks (Cloud SecOps)"],
      columns: {
        open: [sampleItem],
        under_review: [],
        in_progress: [],
        resolved: [],
        accepted_risk: [],
      },
      items: [sampleItem],
    });
    vi.spyOn(api, "remediationHistory").mockResolvedValue({
      finding_id: 101,
      finding_uid: "FND-0101",
      title: "Storage Bucket Missing Encryption at Rest",
      status: "open",
      severity: "critical",
      risk_score: 86.5,
      assignee: null,
      due_date: null,
      notes: null,
      policy_code: "POL-ENC-001",
      remediation_guidance: "Enable KMS encryption at rest.",
      expected_state: { encryption_at_rest: true },
      actual_state: { encryption_at_rest: false },
      evaluation_outcome: "fail",
      resource_uid: "aws-stor-ent-0001",
      resource_name: "vault-bucket-prod-001",
      provider: "aws",
      environment: "prod",
      events: [
        {
          id: 1,
          actor_username: "system",
          action: "detected",
          previous_status: null,
          new_status: "open",
          note: "Initial policy evaluation failed.",
          posture_delta: null,
          created_at: "2026-12-15T00:00:00Z",
        },
      ],
    });
    const updateSpy = vi
      .spyOn(api, "updateRemediation")
      .mockRejectedValueOnce(
        new ApiError(409, "Cannot mark as resolved without passing policy re-evaluation."),
      )
      .mockResolvedValueOnce({
        finding_id: 101,
        status: "in_progress",
        posture_before: 65.0,
        posture_after: 65.0,
        posture_delta: 0,
      });
    const applyFixSpy = vi.spyOn(api, "applyRemediationFix").mockResolvedValue({
      finding_id: 101,
      finding_uid: "FND-0101",
      change_applied: "Enabled KMS encryption at rest",
      re_evaluation_outcome: "pass",
      re_evaluation_reason: "encryption_at_rest is now true",
      status: "resolved",
      posture_before: 65.0,
      posture_after: 66.2,
      posture_delta: 1.2,
    });
    const resetSpy = vi.spyOn(api, "resetRemediationEnvironment").mockResolvedValue({
      scenario_slug: "enterprise",
      posture_score: 65.0,
      message: "Baseline synthetic environment restored.",
    });

    renderPage(<RemediationPage />);
    await waitFor(() =>
      expect(screen.getByText(/Storage Bucket Missing Encryption at Rest/i)).toBeInTheDocument(),
    );

    // Switch to Table View and open drawer via Manage button
    fireEvent.click(screen.getByRole("button", { name: /Table View/i }));
    expect(screen.getByText("FND-0101")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Manage/i }));

    await waitFor(() =>
      expect(screen.getByText(/Initial policy evaluation failed/i)).toBeInTheDocument(),
    );

    // Attempt direct save -> trigger 409 error banner -> then save successfully
    fireEvent.click(screen.getByRole("button", { name: /Save Workflow Update/i }));
    await waitFor(() =>
      expect(
        screen.getByText(/Cannot mark as resolved without passing policy re-evaluation/i),
      ).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: /Save Workflow Update/i }));
    await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(2));

    // Apply Fix & Re-Evaluate
    fireEvent.click(screen.getByRole("button", { name: /Apply Fix & Verify Policy PASS/i }));
    await waitFor(() => expect(applyFixSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText(/Policy re-evaluated: PASS/i)).toBeInTheDocument());

    // Restore Baseline
    fireEvent.click(screen.getByRole("button", { name: /Restore Baseline/i }));
    await waitFor(() => expect(resetSpy).toHaveBeenCalledWith("enterprise"));
  });
});
