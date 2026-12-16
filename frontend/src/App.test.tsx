import { QueryClient } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { NAV_ITEMS } from "@/lib/navigation";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverStub;

function mockApiFetch() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input.toString();
    let body: unknown = {};

    if (url.includes("/overview/quick-simulation")) {
      body = {
        scenario_slug: "enterprise",
        current: {
          posture_score: 61.1,
          overall_risk_score: 38.9,
          open_findings: 503,
          critical_findings: 89,
          encryption_coverage_pct: 75.3,
          mfa_coverage_pct: 91.5,
        },
        simulated: {
          posture_score: 82.4,
          overall_risk_score: 17.6,
          open_findings: 290,
          critical_findings: 18,
          encryption_coverage_pct: 100.0,
          mfa_coverage_pct: 100.0,
        },
        posture_gain: 21.3,
        affected_resources: 142,
        estimated_effort_hours: 118.5,
        controls_applied: ["Enforce Encryption at Rest & Transit"],
        non_mutating_notice: "Simulated in memory without modifying the stored dataset.",
      };
    } else if (
      url.includes("/overview") &&
      !url.includes("/iam/") &&
      !url.includes("/compliance/") &&
      !url.includes("/privacy/") &&
      !url.includes("/analytics/")
    ) {
      body = {
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        scenario_seed: 42,
        environment_filter: "all",
        provider_filter: "all",
        posture_score: 61.1,
        overall_risk_score: 38.9,
        posture_delta_30d: 3.2,
        total_resources: 540,
        policy_compliance_pct: 76.7,
        encryption_coverage_pct: 75.3,
        mfa_coverage_pct: 91.5,
        resolved_findings: 125,
        unknown_evaluations: 80,
        aggregation_method: "dominant_bounded_residual",
        missing_data_strategy: "conservative_midpoint",
        severity_counts: { critical: 89, high: 247, medium: 122, low: 45, total_open: 503 },
        provider_summaries: [
          { provider: "aws", resource_count: 212, open_findings: 180, avg_risk_score: 39.2 },
          { provider: "azure", resource_count: 177, open_findings: 170, avg_risk_score: 38.4 },
          { provider: "gcp", resource_count: 151, open_findings: 153, avg_risk_score: 39.0 },
        ],
        history: [
          { date: "Nov 16", posture_score: 57.9, overall_risk_score: 42.1, compliance_pct: 71.0, open_critical: 95 },
          { date: "Dec 15", posture_score: 61.1, overall_risk_score: 38.9, compliance_pct: 76.7, open_critical: 89 },
        ],
        priority_findings: [
          {
            id: 1,
            policy_code: "OBS-ENC-001",
            title: "Storage, database, and backup encryption at rest required",
            category: "encryption",
            severity: "critical",
            status: "open",
            risk_score: 88.4,
            risk_tier: "critical",
            effort_hours: 3.0,
            resource_uid: "aws-stor-ent-0001",
            resource_name: "vault-bucket-prod-001",
            resource_type: "storage_bucket",
            provider: "aws",
            region: "us-east-1",
            environment: "prod",
            owner: "platform-security@synth.obscura",
            business_criticality: "critical",
            data_sensitivity: "restricted",
            exposure_level: "public",
            remediation_guidance: "Enable KMS-managed AES-256 encryption at rest.",
            notes: "Control disabled.",
            factor_breakdown: {
              severity: { raw: 96, weight: 0.3, weighted: 28.8 },
              business_criticality: { raw: 95, weight: 0.25, weighted: 23.75 },
              data_sensitivity: { raw: 95, weight: 0.2, weighted: 19.0 },
              exposure: { raw: 95, weight: 0.15, weighted: 14.25 },
              control_gap: { raw: 50, weight: 0.1, weighted: 5.0 },
              missing_data_applied: false,
            },
          },
        ],
        simulated_disclaimer: "Simulated multi-cloud dataset.",
      };
    } else if (url.includes("/inventory/aws-stor-ent-0001")) {
      body = {
        scenario_slug: "enterprise",
        resource: {
          id: 1,
          resource_uid: "aws-stor-ent-0001",
          name: "vault-bucket-prod-001",
          provider: "aws",
          resource_type: "storage_bucket",
          region: "us-east-1",
          environment: "prod",
          owner: "platform-security@synth.obscura",
          business_criticality: "critical",
          data_sensitivity: "restricted",
          exposure_level: "public",
          encryption_at_rest: false,
          encryption_in_transit: true,
          logging_enabled: true,
          backup_enabled: true,
          retention_days: 180,
          data_classified: true,
          risk_score: 88.4,
          risk_tier: "critical",
          posture_score: 11.6,
          open_findings_count: 1,
          passing_policies_count: 5,
          failing_policies_count: 1,
          unknown_policies_count: 0,
          created_at: "2026-10-01T12:00:00Z",
        },
        attributes: { synthetic: true },
        aggregation_method: "dominant_bounded_residual",
        residual_alpha: 0.15,
        missing_data_strategy: "conservative_midpoint",
        applicable_policies: [
          {
            policy_code: "OBS-ENC-001",
            title: "Storage, database, and backup encryption at rest required",
            category: "encryption",
            severity: "critical",
            outcome: "fail",
            expected_state: { attribute: "encryption_at_rest", operator: "equals", value: true },
            actual_state: { encryption_at_rest: false },
            reason: "Fail: encryption_at_rest is false.",
            remediation_guidance: "Enable KMS encryption.",
            control_refs: [{ framework: "NIST CSF 2.0", concept: "PR.DS" }],
          },
        ],
        findings: [
          {
            id: 1,
            finding_uid: "FND-00001",
            policy_code: "OBS-ENC-001",
            title: "Storage, database, and backup encryption at rest required",
            category: "encryption",
            severity: "critical",
            status: "open",
            risk_score: 88.4,
            risk_tier: "critical",
            effort_hours: 3.0,
            detected_at: "2026-12-15T12:00:00Z",
            remediation_guidance: "Enable KMS encryption.",
            factor_breakdown: {
              severity: { raw: 96, weight: 0.3, weighted: 28.8 },
              business_criticality: { raw: 95, weight: 0.25, weighted: 23.75 },
              data_sensitivity: { raw: 95, weight: 0.2, weighted: 19.0 },
              exposure: { raw: 95, weight: 0.15, weighted: 14.25 },
              control_gap: { raw: 50, weight: 0.1, weighted: 5.0 },
            },
            why_this_score:
              "Primary score drivers are finding severity (+28.8 pts) and business criticality (+23.8 pts).",
          },
        ],
      };
    } else if (url.includes("/inventory")) {
      body = {
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        items: [
          {
            id: 1,
            resource_uid: "aws-stor-ent-0001",
            name: "vault-bucket-prod-001",
            provider: "aws",
            resource_type: "storage_bucket",
            region: "us-east-1",
            environment: "prod",
            owner: "platform-security@synth.obscura",
            business_criticality: "critical",
            data_sensitivity: "restricted",
            exposure_level: "public",
            encryption_at_rest: false,
            encryption_in_transit: true,
            logging_enabled: true,
            backup_enabled: true,
            retention_days: 180,
            data_classified: true,
            risk_score: 88.4,
            risk_tier: "critical",
            posture_score: 11.6,
            open_findings_count: 1,
            passing_policies_count: 5,
            failing_policies_count: 1,
            unknown_policies_count: 0,
            created_at: "2026-10-01T12:00:00Z",
          },
        ],
        total: 540,
        page: 1,
        page_size: 20,
        total_pages: 27,
        summary: {
          total_matching: 540,
          critical_risk_count: 42,
          high_risk_count: 110,
          unencrypted_count: 74,
          unassigned_owner_count: 48,
        },
      };
    } else if (url.includes("/findings")) {
      body = {
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        items: [
          {
            id: 1,
            finding_uid: "FND-00001",
            policy_code: "OBS-ENC-001",
            title: "Storage, database, and backup encryption at rest required",
            category: "encryption",
            severity: "critical",
            status: "open",
            outcome: "fail",
            risk_score: 88.4,
            risk_tier: "critical",
            effort_hours: 3.0,
            detected_at: "2026-12-15T12:00:00Z",
            resource_uid: "aws-stor-ent-0001",
            resource_name: "vault-bucket-prod-001",
            resource_type: "storage_bucket",
            provider: "aws",
            region: "us-east-1",
            environment: "prod",
            owner: "platform-security@synth.obscura",
            business_criticality: "critical",
            data_sensitivity: "restricted",
            exposure_level: "public",
            remediation_guidance: "Enable KMS-managed AES-256 encryption at rest.",
            expected_state: { attribute: "encryption_at_rest", operator: "equals", value: true },
            actual_state: { encryption_at_rest: false },
            evaluation_reason: "Fail: encryption_at_rest is false.",
            control_refs: [{ framework: "NIST CSF 2.0", concept: "PR.DS" }],
            factor_breakdown: {
              severity: { raw: 96, weight: 0.3, weighted: 28.8 },
              business_criticality: { raw: 95, weight: 0.25, weighted: 23.75 },
              data_sensitivity: { raw: 95, weight: 0.2, weighted: 19.0 },
              exposure: { raw: 95, weight: 0.15, weighted: 14.25 },
              control_gap: { raw: 50, weight: 0.1, weighted: 5.0 },
            },
            why_this_score:
              "Primary score drivers are finding severity (+28.8 pts) and business criticality (+23.8 pts).",
          },
        ],
        total: 503,
        page: 1,
        page_size: 20,
        total_pages: 26,
        severity_counts: { critical: 89, high: 247, medium: 122, low: 45, total: 503 },
        category_counts: [{ category: "encryption", count: 95 }],
      };
    } else if (url.endsWith("/auth/me")) {
      body = {
        username: "demo-viewer",
        email: "viewer@obscura.local",
        full_name: "Read-Only Demo Visitor",
        role: "viewer",
        is_demo_readonly: true,
      };
    } else if (url.endsWith("/scenarios")) {
      body = [
        {
          id: 1,
          slug: "startup",
          name: "Small Startup",
          description: "Synthetic startup.",
          seed: 101,
          target_resource_count: 300,
          is_active: false,
          is_seeded: true,
          created_at: "2026-12-15T12:00:00Z",
        },
        {
          id: 4,
          slug: "enterprise",
          name: "Enterprise Multi-Cloud Environment",
          description: "Synthetic global enterprise.",
          seed: 42,
          target_resource_count: 540,
          is_active: true,
          is_seeded: true,
          created_at: "2026-12-15T12:00:00Z",
        },
      ];
    } else if (url.includes("/iam/zero-trust/evaluate")) {
      body = {
        decision: "deny",
        decision_label: "Deny",
        contextual_risk_score: 78.0,
        identity_name: "user-id-prod-001",
        identity_role: "CloudReadOnly",
        resource_name: "vault-bucket-prod-001",
        resource_sensitivity: "restricted",
        resource_environment: "prod",
        policy_checks: [
          {
            rule_id: "ZT-03",
            rule_name: "Endpoint Device Compliance",
            outcome: "block",
            explanation: "Non-compliant endpoint blocked.",
          },
        ],
        summary: "Access denied by Endpoint Device Compliance.",
        educational_disclaimer: "Educational Zero-Trust PDP simulation.",
      };
    } else if (url.includes("/iam/simulate-improvements")) {
      body = {
        scenario_slug: "enterprise",
        current: {
          mfa_adoption_pct: 78.5,
          pending_access_reviews: 22,
          least_privilege_compliance_pct: 74.0,
          dormant_active_risk_count: 14,
          over_privileged_accounts: 19,
          iam_governance_score: 79.2,
        },
        simulated: {
          mfa_adoption_pct: 100.0,
          pending_access_reviews: 0,
          least_privilege_compliance_pct: 100.0,
          dormant_active_risk_count: 0,
          over_privileged_accounts: 0,
          iam_governance_score: 100.0,
        },
        governance_score_delta: 20.8,
        affected_identities: 44,
        estimated_effort_hours: 31.4,
        actions_applied: ["Enable MFA across fictional human accounts"],
        reversible_notice: "Reversible in-memory simulation.",
      };
    } else if (url.includes("/iam/matrix")) {
      body = {
        scenario_slug: "enterprise",
        categories: [
          { key: "compute", label: "Compute / VMs" },
          { key: "storage", label: "Storage Buckets" },
        ],
        rows: [
          {
            role: "CloudReadOnly",
            department: "FinOps & Operations",
            identity_count: 18,
            over_entitled_identities: 2,
            cells: [
              {
                category_key: "compute",
                category_label: "Compute / VMs",
                assigned_level: "read",
                required_level: "read",
                over_privileged: false,
                affected_identities: 18,
                tooltip: "Aligned with least privilege.",
              },
              {
                category_key: "storage",
                category_label: "Storage Buckets",
                assigned_level: "admin",
                required_level: "read",
                over_privileged: true,
                affected_identities: 2,
                tooltip: "Exceeds requirement.",
              },
            ],
          },
        ],
      };
    } else if (url.includes("/iam/overview")) {
      body = {
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        metrics: {
          total_identities: 129,
          active_accounts: 104,
          inactive_accounts: 25,
          mfa_adoption_pct: 79.4,
          privileged_accounts: 52,
          service_identities: 54,
          pending_access_reviews: 34,
          least_privilege_compliance_pct: 76.7,
        },
        role_distribution: [
          { role: "PlatformEngineer", count: 24, privileged: true, over_entitled_count: 5 },
          { role: "CloudReadOnly", count: 22, privileged: false, over_entitled_count: 2 },
        ],
        items: [
          {
            id: 1,
            identity_uid: "iam-aws-iden-ent-0001",
            name: "user-id-prod-001",
            department: "FinOps & Operations",
            identity_type: "user",
            provider: "aws",
            environment: "prod",
            assigned_role: "CloudReadOnly",
            roles: ["CloudReadOnly"],
            permissions: ["cloud:read", "iam:admin:*"],
            unnecessary_permissions: ["iam:admin:*"],
            mfa_enabled: false,
            status: "active",
            is_privileged: true,
            review_overdue: true,
            governance_status: "non_compliant",
            created_at: "2026-06-01T12:00:00Z",
            last_activity_at: "2026-12-10T12:00:00Z",
            last_access_review_at: null,
            linked_resource_uid: "aws-iden-ent-0001",
            review_history: [
              {
                review_date: "Pending",
                reviewer: "Unassigned",
                outcome: "Overdue",
                notes: "No documented access review.",
              },
            ],
          },
        ],
        total: 129,
        page: 1,
        page_size: 15,
        total_pages: 9,
      };
    } else if (url.includes("/simulator/run")) {
      body = {
        scenario_slug: "enterprise",
        seed: 42,
        controls: {
          encryption_target_pct: 92,
          mfa_target_pct: 96,
          backup_target_pct: 88,
          logging_target_pct: 88,
          data_classification_target_pct: 90,
          ownership_target_pct: 95,
          complete_access_reviews: true,
          reduce_unnecessary_permissions: true,
          deactivate_inactive_accounts: true,
        },
        current: {
          posture_score: 61.1,
          overall_risk_score: 38.9,
          critical_findings: 89,
          high_findings: 247,
          medium_findings: 122,
          low_findings: 45,
          total_open_findings: 503,
          policy_compliance_pct: 76.7,
          encryption_coverage_pct: 75.3,
          mfa_adoption_pct: 85.5,
          backup_coverage_pct: 74.0,
          logging_coverage_pct: 76.0,
          data_classification_pct: 80.0,
          ownership_coverage_pct: 90.0,
          risk_distribution: { critical: 56, high: 162, medium: 98, low: 224 },
        },
        simulated: {
          posture_score: 86.4,
          overall_risk_score: 13.6,
          critical_findings: 14,
          high_findings: 58,
          medium_findings: 30,
          low_findings: 11,
          total_open_findings: 113,
          policy_compliance_pct: 93.8,
          encryption_coverage_pct: 92.3,
          mfa_adoption_pct: 96.1,
          backup_coverage_pct: 88.4,
          logging_coverage_pct: 88.2,
          data_classification_pct: 90.2,
          ownership_coverage_pct: 95.1,
          risk_distribution: { critical: 8, high: 41, medium: 52, low: 439 },
        },
        deltas: {
          posture_score: 25.3,
          overall_risk_score: -25.3,
          critical_findings: -75,
          high_findings: -189,
          policy_compliance_pct: 17.1,
          encryption_coverage_pct: 17.0,
          mfa_adoption_pct: 10.6,
        },
        affected_resources: 214,
        estimated_effort_hours: 312.5,
        estimated_cost_cad: 45312.5,
        resource_breakdown: [],
        conflicts: [],
        execution_time_ms: 42.1,
        simulated_disclaimer: "Simulated What-If projection.",
      };
    } else if (url.includes("/simulator/presets")) {
      body = [
        {
          key: "minimum_investment",
          name: "Minimum Investment",
          slot: "baseline",
          description: "Foundational hygiene.",
          controls: {
            encryption_target_pct: null,
            mfa_target_pct: 92,
            backup_target_pct: null,
            logging_target_pct: null,
            data_classification_target_pct: null,
            ownership_target_pct: 92,
            complete_access_reviews: true,
            reduce_unnecessary_permissions: false,
            deactivate_inactive_accounts: true,
          },
          summary: {
            baseline_posture: 61.1,
            projected_posture: 66.8,
            posture_gain: 5.7,
            critical_before: 89,
            critical_after: 74,
            affected_resources: 65,
            estimated_effort_hours: 84,
            estimated_cost_cad: 12180,
          },
        },
      ];
    } else if (url.includes("/simulator/optimize")) {
      body = {
        scenario_slug: "enterprise",
        seed: 42,
        budget_cad: 15000,
        max_hours: 120,
        hourly_rate_cad: 145,
        baseline_posture_score: 61.1,
        baseline_open_findings: 503,
        baseline_critical_findings: 89,
        strategies: [
          {
            strategy: "severity_first",
            name: "Severity-First Prioritization",
            description: "Traditional severity triage.",
            time_complexity: "O(n log n)",
            space_complexity: "O(n)",
            assumptions: ["Equal urgency within severity."],
            limitations: ["Ignores effort."],
            baseline_posture_score: 61.1,
            projected_posture_score: 68.5,
            total_risk_reduction: 1420.5,
            posture_gain: 7.4,
            remaining_critical_findings: 55,
            critical_findings_resolved: 34,
            total_findings_resolved: 34,
            resources_improved: 30,
            budget_consumed_cad: 14935,
            remaining_budget_cad: 65,
            engineering_hours_used: 103,
            remaining_hours: 17,
            efficiency_per_1k_cad: 95.1,
            efficiency_per_hour: 13.8,
            execution_time_ms: 4.2,
            budget_by_category: { encryption: 8700, least_privilege: 6235 },
            selected_actions: [],
          },
          {
            strategy: "knapsack_01",
            name: "0/1 Knapsack Optimization",
            description: "Exact DP optimization.",
            time_complexity: "O(n · C)",
            space_complexity: "O(n · C)",
            assumptions: ["Disjoint resource bundles."],
            limitations: ["Discretized capacity."],
            baseline_posture_score: 61.1,
            projected_posture_score: 73.2,
            total_risk_reduction: 2380.0,
            posture_gain: 12.1,
            remaining_critical_findings: 61,
            critical_findings_resolved: 28,
            total_findings_resolved: 54,
            resources_improved: 54,
            budget_consumed_cad: 14935,
            remaining_budget_cad: 65,
            engineering_hours_used: 103,
            remaining_hours: 17,
            efficiency_per_1k_cad: 159.4,
            efficiency_per_hour: 23.1,
            execution_time_ms: 9.8,
            budget_by_category: { encryption: 6000, mfa: 4500 },
            selected_actions: [],
          },
        ],
        investment_curve: [
          { budget_pct: 0, budget_cad: 0, severity_first: 0, context_aware: 0, risk_per_effort: 0, knapsack_01: 0 },
          { budget_pct: 100, budget_cad: 15000, severity_first: 1420.5, context_aware: 1650.0, risk_per_effort: 2290.0, knapsack_01: 2380.0 },
        ],
        neutral_analysis: {
          highest_total_risk_reduction: { strategy: "0/1 Knapsack Optimization", value: 2380.0 },
          highest_budget_efficiency: { strategy: "0/1 Knapsack Optimization", value: 159.4 },
          fewest_remaining_critical: { strategy: "Severity-First Prioritization", value: 55 },
          trade_offs: "Each strategy optimizes a distinct objective.",
          remaining_uncertainty: "Effort estimates are simulated.",
        },
        simulated_disclaimer: "Simulated prioritization analysis.",
      };
    } else if (url.includes("/compliance/overview")) {
      body = {
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        seed: 42,
        disclaimer: "Educational control coverage — NOT a formal compliance audit.",
        selected_framework: "nist_csf_2",
        frameworks: [
          {
            slug: "nist_csf_2",
            name: "NIST Cybersecurity Framework 2.0",
            short_name: "NIST CSF 2.0",
            authority: "NIST CSWP 29",
            source_url: "https://www.nist.gov/cyberframework",
            scope_note: "Selected governance and security categories.",
            coverage_pct: 78.4,
            total_controls: 7,
            passed_controls: 2,
            failed_controls: 5,
            unknown_controls: 0,
            not_applicable_controls: 0,
            historical_trend: [{ date: "2026-12-15", coverage_pct: 78.4 }],
          },
        ],
        controls: [
          {
            framework: "nist_csf_2",
            framework_name: "NIST CSF 2.0",
            concept_ref: "PR.DS",
            title: "Data Security (At Rest, In Transit & Keys)",
            category: "encryption",
            description: "Protect confidentiality and integrity.",
            source_url: "https://www.nist.gov/cyberframework",
            mapped_policy_codes: ["OBS-ENC-001"],
            status: "failed",
            coverage_pct: 75.3,
            counts: { passed: 90, failed: 30, unknown: 0, not_applicable: 0, applicable_total: 120 },
            affected_resource_count: 30,
            affected_resources: [],
            supporting_evidence: [],
            recommendation: "Enable KMS encryption at rest.",
          },
        ],
        all_controls: [],
        cross_framework_matrix: [
          {
            category: "encryption",
            category_label: "Encryption",
            frameworks_supported_count: 6,
            frameworks: {
              nist_csf_2: [{ concept_ref: "PR.DS", title: "Data Security", status: "failed", coverage_pct: 75.3, source_url: "https://www.nist.gov/cyberframework" }],
            },
            related_policies: ["OBS-ENC-001"],
            affected_resources: 30,
            recommended_action: "Enable KMS encryption at rest.",
          },
        ],
      };
    } else if (url.includes("/privacy/overview")) {
      body = {
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        seed: 42,
        synthetic_notice: "100% Synthetic Personal Information.",
        summary: {
          total_pii_assets: 18,
          total_synthetic_records: 482000,
          encryption_at_rest_pct: 83.3,
          encryption_in_transit_pct: 88.9,
          retention_compliance_pct: 77.8,
          minimization_compliance_pct: 83.3,
          ownership_coverage_pct: 94.4,
          protection_transform_pct: 61.1,
        },
        sensitivity_breakdown: { restricted: 10, confidential: 8 },
        pia_breakdown: { approved: 12, pending: 6 },
        geographic_distribution: [
          { geo_region: "Canada (Central)", asset_count: 8, synthetic_records: 210000, unencrypted_assets: 1, retention_violations: 1 },
        ],
        privacy_indicators: [
          { key: "unencrypted_pii", label: "Unencrypted PII Stores", count: 3, severity: "critical" },
        ],
        inventory: [],
      };
    } else if (url.includes("/privacy/lab/transform")) {
      body = {
        technique: "k_anonymity",
        dataset_size: 200,
        seed: 42,
        processing_time_ms: 4.1,
        information_loss_pct: 36.2,
        data_utility_pct: 63.8,
        explanation: "k-Anonymity (k=5) generalizes quasi-identifiers.",
        anonymity_warning: "LIMITATION: Does not prevent homogeneity attacks.",
        original_sample: [
          { customer_id: "CUST-0001", full_name: "Amina Patel", email: "a@example.invalid", age: 34, postal_code: "M5V 2B4", province: "ON", income_cad: 92000 },
        ],
        transformed_sample: [
          { customer_id: "SUPPRESSED", full_name: "[REMOVED]", email: "[REMOVED]", age: "30-39", postal_code: "M5V ***", province: "ON", income_cad: 92000 },
        ],
        details: {
          k_anonymity: {
            k_requested: 5,
            k_achieved: 5,
            k_satisfied: true,
            generalization_levels: { age_level: 2, postal_level: 1, province_level: 0 },
            equivalence_class_count: 14,
            min_class_size: 5,
            max_class_size: 22,
            avg_class_size: 13.8,
            suppressed_records: 6,
            suppressed_pct: 3.0,
            homogeneous_sensitive_classes: 0,
            information_loss_pct: 36.2,
            data_utility_pct: 63.8,
            aggregate_query_accuracy_pct: 97.4,
            class_size_distribution: [{ bucket: "5-9", classes: 6 }],
            processing_time_ms: 4.1,
            limitations: ["Homogeneity attack risk."],
          },
        },
      };
    } else if (url.includes("/reports/catalog")) {
      body = [
        {
          report_type: "executive_summary",
          title: "Executive Security Summary",
          subtitle: "Multi-Cloud Security Posture",
          category: "Executive",
          description: "Board-ready summary.",
        },
      ];
    } else if (url.includes("/reports/preview")) {
      body = {
        report_type: "executive_summary",
        title: "Executive Security Summary",
        subtitle: "Multi-Cloud Security Posture",
        category: "Executive",
        generated_at: "2026-12-15T16:00:00Z",
        scenario_slug: "enterprise",
        scenario_name: "Enterprise Multi-Cloud Environment",
        seed: 42,
        kpis: [{ label: "Security Posture", value: "61.1 / 100" }],
        executive_summary: "Simulated summary of 540 assets.",
        chart_title: "Open Findings by Severity",
        chart_data: [{ label: "Critical", value: 89 }],
        table_headers: ["Finding", "Resource"],
        table_rows: [["FND-00001", "aws-s3-prod-001"]],
        recommendations: ["Enable KMS encryption."],
        methodology: "5-factor explainable model.",
        limitations: "Simulated dataset.",
        disclaimer: "SIMULATED ENVIRONMENT DISCLAIMER.",
      };
    } else if (url.includes("/research/metadata")) {
      body = {
        research_question:
          "How effectively does context-aware cloud security risk prioritization perform compared with traditional severity-based prioritization under constrained remediation budgets?",
        primary_metric: {
          key: "independent_impact_reduction",
          name: "Independent Synthetic Impact Reduction (ISIR)",
          rationale: "Non-circular evaluation metric.",
        },
        objectives: ["Evaluate 5 strategies."],
        null_hypothesis: "H0: No paired difference.",
        alternative_hypothesis: "H1: Significant paired difference.",
        variables: { independent: ["Algorithm"], dependent: ["ISIR"], controlled: ["Seed"] },
        independent_impact_model: { formula: "Impact(r) = ProdTier * deg", assumptions: ["Synthetic."] },
        limitations: ["Synthetic dataset."],
        algorithms: [
          {
            key: "severity_first",
            code: "Algorithm A",
            name: "Severity-First Prioritization",
            color: "#9F1D35",
            formulation: "Sort by severity.",
            pseudocode: "sort(bundles)",
            time_complexity: "O(n log n)",
            space_complexity: "O(n)",
            assumptions: ["Uniform severity."],
            advantages: ["Simple."],
            limitations: ["Ignores effort."],
          },
        ],
        options: {
          scenarios: ["startup", "enterprise"],
          dataset_sizes: [100, 300, 500, 1000],
          fixed_budgets_cad: [1000, 5000, 10000],
          normalized_budgets_pct: [10, 25, 50, 75],
        },
        environment: { python_version: "3.12.16", scipy_version: "1.18.1" },
      };
    } else if (url.includes("/research/runs")) {
      body = [];
    } else if (url.includes("/simulator/scenarios")) {
      body = [];
    } else if (url.includes("/audit-logs")) {
      body = { items: [], total: 0, limit: 50, offset: 0, category_counts: {} };
    }

    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

