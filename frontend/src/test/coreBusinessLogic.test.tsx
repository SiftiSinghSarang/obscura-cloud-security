import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { api, ApiError, type ResearchChartsBundle } from "@/lib/api";
import { AppProvider, useApp } from "@/context/AppContext";
import {
  GroupClusterNode,
  ProviderHubNode,
  ResourceLeafNode,
} from "@/components/map/CustomNodes";
import { ResearchChartsGrid } from "@/components/research/ResearchCharts";
import { AppShell } from "@/components/layout/AppShell";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import { EmptyState, ErrorAlert } from "@/components/ui/primitives";
import { cn, formatUtcTimestamp } from "@/lib/utils";

vi.mock("@xyflow/react", () => ({
  Handle: () => <div data-testid="rf-handle" />,
  Position: { Top: "top", Bottom: "bottom", Left: "left", Right: "right" },
}));

vi.mock("html-to-image", () => ({
  toPng: vi.fn().mockResolvedValue("data:image/png;base64,AAAA"),
}));

describe("OBSCURA Core Frontend Business Logic — API Client & Utils", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("invokes all API endpoints, constructs query strings, and generates export URLs", async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: "ok" }),
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    await api.health();
    await api.overview({ scenario: "enterprise", environment: "prod", provider: "aws", severity: "critical" });
    await api.quickSimulation({
      scenario: "enterprise",
      environment: "all",
      provider: "all",
      enable_encryption: true,
      enable_mfa: true,
      restrict_public_exposure: false,
      enable_logging: true,
    });
    await api.inventory({ scenario: "startup", provider: "aws", page: 1, page_size: 25 });
    await api.resourceDetail("aws-stor-ent-0001", "enterprise");
    await api.findings({ scenario: "enterprise", severity: "critical", search: "s3" });
    await api.infrastructureGraph({ scenario: "enterprise", provider: "aws" });
    await api.infrastructureResourceExplorer("aws-stor-ent-0001", "enterprise");
    await api.iamOverview({ scenario: "enterprise", privileged_only: true });
    await api.iamMatrix("enterprise");
    await api.evaluateZeroTrust({
      scenario: "enterprise",
      identity_uid: "id-1",
      resource_uid: "res-1",
      device_compliance: "compliant",
      mfa_verified: true,
      location_trust: "corporate_trusted",
      requested_access: "read",
      access_time: "business_hours",
    });
    await api.simulateIamImprovements({
      scenario: "enterprise",
      enable_mfa: true,
      complete_access_reviews: true,
      remove_unnecessary_permissions: true,
      deactivate_dormant_accounts: true,
    });
    await api.runSimulation({
      scenario: "enterprise",
      encryption_target_pct: 95,
      mfa_target_pct: 95,
      backup_target_pct: 90,
      logging_target_pct: 95,
      data_classification_target_pct: 90,
      ownership_target_pct: 95,
      complete_access_reviews: true,
      reduce_unnecessary_permissions: true,
      deactivate_inactive_accounts: true,
    });
    await api.simulationPresets("enterprise");
    await api.optimizeBudget({ scenario: "enterprise", budget_cad: 5000, max_hours: 40 });
    await api.listSavedSimulations("enterprise");
    await api.saveSimulation({
      scenario: "enterprise",
      name: "Test Save",
      encryption_target_pct: 80,
      mfa_target_pct: 80,
      backup_target_pct: 80,
      logging_target_pct: 80,
      data_classification_target_pct: 80,
      ownership_target_pct: 80,
      complete_access_reviews: false,
      reduce_unnecessary_permissions: false,
      deactivate_inactive_accounts: false,
    });
    await api.duplicateSimulation(1);
    await api.deleteSimulation(1);
    await api.search("vault", "enterprise");
    await api.me();
    await api.login("admin", "pass");
    await api.logout();
    await api.listScenarios();
    await api.activateScenario("startup");
    await api.reseedScenario("startup");
    await api.listPolicies({ scenario: "enterprise", category: "encryption" });
    await api.togglePolicy("POL-ENC-001", false);
    await api.getRiskModel();
    await api.updateRiskModel({
      w_severity: 0.3,
      w_criticality: 0.25,
      w_sensitivity: 0.2,
      w_exposure: 0.15,
      w_control_gap: 0.1,
      missing_data_strategy: "conservative_midpoint",
      aggregation_method: "dominant_bounded_residual",
      residual_alpha: 0.15,
    });
    await api.listAuditLogs({ category: "remediation", actor: "admin", q: "fix", limit: 20 });
    await api.complianceOverview({ scenario: "enterprise", framework: "nist_csf_2" });
    await api.privacyOverview("enterprise");
    await api.runPrivacyLab({ technique: "k_anonymity", k_value: 5 });
    await api.runPrivacyUtilitySweep({ dataset_size: 80, seed: 42 });
    await api.analyticsOverview({ scenario: "enterprise", days: 30 });
    await api.remediationBoard({ scenario: "enterprise", severity: "critical" });
    await api.remediationHistory(7);
    await api.updateRemediation(7, { status: "in_progress", assignee: "Alex" });
    await api.applyRemediationFix(7, { note: "Enabled encryption" });
    await api.resetRemediationEnvironment("enterprise");
    await api.reportCatalog();
    await api.reportPreview("executive_summary", "enterprise");
    await api.researchMetadata();
    await api.runResearchPilot({
      scenarios: ["enterprise"],
      dataset_sizes: [100],
      budget_mode: "fixed_cad",
      budgets: [5000],
      algorithms: ["severity_first", "knapsack_01"],
      full_num_seeds: 30,
      seed_start: 1000,
    });
    await api.launchResearchRun({
      name: "Quick Bench",
      mode: "quick",
      scenarios: ["enterprise"],
      dataset_sizes: [100],
      budget_mode: "fixed_cad",
      budgets: [5000],
      algorithms: ["severity_first", "knapsack_01"],
      num_seeds: 3,
      seed_start: 1000,
    });
    await api.listResearchRuns();
    await api.getResearchRun(1);
    await api.pauseResearchRun(1);
    await api.resumeResearchRun(1);
    await api.cancelResearchRun(1);
    await api.repeatResearchRun(1);
    await api.compareResearchRuns(1, 2);
    await api.runSensitivityAnalysis({
      scenario_slug: "enterprise",
      dataset_size: 100,
      budget_cad: 5000,
      num_seeds: 5,
      seed_start: 1000,
      w_severity: 0.3,
      w_criticality: 0.25,
      w_sensitivity: 0.2,
      w_exposure: 0.15,
      w_control_gap: 0.1,
      missing_data_strategy: "conservative_midpoint",
      aggregation_method: "dominant_bounded_residual",
    });

    expect(fetchSpy.mock.calls.length).toBeGreaterThanOrEqual(50);

    // Export URL builders
    expect(api.inventoryCsvUrl({ scenario: "startup", provider: "aws" })).toContain(
      "/inventory/export.csv?scenario=startup&provider=aws",
    );
    expect(api.exportSimulationUrl(9, "csv")).toContain("/simulator/scenarios/9/export?format=csv");
    expect(api.exportAuditLogsCsvUrl("privacy")).toContain("/audit-logs/export?category=privacy");
    expect(api.complianceExportCsvUrl({ scenario: "financial" })).toContain(
      "/compliance/export?scenario=financial",
    );
    expect(api.reportDownloadUrl("executive_summary", "pdf", "enterprise")).toContain(
      "/reports/download?report_type=executive_summary&format=pdf&scenario=enterprise",
    );
    expect(api.researchExportUrl(3, "raw_csv")).toContain(
      "/research/runs/3/export?kind=raw_csv",
    );
  });

  it("handles ApiError string details, Pydantic validation arrays, and non-JSON errors", async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({ detail: "Forbidden in public demo mode" }),
    }) as unknown as typeof fetch;
    await expect(api.health()).rejects.toMatchObject({
      name: "ApiError",
      status: 403,
      message: "Forbidden in public demo mode",
    });

    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 422,
      json: async () => ({ detail: [{ msg: "Weights must sum to 1.0" }] }),
    }) as unknown as typeof fetch;
    await expect(api.health()).rejects.toThrow("Weights must sum to 1.0");

    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: async () => {
        throw new Error("Invalid JSON");
      },
    }) as unknown as typeof fetch;
    await expect(api.health()).rejects.toBeInstanceOf(ApiError);
  });

  it("formats utilities, animated counters, and shared UI primitives cleanly", () => {
    const includeB = false;
    expect(cn("a", includeB && "b", "c")).toBe("a c");
    expect(formatUtcTimestamp("2026-12-15T12:00:00Z")).toContain("2026");
    expect(formatUtcTimestamp("not-a-date")).toBe("not-a-date");

    const retry = vi.fn();
    render(
      <div>
        <AnimatedCounter value={84.5} decimals={1} suffix="%" />
        <ErrorAlert message="Simulated error" onRetry={retry} />
        <EmptyState title="Empty" description="No items" action={<button>Reset</button>} />
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Empty")).toBeInTheDocument();
  });
});

