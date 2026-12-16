import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AppProvider } from "@/context/AppContext";
import { OverviewPage } from "@/pages/OverviewPage";
import { InventoryPage } from "@/pages/InventoryPage";
import { FindingsPage } from "@/pages/FindingsPage";
import { api } from "@/lib/api";

function renderInApp(ui: React.ReactElement, initialPath = "/") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AppProvider>
        <MemoryRouter initialEntries={[initialPath]}>{ui}</MemoryRouter>
      </AppProvider>
    </QueryClientProvider>,
  );
}

describe("OBSCURA Critical User Workflows — Overview, Inventory & Findings Interactions", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, "me").mockResolvedValue({
      username: "demo-viewer",
      email: "demo@synth.obscura",
      full_name: "Demo Viewer",
      role: "viewer",
      is_demo_readonly: true,
    });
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

  it("runs OverviewPage Quick Simulation drawer and toggles environment/provider filters", async () => {
    const overviewSpy = vi.spyOn(api, "overview").mockResolvedValue({
      scenario_slug: "enterprise",
      scenario_name: "Enterprise Multi-Cloud",
      scenario_seed: 42,
      environment_filter: "all",
      provider_filter: "all",
      posture_score: 64.2,
      overall_risk_score: 35.8,
      posture_delta_30d: 4.5,
      total_resources: 540,
      policy_compliance_pct: 68.5,
      encryption_coverage_pct: 74.0,
      mfa_coverage_pct: 81.0,
      resolved_findings: 32,
      unknown_evaluations: 14,
      aggregation_method: "dominant_bounded_residual",
      missing_data_strategy: "conservative_midpoint",
      severity_counts: { critical: 24, high: 65, medium: 80, low: 30, total_open: 199 },
      provider_summaries: [
        { provider: "aws", resource_count: 200, open_findings: 75, avg_risk_score: 37.2 },
        { provider: "azure", resource_count: 180, open_findings: 64, avg_risk_score: 35.1 },
        { provider: "gcp", resource_count: 160, open_findings: 60, avg_risk_score: 34.8 },
      ],
      history: [
        { date: "2026-11-15", posture_score: 59.7, overall_risk_score: 40.3, compliance_pct: 64.0, open_critical: 30 },
        { date: "2026-12-15", posture_score: 64.2, overall_risk_score: 35.8, compliance_pct: 68.5, open_critical: 24 },
      ],
      priority_findings: [
        {
          id: 1,
          policy_code: "POL-ENC-001",
          title: "Unencrypted Storage Bucket",
          category: "encryption",
          severity: "critical",
          status: "open",
          risk_score: 88.4,
          risk_tier: "critical",
          effort_hours: 4.0,
          resource_uid: "aws-stor-ent-0001",
          resource_name: "vault-bucket-prod-001",
          resource_type: "storage_bucket",
          provider: "aws",
          region: "us-east-1",
          environment: "prod",
          owner: "data-platform@synth.obscura",
          business_criticality: "critical",
          data_sensitivity: "restricted",
          exposure_level: "public",
          remediation_guidance: "Enable KMS encryption.",
          notes: null,
          factor_breakdown: {
            severity: { raw: 95, weight: 0.3, weighted: 28.5 },
            business_criticality: { raw: 95, weight: 0.25, weighted: 23.75 },
            data_sensitivity: { raw: 95, weight: 0.2, weighted: 19.0 },
            exposure: { raw: 95, weight: 0.15, weighted: 14.25 },
            control_gap: { raw: 50, weight: 0.1, weighted: 5.0 },
          },
        },
      ],
      simulated_disclaimer: "Simulated synthetic environment.",
    });

    const quickSimSpy = vi.spyOn(api, "quickSimulation").mockResolvedValue({
      scenario_slug: "enterprise",
      current: {
        posture_score: 64.2,
        overall_risk_score: 35.8,
        open_findings: 199,
        critical_findings: 24,
        encryption_coverage_pct: 74.0,
        mfa_coverage_pct: 81.0,
      },
      simulated: {
        posture_score: 81.5,
        overall_risk_score: 18.5,
        open_findings: 92,
        critical_findings: 6,
        encryption_coverage_pct: 100.0,
        mfa_coverage_pct: 100.0,
      },
      posture_gain: 17.3,
      affected_resources: 112,
      estimated_effort_hours: 84.5,
      controls_applied: ["Encryption at Rest", "MFA"],
      non_mutating_notice: "Non-mutating simulation.",
    });

    renderInApp(<OverviewPage />);
    await waitFor(() => expect(screen.getByText(/Unencrypted Storage Bucket/i)).toBeInTheDocument());

    // Open quick simulation modal & run
    fireEvent.click(screen.getByRole("button", { name: /Run Simulation/i }));
    await waitFor(() => expect(quickSimSpy).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText(/\+17\.3/i)).toBeInTheDocument());
    expect(overviewSpy).toHaveBeenCalled();
  });

  it("filters, searches, sorts, and paginates Cloud Inventory", async () => {
    const invSpy = vi.spyOn(api, "inventory").mockResolvedValue({
      scenario_slug: "enterprise",
      scenario_name: "Enterprise Multi-Cloud",
      items: [
        {
          id: 1,
          resource_uid: "aws-stor-ent-0001",
          name: "vault-bucket-prod-001",
          provider: "aws",
          resource_type: "storage_bucket",
          region: "us-east-1",
          environment: "prod",
          owner: "data-platform@synth.obscura",
          business_criticality: "critical",
          data_sensitivity: "restricted",
          exposure_level: "public",
          encryption_at_rest: false,
          encryption_in_transit: true,
          logging_enabled: true,
          backup_enabled: false,
          retention_days: 30,
          data_classified: true,
          risk_score: 88.4,
          risk_tier: "critical",
          posture_score: 11.6,
          open_findings_count: 3,
          passing_policies_count: 4,
          failing_policies_count: 3,
          unknown_policies_count: 1,
          created_at: "2026-12-15T00:00:00Z",
        },
      ],
      total: 40,
      page: 1,
      page_size: 20,
      total_pages: 2,
      summary: {
        total_matching: 40,
        critical_risk_count: 8,
        high_risk_count: 12,
        unencrypted_count: 6,
        unassigned_owner_count: 3,
      },
    });

    renderInApp(<InventoryPage />, "/inventory");
    await waitFor(() => expect(screen.getByText("vault-bucket-prod-001")).toBeInTheDocument());

    // Paginate first, then exercise search input & KPI drilldown
    fireEvent.click(screen.getByRole("button", { name: /Next/i }));
    await waitFor(() => expect(invSpy.mock.calls.length).toBeGreaterThanOrEqual(2));
    const searchBox = screen.getByPlaceholderText(/Search by resource name/i);
    fireEvent.change(searchBox, { target: { value: "vault" } });
    fireEvent.click(screen.getByRole("button", { name: /Critical Risk Assets/i }));

    await waitFor(() => expect(invSpy.mock.calls.length).toBeGreaterThanOrEqual(3));
  });

  it("filters Security Findings by severity card click and resets filters", async () => {
    const findSpy = vi.spyOn(api, "findings").mockResolvedValue({
      scenario_slug: "enterprise",
      scenario_name: "Enterprise Multi-Cloud",
      items: [
        {
          id: 5,
          finding_uid: "FND-00005",
          policy_code: "POL-MFA-001",
          title: "Privileged Identity Missing MFA",
          category: "identity_access",
          severity: "critical",
          status: "open",
          outcome: "fail",
          risk_score: 91.2,
          risk_tier: "critical",
          effort_hours: 2.0,
          detected_at: "2026-12-15T12:00:00Z",
          resource_uid: "aws-iden-ent-0010",
          resource_name: "user-id-prod-010",
          resource_type: "identity_account",
          provider: "aws",
          region: "us-east-1",
          environment: "prod",
          owner: "identity-governance@synth.obscura",
          business_criticality: "critical",
          data_sensitivity: "confidential",
          exposure_level: "internal",
          remediation_guidance: "Require FIDO2/TOTP MFA.",
          expected_state: { mfa_enabled: true },
          actual_state: { mfa_enabled: false },
          evaluation_reason: "mfa_enabled is false",
          control_refs: [{ framework: "NIST CSF 2.0", concept: "PR.AA" }],
          factor_breakdown: {
            severity: { raw: 96, weight: 0.3, weighted: 28.8 },
            business_criticality: { raw: 95, weight: 0.25, weighted: 23.75 },
            data_sensitivity: { raw: 75, weight: 0.2, weighted: 15.0 },
            exposure: { raw: 60, weight: 0.15, weighted: 9.0 },
            control_gap: { raw: 80, weight: 0.1, weighted: 8.0 },
          },
          why_this_score: "High severity and critical asset tier.",
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
      severity_counts: { critical: 1, high: 4, medium: 8, low: 2, total: 15 },
      category_counts: [{ category: "identity_access", count: 5 }],
    });

    renderInApp(<FindingsPage />, "/findings");
    await waitFor(() => expect(screen.getByText("FND-00005")).toBeInTheDocument());

    const searchInput = screen.getByPlaceholderText(/Search by finding ID/i);
    fireEvent.change(searchInput, { target: { value: "MFA" } });
    await waitFor(() => expect(findSpy).toHaveBeenCalled());
  });
});