describe("OBSCURA Phase 3 — Overview, Cloud Inventory & Security Findings", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.pushState({}, "", "/");
    mockApiFetch();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders editorial overview and navigates into Cloud Inventory with Resource Detail side panel", async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<App queryClient={qc} />);

    expect(NAV_ITEMS).toHaveLength(14);
    expect(screen.getAllByText("OBSCURA").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("SS")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("540")).toBeInTheDocument();
    });

    // Click Inventory nav link
    await user.click(screen.getByRole("link", { name: "Inventory" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Cloud Inventory" })).toBeInTheDocument();
      expect(screen.getByText("vault-bucket-prod-001")).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /export csv/i })).toBeInTheDocument();

    // Click resource row to open detailed side panel
    await user.click(screen.getByText("vault-bucket-prod-001"));
    await waitFor(() => {
      expect(screen.getByText("Resource Security Posture")).toBeInTheDocument();
      expect(screen.getByText("Applicable Policies (1)")).toBeInTheDocument();
    });
  });

  it("renders Security Findings with Expected vs Actual and Why This Score explanation", async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<App queryClient={qc} />);

    await user.click(screen.getByRole("link", { name: "Findings" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Security Findings" })).toBeInTheDocument();
      expect(screen.getByText("FND-00001")).toBeInTheDocument();
    });

    // Expand finding row
    await user.click(screen.getByText("Storage, database, and backup encryption at rest required"));
    await waitFor(() => {
      expect(screen.getByText("Expected Configuration")).toBeInTheDocument();
      expect(screen.getByText("Actual Simulated State")).toBeInTheDocument();
    });

    // Click "Why this score?" button
    await user.click(screen.getByRole("button", { name: /why this score/i }));
    expect(screen.getByText("Plain-Language Explanation")).toBeInTheDocument();
    expect(
      screen.getByText(/Primary score drivers are finding severity/i),
    ).toBeInTheDocument();
  });

  it("renders IAM Governance Dashboard, Role-Permission Matrix, and Zero-Trust Simulator", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/identity-access");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<App queryClient={qc} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Identity & Access" })).toBeInTheDocument();
      expect(screen.getByText("user-id-prod-001")).toBeInTheDocument();
    });

    // Switch to Role-Permission Matrix tab
    await user.click(screen.getByRole("tab", { name: /role-permission matrix/i }));
    await waitFor(() => {
      expect(screen.getByText("Interactive Role-Permission Matrix")).toBeInTheDocument();
    });

    // Switch to Zero-Trust Policy Simulator tab & run evaluation
    await user.click(screen.getByRole("tab", { name: /zero-trust policy simulator/i }));
    await user.click(screen.getByRole("button", { name: /evaluate access decision/i }));
    await waitFor(() => {
      expect(screen.getByText("Deny")).toBeInTheDocument();
      expect(screen.getByText("Endpoint Device Compliance")).toBeInTheDocument();
    });
  });

  it("renders What-If Risk Simulator and Budget Optimizer strategy comparison", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/risk-simulator");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<App queryClient={qc} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Risk Simulator" })).toBeInTheDocument();
      expect(screen.getByText("Minimum Investment")).toBeInTheDocument();
    });
    expect(screen.getByText("+25.3 pts")).toBeInTheDocument();

    // Switch to Budget Optimizer tab
    await user.click(
      screen.getByRole("tab", { name: /budget optimizer & strategy comparison/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "0/1 Knapsack Optimization" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Why This Recommendation? — Neutral Strategy Analysis"),
      ).toBeInTheDocument();
    });
  });

  it("renders Compliance Assessment and Cross-Framework Control Mapping Matrix", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/compliance");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<App queryClient={qc} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Compliance" })).toBeInTheDocument();
      expect(screen.getByText("PR.DS")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("tab", { name: /cross-framework matrix/i }));
    await waitFor(() => {
      expect(
        screen.getByText("Interactive Cross-Framework Control Mapping Matrix"),
      ).toBeInTheDocument();
    });
  });

  it("renders Privacy & Data Protection inventory and Interactive Data Privacy Lab", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/privacy");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<App queryClient={qc} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Privacy & Data Protection" })).toBeInTheDocument();
      expect(screen.getByText("482,000 fictional records")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("tab", { name: /interactive privacy lab/i }));
    await waitFor(() => {
      expect(screen.getByText("k-Anonymity Equivalence Class Verification")).toBeInTheDocument();
    });
  });

  it("renders Security Reports catalog and print-friendly Report Preview", async () => {
    window.history.pushState({}, "", "/reports");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<App queryClient={qc} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Reports" })).toBeInTheDocument();
      expect(screen.getByText("Simulated summary of 540 assets.")).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /download pdf report/i })).toBeInTheDocument();
  });

  it("renders Research Lab configuration, methodology, and sensitivity tabs", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/research-lab");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<App queryClient={qc} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Research Lab" })).toBeInTheDocument();
      expect(screen.getByText("Experiment Configuration")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("tab", { name: /methodology/i }));
    await waitFor(() => {
      expect(screen.getByText("Hypotheses & Primary Evaluation Metric")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("tab", { name: /sensitivity analysis/i }));
    await waitFor(() => {
      expect(screen.getByText("Weight Sum: 100%")).toBeInTheDocument();
    });
  });
});