describe("OBSCURA Core Frontend — AppContext State & Auth", () => {
  it("throws when useApp is invoked outside AppProvider", () => {
    const BadConsumer = () => {
      useApp();
      return null;
    };
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<BadConsumer />)).toThrow("useApp must be used inside AppProvider");
    errSpy.mockRestore();
  });

  it("manages scenario switching, filters, login failure/success, and logout", async () => {
    vi.spyOn(api, "me").mockResolvedValue({
      username: "admin",
      email: "admin@synth.obscura",
      full_name: "Admin User",
      role: "admin",
      is_demo_readonly: false,
    });
    vi.spyOn(api, "listScenarios").mockResolvedValue([
      {
        id: 1,
        slug: "enterprise",
        name: "Enterprise",
        description: "Multi-cloud",
        seed: 42,
        target_resource_count: 540,
        is_active: true,
        is_seeded: true,
        created_at: "2026-12-15T00:00:00Z",
      },
      {
        id: 2,
        slug: "startup",
        name: "Startup",
        description: "Startup",
        seed: 101,
        target_resource_count: 300,
        is_active: false,
        is_seeded: true,
        created_at: "2026-12-15T00:00:00Z",
      },
    ]);
    const actSpy = vi.spyOn(api, "activateScenario").mockResolvedValue({
      id: 2,
      slug: "startup",
      name: "Startup",
      description: "Startup",
      seed: 101,
      target_resource_count: 300,
      is_active: true,
      is_seeded: true,
      created_at: "2026-12-15T00:00:00Z",
    });
    const loginSpy = vi
      .spyOn(api, "login")
      .mockRejectedValueOnce(new Error("Invalid credentials"))
      .mockResolvedValueOnce({
        access_token: "tok",
        token_type: "bearer",
        principal: {
          username: "admin",
          email: "admin@synth.obscura",
          full_name: "Admin",
          role: "admin",
          is_demo_readonly: false,
        },
      });
    const logoutSpy = vi.spyOn(api, "logout").mockResolvedValue({ status: "ok" });

    function Consumer() {
      const ctx = useApp();
      return (
        <div>
          <span data-testid="ctx-sc">{ctx.selectedScenarioSlug}</span>
          <span data-testid="ctx-env">{ctx.environment}</span>
          <span data-testid="ctx-prov">{ctx.provider}</span>
          <span data-testid="ctx-err">{ctx.authError ?? "none"}</span>
          <button onClick={() => ctx.setEnvironment("prod")}>Set Prod</button>
          <button onClick={() => ctx.setProvider("gcp")}>Set GCP</button>
          <button onClick={() => void ctx.selectScenario("startup")}>Switch Startup</button>
          <button onClick={() => void ctx.login("admin", "bad").catch(() => {})}>Login Bad</button>
          <button onClick={() => void ctx.login("admin", "good")}>Login Good</button>
          <button onClick={() => ctx.clearAuthError()}>Clear Err</button>
          <button onClick={() => void ctx.logout()}>Logout</button>
        </div>
      );
    }

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AppProvider>
          <Consumer />
        </AppProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("ctx-sc")).toHaveTextContent("enterprise"));
    fireEvent.click(screen.getByText("Set Prod"));
    fireEvent.click(screen.getByText("Set GCP"));
    expect(screen.getByTestId("ctx-env")).toHaveTextContent("prod");
    expect(screen.getByTestId("ctx-prov")).toHaveTextContent("gcp");

    fireEvent.click(screen.getByText("Switch Startup"));
    await waitFor(() => expect(actSpy).toHaveBeenCalledWith("startup"));

    fireEvent.click(screen.getByText("Login Bad"));
    await waitFor(() => expect(screen.getByTestId("ctx-err")).toHaveTextContent("Invalid credentials"));
    fireEvent.click(screen.getByText("Clear Err"));
    expect(screen.getByTestId("ctx-err")).toHaveTextContent("none");

    fireEvent.click(screen.getByText("Login Good"));
    await waitFor(() => expect(loginSpy).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByText("Logout"));
    await waitFor(() => expect(logoutSpy).toHaveBeenCalledTimes(1));
  });
});

