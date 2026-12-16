import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AppProvider } from "@/context/AppContext";
import { InfrastructureMapPage } from "@/pages/InfrastructureMapPage";
import { api } from "@/lib/api";

vi.mock("@xyflow/react", () => ({
  ReactFlow: ({
    nodes = [],
    onNodeClick,
    onPaneClick,
    children,
  }: {
    nodes?: Array<{ id: string; type?: string; data: Record<string, unknown> }>;
    onNodeClick?: (e: unknown, node: { id: string; type?: string; data: Record<string, unknown> }) => void;
    onPaneClick?: () => void;
    children?: React.ReactNode;
  }) => (
    <div data-testid="mock-reactflow" onClick={() => onPaneClick?.()}>
      {nodes.map((n) => (
        <button
          key={n.id}
          type="button"
          data-testid={`rf-node-${n.id}`}
          onClick={(e) => {
            e.stopPropagation();
            onNodeClick?.(e, n);
          }}
        >
          {String(n.data.label ?? n.data.name ?? n.id)}
        </button>
      ))}
      {children}
    </div>
  ),
  Background: () => <div data-testid="rf-bg" />,
  BackgroundVariant: { Dots: "dots" },
  Controls: () => <div data-testid="rf-controls" />,
  MiniMap: () => <div data-testid="rf-minimap" />,
  Handle: () => null,
  Position: { Top: "top", Bottom: "bottom" },
  MarkerType: { ArrowClosed: "arrowclosed" },
}));

vi.mock("html-to-image", () => ({
  toPng: vi.fn().mockResolvedValue("data:image/png;base64,MAP"),
}));

function renderMap() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AppProvider>
        <MemoryRouter>
          <InfrastructureMapPage />
        </MemoryRouter>
      </AppProvider>
    </QueryClientProvider>,
  );
}

describe("OBSCURA Frontend — Interactive Infrastructure Map & Resource Explorer", () => {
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

  it("renders multi-cloud topology, filters assets, expands clusters, opens Resource Explorer, and exports PNG", async () => {
    const graphSpy = vi.spyOn(api, "infrastructureGraph").mockResolvedValue({
      scenario_slug: "enterprise",
      scenario_name: "Enterprise Multi-Cloud",
      scenario_seed: 42,
      provider_nodes: [
        {
          id: "prov:aws",
          provider: "aws",
          label: "Amazon Web Services",
          resource_count: 12,
          open_findings: 5,
          avg_posture_score: 72.0,
          critical_count: 2,
        },
      ],
      group_nodes: [
        {
          id: "grp:aws:storage_bucket",
          group_key: "aws:storage_bucket",
          provider: "aws",
          resource_type: "storage_bucket",
          label: "Storage Buckets",
          resource_count: 4,
          open_findings: 3,
          avg_risk_score: 36.0,
          avg_posture_score: 64.0,
          highest_risk_tier: "critical",
          expanded: true,
          sample_uids: ["aws-stor-ent-0001"],
        },
      ],
      resource_nodes: [
        {
          id: "res:aws-stor-ent-0001",
          resource_uid: "aws-stor-ent-0001",
          group_key: "aws:storage_bucket",
          name: "vault-bucket-prod-001",
          provider: "aws",
          resource_type: "storage_bucket",
          region: "us-east-1",
          environment: "prod",
          business_criticality: "critical",
          data_sensitivity: "restricted",
          encryption_at_rest: false,
          logging_enabled: true,
          backup_enabled: false,
          risk_score: 84.5,
          risk_tier: "critical",
          posture_score: 15.5,
          open_findings_count: 2,
        },
      ],
      edges: [
        {
          id: "edge-1",
          source: "prov:aws",
          target: "grp:aws:storage_bucket",
          relationship_type: "contains",
          edge_count: 1,
          animated: false,
        },
        {
          id: "edge-2",
          source: "grp:aws:storage_bucket",
          target: "res:aws-stor-ent-0001",
          relationship_type: "encrypts",
          edge_count: 2,
          animated: true,
        },
      ],
      stats: {
        total_scenario_resources: 540,
        matching_resources: 12,
        visible_nodes: 3,
        visible_edges: 2,
        total_relationships: 2,
        compute_ms: 4.2,
      },
    });

    const explorerSpy = vi.spyOn(api, "infrastructureResourceExplorer").mockResolvedValue({
      detail: {
        scenario_slug: "enterprise",
        resource: {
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
          risk_score: 84.5,
          risk_tier: "critical",
          posture_score: 15.5,
          open_findings_count: 2,
          passing_policies_count: 4,
          failing_policies_count: 2,
          unknown_policies_count: 0,
          created_at: "2026-12-15T00:00:00Z",
        },
        attributes: { encryption_at_rest: false, logging_enabled: true },
        aggregation_method: "dominant_bounded_residual",
        residual_alpha: 0.15,
        missing_data_strategy: "conservative_midpoint",
        applicable_policies: [
          {
            policy_code: "POL-ENC-001",
            title: "Storage Encryption at Rest",
            category: "encryption",
            severity: "critical",
            outcome: "fail",
            reason: "encryption_at_rest is false",
            expected_state: { encryption_at_rest: true },
            actual_state: { encryption_at_rest: false },
            remediation_guidance: "Enable KMS encryption at rest.",
            control_refs: [{ framework: "NIST CSF 2.0", concept: "PR.DS-01" }],
          },
        ],
        findings: [
          {
            id: 10,
            finding_uid: "FND-0010",
            policy_code: "POL-ENC-001",
            title: "Storage Encryption at Rest",
            category: "encryption",
            severity: "critical",
            status: "open",
            risk_score: 84.5,
            risk_tier: "critical",
            effort_hours: 4.0,
            detected_at: "2026-12-15T00:00:00Z",
            remediation_guidance: "Enable KMS encryption at rest.",
            why_this_score: "High severity and restricted data.",
            factor_breakdown: {
              severity: { raw: 95, weight: 0.3, weighted: 28.5 },
              business_criticality: { raw: 95, weight: 0.25, weighted: 23.75 },
              data_sensitivity: { raw: 95, weight: 0.2, weighted: 19.0 },
              exposure: { raw: 90, weight: 0.15, weighted: 13.5 },
              control_gap: { raw: 60, weight: 0.1, weighted: 6.0 },
            },
          },
        ],
      },
      related_resources: [
        {
          direction: "outgoing",
          relationship_type: "logs_to",
          resource_uid: "aws-logg-ent-0009",
          name: "audit-sink-prod-001",
          provider: "aws",
          resource_type: "logging_service",
          environment: "prod",
          risk_score: 18.0,
          risk_tier: "low",
        },
      ],
    });

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    renderMap();
    await waitFor(() => expect(screen.getByTestId("rf-node-res:aws-stor-ent-0001")).toBeInTheDocument());

    // Click leaf node to open Resource Explorer side panel
    fireEvent.click(screen.getByTestId("rf-node-res:aws-stor-ent-0001"));
    await waitFor(() => expect(explorerSpy).toHaveBeenCalledWith("aws-stor-ent-0001", "enterprise"));
    await waitFor(() =>
      expect(screen.getByText(/Enable KMS encryption at rest\./i)).toBeInTheDocument(),
    );
    expect(screen.getByText(/audit-sink-prod-001/i)).toBeInTheDocument();

    // Exercise search, filters, PNG export, collapse, and Reset
    fireEvent.change(screen.getByPlaceholderText(/Search resource name/i), {
      target: { value: "vault" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Collapse All/i }));
    fireEvent.click(screen.getByRole("button", { name: /Export PNG/i }));
    await waitFor(() => expect(clickSpy).toHaveBeenCalled());

    const resetBtn = screen.getByRole("button", { name: /Reset Filters/i });
    fireEvent.click(resetBtn);
    expect(graphSpy).toHaveBeenCalled();
  });
});