describe("OBSCURA Core Frontend — Map Nodes, Research Charts & AppShell Navigation", () => {
  it("renders all infrastructure map node types and invokes expand/collapse", () => {
    const onToggleExpand = vi.fn();
    const resourceTypes = [
      "virtual_machine",
      "storage_bucket",
      "managed_database",
      "virtual_network",
      "identity_account",
      "service_identity",
      "application",
      "encryption_key",
      "logging_service",
      "backup_resource",
      "unknown_custom",
    ];
    const hubProps = {
      id: "prov-aws",
      data: {
        provider: "aws",
        label: "AWS Cloud",
        resource_count: 180,
        open_findings: 42,
        avg_posture_score: 71.4,
        critical_count: 6,
        dimmed: true,
      },
    } as unknown as Parameters<typeof ProviderHubNode>[0];
    const leafProps = {
      id: "leaf-1",
      data: {
        resource_uid: "aws-stor-ent-0001",
        name: "vault-bucket-prod-001",
        provider: "aws",
        resource_type: "storage_bucket",
        environment: "prod",
        encryption_at_rest: true,
        risk_score: 82.4,
        risk_tier: "critical",
        open_findings_count: 3,
        selected: true,
        dimmed: false,
      },
    } as unknown as Parameters<typeof ResourceLeafNode>[0];
    render(
      <div>
        <ProviderHubNode {...hubProps} />
        {resourceTypes.map((rt, i) => {
          const grpProps = {
            id: `grp-${i}`,
            data: {
              group_key: `aws:${rt}`,
              provider: "aws",
              resource_type: rt,
              label: `Group ${rt}`,
              resource_count: 10,
              open_findings: 3,
              avg_posture_score: 68,
              highest_risk_tier: i % 2 === 0 ? "critical" : "low",
              expanded: i === 0,
              dimmed: i === 1,
              onToggleExpand,
            },
          } as unknown as Parameters<typeof GroupClusterNode>[0];
          return <GroupClusterNode key={rt} {...grpProps} />;
        })}
        <ResourceLeafNode {...leafProps} />
      </div>,
    );

    expect(screen.getByText("AWS Cloud")).toBeInTheDocument();
    expect(screen.getByText("vault-bucket-prod-001")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Collapse Group virtual_machine" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand Group storage_bucket" }));
    expect(onToggleExpand).toHaveBeenCalledWith("aws:virtual_machine");
    expect(onToggleExpand).toHaveBeenCalledWith("aws:storage_bucket");
  });

  it("renders all 8 Research Lab comparative charts and triggers PNG/SVG downloads", async () => {
    const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:svg");
    const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const mockCharts: ResearchChartsBundle = {
      bar_comparison: [
        {
          strategy: "severity_first",
          independent_impact_reduction: 80.2,
          total_risk_reduction: 740,
          color: "#9F1D35",
        },
        {
          strategy: "knapsack_01",
          independent_impact_reduction: 108.7,
          total_risk_reduction: 1630,
          color: "#501B3D",
        },
      ],
      budget_curve: [
        { budget_label: "$1,000", severity_first: 20, knapsack_01: 31 },
        { budget_label: "$5,000", severity_first: 82, knapsack_01: 112 },
      ],
      scaling_runtime: [
        { dataset_size: 100, severity_first: 0.1, knapsack_01: 1.5 },
        { dataset_size: 500, severity_first: 0.3, knapsack_01: 9.2 },
      ],
      box_plot: [
        {
          strategy: "severity_first",
          min: 10,
          q1: 35,
          median: 55,
          q3: 90,
          max: 140,
          mean: 64,
          color: "#9F1D35",
        },
        {
          strategy: "knapsack_01",
          min: 18,
          q1: 50,
          median: 80,
          q3: 120,
          max: 180,
          mean: 92,
          color: "#501B3D",
        },
      ],
      efficiency_heatmap: [
        {
          strategy: "severity_first",
          cells: [{ budget_label: "$1,000", efficiency: 12.4 }],
        },
        {
          strategy: "knapsack_01",
          cells: [{ budget_label: "$1,000", efficiency: 24.8 }],
        },
      ],
      remaining_risk: [
        { strategy: "severity_first", remaining_risk_index: 38.2, remaining_critical_findings: 14, color: "#9F1D35" },
        { strategy: "knapsack_01", remaining_risk_index: 31.0, remaining_critical_findings: 18, color: "#501B3D" },
      ],
      confidence_intervals: [
        {
          strategy: "severity_first",
          mean: 80.2,
          ci95_low: 70.1,
          ci95_high: 90.3,
          color: "#9F1D35",
        },
        {
          strategy: "knapsack_01",
          mean: 108.7,
          ci95_low: 97.4,
          ci95_high: 120.0,
          color: "#501B3D",
        },
      ],
      resource_improvements: [
        { strategy: "severity_first", business_critical_improved: 5.4, policy_coverage_delta: 3.1, color: "#9F1D35" },
        { strategy: "knapsack_01", business_critical_improved: 16.2, policy_coverage_delta: 4.2, color: "#501B3D" },
      ],
    };

    render(
      <ResearchChartsGrid
        charts={mockCharts}
        algorithms={["severity_first", "knapsack_01"]}
      />,
    );

    expect(screen.getByText(/1\. Algorithm Comparison/i)).toBeInTheDocument();
    expect(screen.getByText(/4\. Result Distribution Box Plot/i)).toBeInTheDocument();
    expect(screen.getByText(/5\. Budget Efficiency Heatmap/i)).toBeInTheDocument();
    expect(screen.getByText(/7\. 95% Student-t Confidence Intervals/i)).toBeInTheDocument();

    const pngButtons = screen.getAllByTitle("Download high-resolution PNG");
    const svgButtons = screen.getAllByTitle("Download vector SVG");
    fireEvent.click(pngButtons[0]);
    fireEvent.click(svgButtons[3]);

    await waitFor(() => expect(anchorClickSpy).toHaveBeenCalled());
    expect(createUrlSpy).toHaveBeenCalled();
    expect(revokeUrlSpy).toHaveBeenCalled();
  });

  it("supports AppShell global search, More menu, notifications, profile login modal, and mobile drawer", async () => {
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
    vi.spyOn(api, "listAuditLogs").mockResolvedValue({
      items: [
        {
          id: 1,
          actor_username: "system",
          actor_role: "admin",
          event_type: "scenario.seeded",
          entity_type: "scenario",
          entity_id: "enterprise",
          summary: "Seeded enterprise synthetic environment",
          details_json: {},
          created_at: "2026-12-15T12:00:00Z",
        },
      ],
      total: 1,
      limit: 8,
      offset: 0,
    });
    vi.spyOn(api, "search").mockResolvedValue({
      query: "vault",
      scenario_slug: "enterprise",
      resources: [
        {
          resource_uid: "aws-stor-ent-0001",
          name: "vault-bucket-prod-001",
          provider: "aws",
          resource_type: "storage_bucket",
          environment: "prod",
          risk_score: 82.0,
        },
      ],
      findings: [
        {
          id: 1,
          finding_uid: "FND-0001",
          policy_code: "POL-ENC-001",
          title: "Unencrypted storage bucket",
          severity: "critical",
          risk_score: 82.0,
          resource_uid: "aws-stor-ent-0001",
        },
      ],
      policies: [
        {
          policy_code: "POL-ENC-001",
          title: "Encryption at Rest",
          category: "encryption",
          severity: "critical",
        },
      ],
    });
    const loginSpy = vi.spyOn(api, "login").mockResolvedValue({
      access_token: "tok",
      token_type: "bearer",
      principal: {
        username: "admin",
        email: "admin@synth.obscura",
        full_name: "Admin",
        role: "admin",
        is_demo_readonly: false,
      },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AppProvider>
          <MemoryRouter initialEntries={["/inventory"]}>
            <AppShell>
              <div>Page Body Content</div>
            </AppShell>
          </MemoryRouter>
        </AppProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText("Page Body Content")).toBeInTheDocument();

    // Open More dropdown
    fireEvent.click(screen.getByRole("button", { name: /More/i }));
    expect(screen.getByText("Infrastructure Map")).toBeInTheDocument();

    // Open Global Search popover & search
    fireEvent.click(screen.getByRole("button", { name: /Open global search/i }));
    const searchInput = screen.getByPlaceholderText(/Search resource UID/i);
    fireEvent.change(searchInput, { target: { value: "vault" } });
    await waitFor(() => expect(screen.getByText("vault-bucket-prod-001")).toBeInTheDocument());
    fireEvent.click(screen.getByText("vault-bucket-prod-001"));

    // Open Notifications popover
    fireEvent.click(screen.getByRole("button", { name: /Open notification centre/i }));
    await waitFor(() =>
      expect(screen.getByText(/Seeded enterprise synthetic environment/i)).toBeInTheDocument(),
    );

    // Open User Profile menu -> Sign In modal -> submit
    fireEvent.click(screen.getByRole("button", { name: /Open user profile menu/i }));
    fireEvent.click(screen.getByRole("button", { name: /Sign In/i }));
    expect(screen.getByText(/Sign In to OBSCURA/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: "admin" } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: "secret123" } });
    const signInButtons = screen.getAllByRole("button", { name: /^Sign In$/i });
    fireEvent.click(signInButtons[signInButtons.length - 1]);
    await waitFor(() => expect(loginSpy).toHaveBeenCalledWith("admin", "secret123"));

    // Toggle mobile menu drawer
    fireEvent.click(screen.getByRole("button", { name: /Toggle mobile navigation/i }));
    expect(screen.getAllByText("Research Lab").length).toBeGreaterThanOrEqual(2);

    // Keyboard shortcut Cmd+K opens search modal and Escape closes it
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(screen.getByPlaceholderText(/Search resource UID/i)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });

    // Switch scenario via header selector
    fireEvent.change(screen.getByLabelText(/Switch organization scenario/i), {
      target: { value: "enterprise" },
    });
  });
});
