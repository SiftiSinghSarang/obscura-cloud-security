export interface HealthResponse {
  status: "ok" | "degraded";
  application: string;
  tagline: string;
  version: string;
  environment: string;
  database_dialect: string;
  database_connected: boolean;
  simulated_environment_notice: string;
  timestamp: string;
}

export interface Principal {
  username: string;
  email: string;
  full_name: string;
  role: "viewer" | "analyst" | "admin";
  is_demo_readonly: boolean;
}

export interface LoginResponse {
  access_token: string;
  token_type: "bearer";
  principal: Principal;
}

export interface ScenarioItem {
  id: number;
  slug: string;
  name: string;
  description: string;
  seed: number;
  target_resource_count: number;
  is_active: boolean;
  is_seeded: boolean;
  created_at: string;
}

export type MissingDataStrategy =
  | "conservative_midpoint"
  | "penalize_unknown"
  | "exclude_and_flag";

export type AggregationMethod =
  | "dominant_bounded_residual"
  | "probabilistic_union";

export interface RiskModelConfig {
  id: number;
  name: string;
  w_severity: number;
  w_criticality: number;
  w_sensitivity: number;
  w_exposure: number;
  w_control_gap: number;
  missing_data_strategy: MissingDataStrategy;
  aggregation_method: AggregationMethod;
  residual_alpha: number;
  is_active: boolean;
  updated_by: string;
  updated_at: string;
  methodology_disclaimer: string;
}

export interface RiskModelUpdatePayload {
  w_severity: number;
  w_criticality: number;
  w_sensitivity: number;
  w_exposure: number;
  w_control_gap: number;
  missing_data_strategy: MissingDataStrategy;
  aggregation_method: AggregationMethod;
  residual_alpha: number;
}

export interface AuditLogItem {
  id: number;
  actor_username: string;
  actor_role: string;
  event_type: string;
  category?: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  details_json: Record<string, unknown>;
  created_at: string;
}

export interface AuditLogListResponse {
  items: AuditLogItem[];
  total: number;
  limit: number;
  offset: number;
  category_counts?: Record<string, number>;
}

export interface FactorScore {
  raw: number | null;
  weight: number;
  weighted: number;
  missing?: boolean;
}

export interface FactorBreakdown {
  severity?: FactorScore;
  business_criticality?: FactorScore;
  data_sensitivity?: FactorScore;
  exposure?: FactorScore;
  control_gap?: FactorScore;
  missing_data_applied?: boolean;
  missing_data_strategy?: string;
  formula?: string;
  disclaimer?: string;
}

export interface PriorityFindingItem {
  id: number;
  policy_code: string;
  title: string;
  category: string;
  severity: "critical" | "high" | "medium" | "low";
  status: string;
  risk_score: number;
  risk_tier: string;
  effort_hours: number;
  resource_uid: string;
  resource_name: string;
  resource_type: string;
  provider: "aws" | "azure" | "gcp";
  region: string;
  environment: "prod" | "test" | "dev";
  owner: string | null;
  business_criticality: string;
  data_sensitivity: string;
  exposure_level: string;
  remediation_guidance: string;
  notes: string | null;
  factor_breakdown: FactorBreakdown;
}

export interface OverviewResponse {
  scenario_slug: string;
  scenario_name: string;
  scenario_seed: number;
  environment_filter: string;
  provider_filter: string;
  posture_score: number;
  overall_risk_score: number;
  posture_delta_30d: number;
  total_resources: number;
  policy_compliance_pct: number;
  encryption_coverage_pct: number;
  mfa_coverage_pct: number;
  resolved_findings: number;
  unknown_evaluations: number;
  aggregation_method: string;
  missing_data_strategy: string;
  severity_counts: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    total_open: number;
  };
  provider_summaries: Array<{
    provider: "aws" | "azure" | "gcp";
    resource_count: number;
    open_findings: number;
    avg_risk_score: number;
  }>;
  history: Array<{
    date: string;
    posture_score: number;
    overall_risk_score: number;
    compliance_pct: number;
    open_critical: number;
  }>;
  priority_findings: PriorityFindingItem[];
  simulated_disclaimer: string;
}

export interface QuickSimulationRequest {
  scenario?: string;
  environment: string;
  provider: string;
  enable_encryption: boolean;
  enable_mfa: boolean;
  restrict_public_exposure: boolean;
  enable_logging: boolean;
}

export interface QuickSimulationMetrics {
  posture_score: number;
  overall_risk_score: number;
  open_findings: number;
  critical_findings: number;
  encryption_coverage_pct: number;
  mfa_coverage_pct: number;
}

export interface QuickSimulationResponse {
  scenario_slug: string;
  current: QuickSimulationMetrics;
  simulated: QuickSimulationMetrics;
  posture_gain: number;
  affected_resources: number;
  estimated_effort_hours: number;
  controls_applied: string[];
  non_mutating_notice: string;
}

export interface PolicySummaryItem {
  id: number;
  policy_code: string;
  title: string;
  description: string;
  category: string;
  severity: "critical" | "high" | "medium" | "low";
  applicability: Record<string, unknown>;
  expected_state: Record<string, unknown>;
  remediation_guidance: string;
  effort_hours: number;
  control_refs: Array<{ framework: string; concept: string }>;
  enabled: boolean;
  version: string;
  pass_count: number;
  fail_count: number;
  unknown_count: number;
  not_applicable_count: number;
}

export interface InventoryResourceItem {
  id: number;
  resource_uid: string;
  name: string;
  provider: "aws" | "azure" | "gcp";
  resource_type: string;
  region: string;
  environment: "prod" | "test" | "dev";
  owner: string | null;
  business_criticality: string;
  data_sensitivity: string;
  exposure_level: string;
  encryption_at_rest: boolean | null;
  encryption_in_transit: boolean | null;
  logging_enabled: boolean | null;
  backup_enabled: boolean | null;
  retention_days: number | null;
  data_classified: boolean | null;
  risk_score: number;
  risk_tier: "critical" | "high" | "medium" | "low";
  posture_score: number;
  open_findings_count: number;
  passing_policies_count: number;
  failing_policies_count: number;
  unknown_policies_count: number;
  created_at: string;
}

export interface InventoryListResponse {
  scenario_slug: string;
  scenario_name: string;
  items: InventoryResourceItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  summary: {
    total_matching: number;
    critical_risk_count: number;
    high_risk_count: number;
    unencrypted_count: number;
    unassigned_owner_count: number;
  };
}

export interface ResourceDetailResponse {
  scenario_slug: string;
  resource: InventoryResourceItem;
  attributes: Record<string, unknown>;
  aggregation_method: string;
  residual_alpha: number;
  missing_data_strategy: string;
  applicable_policies: Array<{
    policy_code: string;
    title: string;
    category: string;
    severity: "critical" | "high" | "medium" | "low";
    outcome: "pass" | "fail" | "unknown";
    expected_state: Record<string, unknown>;
    actual_state: Record<string, unknown>;
    reason: string;
    remediation_guidance: string;
    control_refs: Array<{ framework: string; concept: string }>;
  }>;
  findings: Array<{
    id: number;
    finding_uid: string;
    policy_code: string;
    title: string;
    category: string;
    severity: "critical" | "high" | "medium" | "low";
    status: string;
    risk_score: number;
    risk_tier: string;
    effort_hours: number;
    detected_at: string;
    remediation_guidance: string;
    factor_breakdown: FactorBreakdown;
    why_this_score: string;
  }>;
}

export interface FindingManagementItem {
  id: number;
  finding_uid: string;
  policy_code: string;
  title: string;
  category: string;
  severity: "critical" | "high" | "medium" | "low";
  status: string;
  outcome: string;
  risk_score: number;
  risk_tier: string;
  effort_hours: number;
  detected_at: string;
  resource_uid: string;
  resource_name: string;
  resource_type: string;
  provider: "aws" | "azure" | "gcp";
  region: string;
  environment: "prod" | "test" | "dev";
  owner: string | null;
  business_criticality: string;
  data_sensitivity: string;
  exposure_level: string;
  remediation_guidance: string;
  expected_state: Record<string, unknown>;
  actual_state: Record<string, unknown>;
  evaluation_reason: string;
  control_refs: Array<{ framework: string; concept: string }>;
  factor_breakdown: FactorBreakdown;
  why_this_score: string;
}

export interface FindingsListResponse {
  scenario_slug: string;
  scenario_name: string;
  items: FindingManagementItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  severity_counts: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    total: number;
  };
  category_counts: Array<{ category: string; count: number }>;
}

export interface GlobalSearchResponse {
  query: string;
  scenario_slug: string;
  resources: Array<{
    resource_uid: string;
    name: string;
    provider: "aws" | "azure" | "gcp";
    resource_type: string;
    environment: string;
    risk_score: number;
  }>;
  findings: Array<{
    id: number;
    finding_uid: string;
    title: string;
    policy_code: string;
    severity: "critical" | "high" | "medium" | "low";
    risk_score: number;
    resource_uid: string;
  }>;
  policies: Array<{
    policy_code: string;
    title: string;
    category: string;
    severity: "critical" | "high" | "medium" | "low";
  }>;
}

export interface InventoryQueryParams {
  scenario?: string;
  search?: string;
  provider?: string;
  environment?: string;
  resource_type?: string;
  risk_tier?: string;
  data_sensitivity?: string;
  encryption_status?: string;
  owner_status?: string;
  sort_by?: string;
  sort_dir?: string;
  page?: number;
  page_size?: number;
}

export interface FindingsQueryParams {
  scenario?: string;
  search?: string;
  provider?: string;
  environment?: string;
  severity?: string;
  status?: string;
  category?: string;
  resource_uid?: string;
  policy_code?: string;
  sort_by?: string;
  sort_dir?: string;
  page?: number;
  page_size?: number;
}

export interface ProviderHubNodeData {
  id: string;
  provider: "aws" | "azure" | "gcp";
  label: string;
  resource_count: number;
  open_findings: number;
  avg_posture_score: number;
  critical_count: number;
}

export interface GroupClusterNodeData {
  id: string;
  group_key: string;
  provider: "aws" | "azure" | "gcp";
  resource_type: string;
  label: string;
  resource_count: number;
  open_findings: number;
  avg_risk_score: number;
  avg_posture_score: number;
  highest_risk_tier: "critical" | "high" | "medium" | "low";
  expanded: boolean;
  sample_uids: string[];
  spof_count?: number;
  redundant_count?: number;
}

export interface GraphResourceNodeData {
  id: string;
  group_key: string;
  resource_uid: string;
  name: string;
  provider: "aws" | "azure" | "gcp";
  resource_type: string;
  region: string;
  environment: "prod" | "test" | "dev";
  business_criticality: string;
  data_sensitivity: string;
  encryption_at_rest: boolean | null;
  logging_enabled: boolean | null;
  backup_enabled: boolean | null;
  risk_score: number;
  posture_score: number;
  risk_tier: "critical" | "high" | "medium" | "low";
  open_findings_count: number;
  availability_model?: string | null;
  primary_zone?: string | null;
  secondary_zone?: string | null;
  replica_count?: number;
  is_single_point_of_failure?: boolean;
  spof_reason?: string | null;
  backup_location?: string | null;
  measured_availability_pct?: number | null;
}

export interface GraphEdgeData {
  id: string;
  source: string;
  target: string;
  relationship_type: string;
  edge_count: number;
  animated: boolean;
}

export interface InfrastructureGraphResponse {
  scenario_slug: string;
  scenario_name: string;
  scenario_seed: number;
  provider_nodes: ProviderHubNodeData[];
  group_nodes: GroupClusterNodeData[];
  resource_nodes: GraphResourceNodeData[];
  edges: GraphEdgeData[];
  stats: {
    total_scenario_resources: number;
    matching_resources: number;
    visible_nodes: number;
    visible_edges: number;
    total_relationships: number;
    compute_ms: number;
  };
}

export interface RelatedResourceItem {
  resource_uid: string;
  name: string;
  provider: "aws" | "azure" | "gcp";
  resource_type: string;
  environment: string;
  relationship_type: string;
  direction: "incoming" | "outgoing";
  risk_score: number;
  risk_tier: "critical" | "high" | "medium" | "low";
}

export interface InfrastructureResourceExplorerResponse {
  detail: ResourceDetailResponse;
  related_resources: RelatedResourceItem[];
}

export interface IAMIdentityProfile {
  id: number;
  identity_uid: string;
  name: string;
  department: string;
  identity_type: "user" | "service_identity";
  provider: "aws" | "azure" | "gcp";
  environment: "prod" | "test" | "dev";
  assigned_role: string;
  roles: string[];
  permissions: string[];
  unnecessary_permissions: string[];
  mfa_enabled: boolean | null;
  status: string;
  is_privileged: boolean;
  review_overdue: boolean;
  governance_status: "compliant" | "review_required" | "non_compliant";
  created_at: string;
  last_activity_at: string | null;
  last_access_review_at: string | null;
  linked_resource_uid: string | null;
  review_history: Array<{
    review_date: string;
    reviewer: string;
    outcome: string;
    notes: string;
  }>;
}

export interface IAMOverviewResponse {
  scenario_slug: string;
  scenario_name: string;
  metrics: {
    total_identities: number;
    active_accounts: number;
    inactive_accounts: number;
    mfa_adoption_pct: number;
    privileged_accounts: number;
    service_identities: number;
    pending_access_reviews: number;
    least_privilege_compliance_pct: number;
  };
  role_distribution: Array<{
    role: string;
    count: number;
    privileged: boolean;
    over_entitled_count: number;
  }>;
  items: IAMIdentityProfile[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export type MatrixAccessLevel = "none" | "read" | "write" | "admin";

export interface RolePermissionMatrixResponse {
  scenario_slug: string;
  categories: Array<{ key: string; label: string }>;
  rows: Array<{
    role: string;
    department: string;
    identity_count: number;
    over_entitled_identities: number;
    cells: Array<{
      category_key: string;
      category_label: string;
      assigned_level: MatrixAccessLevel;
      required_level: MatrixAccessLevel;
      over_privileged: boolean;
      affected_identities: number;
      tooltip: string;
    }>;
  }>;
}

export interface ZeroTrustRequest {
  scenario?: string;
  identity_uid: string;
  resource_uid: string;
  device_compliance: "compliant" | "non_compliant" | "unmanaged";
  mfa_verified: boolean;
  location_trust: "corporate_trusted" | "known_remote" | "untrusted_external";
  requested_access: "read" | "write" | "admin";
  access_time: "business_hours" | "after_hours" | "maintenance_window";
}

export interface ZeroTrustResponse {
  decision: "allow" | "require_additional_verification" | "deny";
  decision_label: string;
  contextual_risk_score: number;
  identity_name: string;
  identity_role: string;
  resource_name: string;
  resource_sensitivity: string;
  resource_environment: string;
  policy_checks: Array<{
    rule_id: string;
    rule_name: string;
    outcome: "pass" | "step_up" | "block";
    explanation: string;
  }>;
  summary: string;
  educational_disclaimer: string;
}

export interface IAMImprovementRequest {
  scenario?: string;
  enable_mfa: boolean;
  complete_access_reviews: boolean;
  remove_unnecessary_permissions: boolean;
  deactivate_dormant_accounts: boolean;
}

export interface IAMSimulationMetrics {
  mfa_adoption_pct: number;
  pending_access_reviews: number;
  least_privilege_compliance_pct: number;
  dormant_active_risk_count: number;
  over_privileged_accounts: number;
  iam_governance_score: number;
}

export interface IAMImprovementResponse {
  scenario_slug: string;
  current: IAMSimulationMetrics;
  simulated: IAMSimulationMetrics;
  governance_score_delta: number;
  affected_identities: number;
  estimated_effort_hours: number;
  actions_applied: string[];
  reversible_notice: string;
}

export interface InfrastructureGraphParams {
  scenario?: string;
  provider?: string;
  environment?: string;
  resource_type?: string;
  risk_tier?: string;
  criticality?: string;
  control_coverage?: string;
  search?: string;
  expanded_groups?: string;
  max_per_group?: number;
  include_resilience?: boolean;
}

export interface IAMQueryParams {
  scenario?: string;
  search?: string;
  provider?: string;
  environment?: string;
  identity_type?: string;
  status?: string;
  mfa_status?: string;
  privileged_only?: boolean;
  page?: number;
  page_size?: number;
}

export interface SimulationControlsPayload {
  scenario?: string;
  encryption_target_pct: number | null;
  mfa_target_pct: number | null;
  backup_target_pct: number | null;
  logging_target_pct: number | null;
  data_classification_target_pct: number | null;
  ownership_target_pct: number | null;
  complete_access_reviews: boolean;
  reduce_unnecessary_permissions: boolean;
  deactivate_inactive_accounts: boolean;
  hourly_rate_cad?: number;
}

export interface SimulationPostureMetrics {
  posture_score: number;
  overall_risk_score: number;
  critical_findings: number;
  high_findings: number;
  medium_findings: number;
  low_findings: number;
  total_open_findings: number;
  policy_compliance_pct: number;
  encryption_coverage_pct: number;
  mfa_adoption_pct: number;
  backup_coverage_pct: number;
  logging_coverage_pct: number;
  data_classification_pct: number;
  ownership_coverage_pct: number;
  risk_distribution: {
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
}

export interface SimulationRunResponse {
  scenario_slug: string;
  seed: number;
  controls: SimulationControlsPayload;
  current: SimulationPostureMetrics;
  simulated: SimulationPostureMetrics;
  deltas: {
    posture_score: number;
    overall_risk_score: number;
    critical_findings: number;
    high_findings: number;
    policy_compliance_pct: number;
    encryption_coverage_pct: number;
    mfa_adoption_pct: number;
  };
  affected_resources: number;
  estimated_effort_hours: number;
  estimated_cost_cad: number;
  resource_breakdown: Array<{
    resource_uid: string;
    name: string;
    provider: "aws" | "azure" | "gcp";
    resource_type: string;
    environment: string;
    before_risk: number;
    after_risk: number;
    risk_reduction: number;
    controls_improved: string[];
  }>;
  conflicts: string[];
  execution_time_ms: number;
  simulated_disclaimer: string;
}

export interface SimulationPresetItem {
  key: string;
  name: string;
  slot: string;
  description: string;
  controls: SimulationControlsPayload;
  summary: {
    baseline_posture: number;
    projected_posture: number;
    posture_gain: number;
    critical_before: number;
    critical_after: number;
    affected_resources: number;
    estimated_effort_hours: number;
    estimated_cost_cad: number;
  };
}

export interface OptimizerStrategyOutcome {
  strategy: "severity_first" | "context_aware" | "risk_per_effort" | "knapsack_01";
  name: string;
  description: string;
  time_complexity: string;
  space_complexity: string;
  assumptions: string[];
  limitations: string[];
  baseline_posture_score: number;
  projected_posture_score: number;
  total_risk_reduction: number;
  posture_gain: number;
  remaining_critical_findings: number;
  critical_findings_resolved: number;
  total_findings_resolved: number;
  resources_improved: number;
  budget_consumed_cad: number;
  remaining_budget_cad: number;
  engineering_hours_used: number;
  remaining_hours: number;
  efficiency_per_1k_cad: number;
  efficiency_per_hour: number;
  execution_time_ms: number;
  budget_by_category: Record<string, number>;
  selected_actions: Array<{
    finding_uid: string;
    resource_uid: string;
    resource_name: string;
    provider: "aws" | "azure" | "gcp";
    policy_code: string;
    title: string;
    category: string;
    severity: "critical" | "high" | "medium" | "low";
    effort_hours: number;
    cost_cad: number;
    finding_risk_score: number;
    marginal_risk_reduction: number;
    why_selected: string;
  }>;
}

export interface OptimizationComparisonResponse {
  scenario_slug: string;
  seed: number;
  budget_cad: number;
  max_hours: number;
  hourly_rate_cad: number;
  baseline_posture_score: number;
  baseline_open_findings: number;
  baseline_critical_findings: number;
  strategies: OptimizerStrategyOutcome[];
  investment_curve: Array<{
    budget_pct: number;
    budget_cad: number;
    severity_first: number;
    context_aware: number;
    risk_per_effort: number;
    knapsack_01: number;
  }>;
  neutral_analysis: {
    highest_total_risk_reduction: { strategy: string; value: number };
    highest_budget_efficiency: { strategy: string; value: number };
    fewest_remaining_critical: { strategy: string; value: number };
    trade_offs: string;
    remaining_uncertainty: string;
  };
  simulated_disclaimer: string;
}

export interface SavedSimulationScenario {
  id: number;
  scenario_slug: string;
  name: string;
  description: string | null;
  slot: string;
  controls: SimulationControlsPayload;
  baseline_metrics: SimulationPostureMetrics;
  simulated_metrics: SimulationPostureMetrics;
  affected_resource_count: number;
  estimated_effort_hours: number;
  estimated_cost_cad: number;
  created_by: string;
  created_at: string;
}

export interface ComplianceFrameworkSummary {
  slug: string;
  name: string;
  short_name: string;
  authority: string;
  source_url: string;
  scope_note: string;
  coverage_pct: number;
  total_controls: number;
  passed_controls: number;
  failed_controls: number;
  unknown_controls: number;
  not_applicable_controls: number;
  historical_trend: Array<{ date: string; coverage_pct: number }>;
}

export interface ComplianceControlItem {
  framework: string;
  framework_name: string;
  concept_ref: string;
  title: string;
  category: string;
  description: string;
  source_url: string;
  mapped_policy_codes: string[];
  status: "passed" | "failed" | "unknown" | "not_applicable";
  coverage_pct: number;
  counts: {
    passed: number;
    failed: number;
    unknown: number;
    not_applicable: number;
    applicable_total: number;
  };
  affected_resource_count: number;
  affected_resources: Array<{
    resource_uid: string;
    name: string;
    provider: string;
    environment: string;
    policy_code: string;
    severity: string;
  }>;
  supporting_evidence: Array<{
    policy_code: string;
    resource_uid: string;
    resource_name: string;
    provider: string;
    outcome: string;
    reason: string;
  }>;
  recommendation: string;
}

export interface CrossFrameworkMatrixRow {
  category: string;
  category_label: string;
  frameworks_supported_count: number;
  frameworks: Record<
    string,
    Array<{
      concept_ref: string;
      title: string;
      status: string;
      coverage_pct: number;
      source_url: string;
    }>
  >;
  related_policies: string[];
  affected_resources: number;
  recommended_action: string;
}

export interface ComplianceOverviewResponse {
  scenario_slug: string;
  scenario_name: string;
  seed: number;
  disclaimer: string;
  selected_framework: string;
  frameworks: ComplianceFrameworkSummary[];
  controls: ComplianceControlItem[];
  all_controls: ComplianceControlItem[];
  cross_framework_matrix: CrossFrameworkMatrixRow[];
}

export interface PrivacyOverviewResponse {
  scenario_slug: string;
  scenario_name: string;
  seed: number;
  synthetic_notice: string;
  summary: {
    total_pii_assets: number;
    total_synthetic_records: number;
    encryption_at_rest_pct: number;
    encryption_in_transit_pct: number;
    retention_compliance_pct: number;
    minimization_compliance_pct: number;
    ownership_coverage_pct: number;
    protection_transform_pct: number;
  };
  sensitivity_breakdown: Record<string, number>;
  pia_breakdown: Record<string, number>;
  geographic_distribution: Array<{
    geo_region: string;
    asset_count: number;
    synthetic_records: number;
    unencrypted_assets: number;
    retention_violations: number;
  }>;
  privacy_indicators: Array<{
    key: string;
    label: string;
    count: number;
    severity: string;
  }>;
  inventory: Array<{
    id: number;
    resource_uid: string;
    resource_name: string;
    provider: string;
    resource_type: string;
    environment: string;
    region: string;
    geo_region: string;
    owner: string;
    data_sensitivity: string;
    data_category: string;
    pii_fields: string[];
    synthetic_record_count: number;
    encryption_at_rest: boolean | null;
    encryption_in_transit: boolean | null;
    retention_policy_days: number;
    actual_retention_days: number;
    retention_compliant: boolean;
    minimization_compliant: boolean;
    masking_applied: boolean;
    pseudonymized: boolean;
    pia_status: string;
    privacy_risk_level: string;
    risk_flags: string[];
  }>;
}

export type PrivacyTechnique =
  | "masking"
  | "pseudonymization"
  | "tokenization"
  | "generalization"
  | "k_anonymity"
  | "differential_privacy";

export interface PrivacyLabResponse {
  technique: PrivacyTechnique;
  dataset_size: number;
  seed: number;
  processing_time_ms: number;
  information_loss_pct: number;
  data_utility_pct: number;
  explanation: string;
  anonymity_warning: string;
  original_sample: Array<Record<string, string | number | boolean>>;
  transformed_sample: Array<Record<string, string | number | boolean>>;
  details: {
    k_anonymity?: {
      k_requested: number;
      k_achieved: number;
      k_satisfied: boolean;
      generalization_levels: {
        age_level: number;
        postal_level: number;
        province_level: number;
      };
      equivalence_class_count: number;
      min_class_size: number;
      max_class_size: number;
      avg_class_size: number;
      suppressed_records: number;
      suppressed_pct: number;
      homogeneous_sensitive_classes: number;
      information_loss_pct: number;
      data_utility_pct: number;
      aggregate_query_accuracy_pct: number;
      class_size_distribution: Array<{ bucket: string; classes: number }>;
      processing_time_ms: number;
      limitations: string[];
    };
    differential_privacy?: {
      library: string;
      composition_theorem: string;
      epsilon_requested: number;
      epsilon_verified: number;
      dataset_size: number;
      sensitivity_assumptions: string[];
      avg_relative_error_pct: number;
      aggregate_query_accuracy_pct: number;
      processing_time_ms: number;
      queries: Array<{
        metric: string;
        true_value: number;
        noisy_value: number;
        absolute_error: number;
        relative_error_pct: number;
        sensitivity: number;
        laplace_scale: number;
        epsilon_spent: number;
        clamping_bounds: string;
      }>;
    };
  };
}

export interface PrivacySweepResponse {
  dataset_size: number;
  seed: number;
  methodology_note: string;
  entropy_scale_note: string;
  math_reference: string;
  k_anonymity_sweep: Array<{
    k: number;
    k_achieved: number;
    information_loss_pct: number;
    data_utility_pct: number;
    aggregate_query_accuracy_pct: number;
    suppressed_pct: number;
    equivalence_classes: number;
    dataset_size: number;
    processing_time_ms: number;
  }>;
  differential_privacy_sweep: Array<{
    epsilon: number;
    avg_relative_error_pct: number;
    aggregate_query_accuracy_pct: number;
    noise_scale_income_cad: number;
    trials_averaged: number;
    dataset_size: number;
    processing_time_ms: number;
  }>;
  technique_comparison: Array<{
    technique: string;
    privacy_model: string;
    information_loss_pct: number;
    data_utility_pct: number;
    processing_time_ms: number;
    guarantees_anonymity: boolean;
  }>;
}

export interface AnalyticsOverviewResponse {
  scenario_slug: string;
  scenario_name: string;
  seed: number;
  window_days: number;
  summary: {
    current_posture_score: number;
    posture_delta_window: number;
    current_compliance_pct: number;
    compliance_delta_window: number;
    avg_mttr_hours: number;
    recurrence_rate_pct: number;
    total_resolved_window: number;
    total_recurred_window: number;
    current_open_findings: number;
    current_resolved_findings: number;
  };
  time_series: Array<{
    date: string;
    posture_score: number;
    overall_risk_score: number;
    compliance_pct: number;
    encryption_pct: number;
    mfa_pct: number;
    critical_findings: number;
    high_findings: number;
    medium_findings: number;
    low_findings: number;
    resolved_count: number;
    recurred_count: number;
    mttr_hours: number;
  }>;
  findings_by_severity: Array<{ severity: string; count: number }>;
  findings_by_provider: Array<{
    provider: string;
    provider_key: string;
    resource_count: number;
    open_findings: number;
    critical_findings: number;
    high_findings: number;
    medium_findings: number;
    low_findings: number;
    posture_score: number;
    avg_risk_score: number;
  }>;
  findings_by_environment: Array<{ environment: string; count: number }>;
  mttr_by_severity: Array<{ severity: string; mttr_hours: number; target_hours: number }>;
  improvement_effectiveness: Array<{
    category: string;
    label: string;
    total_findings: number;
    resolved_findings: number;
    open_findings: number;
    resolution_rate_pct: number;
    risk_points_reduced: number;
    remaining_risk_points: number;
  }>;
}

export type RemediationStatus =
  | "open"
  | "under_review"
  | "in_progress"
  | "resolved"
  | "accepted_risk";

export interface RemediationItem {
  id: number;
  finding_uid: string;
  title: string;
  category: string;
  severity: "critical" | "high" | "medium" | "low";
  status: RemediationStatus;
  risk_score: number;
  risk_tier: string;
  effort_hours: number;
  assignee: string | null;
  due_date: string | null;
  notes: string | null;
  detected_at: string;
  resolved_at: string | null;
  policy_code: string;
  remediation_guidance: string;
  resource_uid: string;
  resource_name: string;
  provider: string;
  environment: string;
}

export interface RemediationBoardResponse {
  scenario_slug: string;
  scenario_name: string;
  posture_score: number;
  total_matching: number;
  status_counts: Record<RemediationStatus, number>;
  fictional_owners: string[];
  columns: Record<RemediationStatus, RemediationItem[]>;
  items: RemediationItem[];
}

export interface RemediationHistoryResponse {
  finding_id: number;
  finding_uid: string;
  title: string;
  status: RemediationStatus;
  severity: string;
  risk_score: number;
  assignee: string | null;
  due_date: string | null;
  notes: string | null;
  policy_code: string;
  remediation_guidance: string;
  expected_state: Record<string, unknown>;
  actual_state: Record<string, unknown>;
  evaluation_outcome: string;
  resource_uid: string;
  resource_name: string;
  provider: string;
  environment: string;
  events: Array<{
    id: number;
    actor_username: string;
    action: string;
    previous_status: string | null;
    new_status: string | null;
    note: string | null;
    posture_delta: number | null;
    created_at: string;
  }>;
}

export interface ReportCatalogItem {
  report_type: string;
  title: string;
  subtitle: string;
  category: string;
  description: string;
}

export interface ReportPreviewResponse {
  report_type: string;
  title: string;
  subtitle: string;
  category: string;
  generated_at: string;
  scenario_slug: string;
  scenario_name: string;
  seed: number;
  kpis: Array<{ label: string; value: string }>;
  executive_summary: string;
  chart_title: string;
  chart_data: Array<{ label: string; value: number }>;
  table_headers: string[];
  table_rows: string[][];
  recommendations: string[];
  methodology: string;
  limitations: string;
  disclaimer: string;
}

export type ResearchAlgorithmKey =
  | "severity_first"
  | "context_aware"
  | "risk_per_effort"
  | "knapsack_01"
  | "random_baseline";

export interface ResearchMetadataResponse {
  research_question: string;
  primary_metric: { key: string; name: string; rationale: string };
  objectives: string[];
  null_hypothesis: string;
  alternative_hypothesis: string;
  variables: {
    independent: string[];
    dependent: string[];
    controlled: string[];
  };
  independent_impact_model: {
    formula: string;
    assumptions: string[];
  };
  limitations: string[];
  algorithms: Array<{
    key: ResearchAlgorithmKey;
    code: string;
    name: string;
    color: string;
    formulation: string;
    pseudocode: string;
    time_complexity: string;
    space_complexity: string;
    assumptions: string[];
    advantages: string[];
    limitations: string[];
  }>;
  options: {
    scenarios: string[];
    dataset_sizes: number[];
    fixed_budgets_cad: number[];
    normalized_budgets_pct: number[];
  };
  environment: Record<string, string>;
}

export interface ResearchDescriptiveRow {
  strategy: ResearchAlgorithmKey;
  n: number;
  mean: number;
  median: number;
  std: number;
  min: number;
  q1: number;
  q3: number;
  max: number;
  iqr: number;
  ci95_low: number;
  ci95_high: number;
  avg_risk_reduction: number;
  avg_remaining_critical: number;
  avg_biz_crit_improved: number;
  avg_policy_cov_delta: number;
  avg_budget_util_pct: number;
  avg_efficiency: number;
  avg_runtime_ms: number;
  avg_memory_kb: number;
}

export interface ResearchPairedComparisonRow {
  strategy: ResearchAlgorithmKey;
  baseline: string;
  n_pairs: number;
  mean_difference: number;
  median_difference: number;
  diff_ci95_low: number;
  diff_ci95_high: number;
  pct_improvement: number | null;
  shapiro_wilk_p: number | null;
  normality_met: boolean;
  selected_test: string;
  t_statistic: number;
  t_p_value: number;
  wilcoxon_statistic: number;
  wilcoxon_p_value: number;
  raw_p_value: number;
  p_adjusted_holm: number;
  cohens_dz: number;
  rank_biserial_r: number;
}

export interface ResearchStatisticsBlock {
  metric: string;
  baseline_strategy: string;
  multiple_comparison_method: string;
  uncertainty_note: string;
  descriptive: ResearchDescriptiveRow[];
  paired_comparisons: ResearchPairedComparisonRow[];
}

export interface ResearchChartsBundle {
  bar_comparison: Array<{
    strategy: ResearchAlgorithmKey;
    independent_impact_reduction: number;
    total_risk_reduction: number;
    color: string;
  }>;
  budget_curve: Array<Record<string, string | number>>;
  scaling_runtime: Array<Record<string, number>>;
  box_plot: Array<{
    strategy: ResearchAlgorithmKey;
    min: number;
    q1: number;
    median: number;
    q3: number;
    max: number;
    mean: number;
    color: string;
  }>;
  efficiency_heatmap: Array<{
    strategy: ResearchAlgorithmKey;
    cells: Array<{ budget_label: string; efficiency: number }>;
  }>;
  remaining_risk: Array<{
    strategy: ResearchAlgorithmKey;
    remaining_risk_index: number;
    remaining_critical_findings: number;
    color: string;
  }>;
  confidence_intervals: Array<{
    strategy: ResearchAlgorithmKey;
    mean: number;
    ci95_low: number;
    ci95_high: number;
    color: string;
  }>;
  resource_improvements: Array<{
    strategy: ResearchAlgorithmKey;
    business_critical_improved: number;
    policy_coverage_delta: number;
    color: string;
  }>;
}

export interface ResearchRunSummary {
  id: number;
  experiment_uid: string;
  name: string;
  status: "running" | "paused" | "cancelled" | "completed" | "failed";
  mode: "quick" | "full";
  seed_start: number;
  num_seeds: number;
  dataset_sizes: number[];
  budgets: number[];
  budget_mode: "fixed_cad" | "normalized_pct";
  scenarios: string[];
  total_trials: number;
  elapsed_seconds: number;
  progress: {
    status: string;
    completed_steps: number;
    total_steps: number;
    progress_pct: number;
    elapsed_seconds: number;
    eta_seconds: number;
    current_label: string;
  };
  created_at: string;
}

export interface ResearchRunDetail extends ResearchRunSummary {
  config: Record<string, unknown>;
  environment: Record<string, string>;
  dataset_checksums: Record<string, string>;
  statistics: ResearchStatisticsBlock;
  statistics_weighted_risk: ResearchStatisticsBlock;
  charts: ResearchChartsBundle;
  trials_preview: Array<Record<string, string | number>>;
}

export interface ResearchPilotResponse {
  pilot_seeds: number;
  pilot_trials_executed: number;
  pilot_elapsed_seconds: number;
  pilot_peak_memory_mb: number;
  full_matrix_datasets: number;
  full_matrix_trials: number;
  estimated_full_runtime_seconds: number;
  estimated_full_memory_mb: number;
  pilot_preview_stats: ResearchStatisticsBlock;
  environment: Record<string, string>;
}

export interface SensitivityAnalysisResponse {
  scenario_slug: string;
  dataset_size: number;
  budget_cad: number;
  num_seeds: number;
  spearman_rank_rho: number;
  kendall_rank_tau: number;
  rankings_identical: boolean;
  stability_summary: string;
  comparison_rows: Array<{
    strategy: ResearchAlgorithmKey;
    baseline_rank: number;
    perturbed_rank: number;
    rank_changed: boolean;
    baseline_impact_mean: number;
    perturbed_impact_mean: number;
    baseline_risk_mean: number;
    perturbed_risk_mean: number;
    baseline_efficiency: number;
    perturbed_efficiency: number;
    recommendation_jaccard_overlap: number;
  }>;
}

export interface ResilienceFactorScore {
  key: string;
  label: string;
  raw_score: number;
  weight: number;
  weighted_contribution: number;
}

export interface ResilienceReadinessScore {
  score: number;
  tier: string;
  projected_score_after_improvements: number;
  confidence_level: string;
  factors: ResilienceFactorScore[];
  missing_evidence: string[];
  confidence_limitations: string[];
  why_this_score: string;
  recommended_improvements: Array<{
    factor: string;
    current_pct: number;
    target_pct: number;
    projected_score_gain: number;
    action: string;
  }>;
  formula: string;
  experimental_disclaimer: string;
}

export interface SlaReferenceRow {
  availability_pct: number;
  nines_label: string;
  annual_downtime_hours: number;
  annual_downtime_minutes: number;
  annual_downtime_seconds: number;
  monthly_downtime_minutes: number;
  daily_downtime_seconds: number;
  human_readable_annual: string;
}

export interface ResilienceOverviewResponse {
  scenario_slug: string;
  scenario_name: string;
  scenario_seed: number;
  readiness: ResilienceReadinessScore;
  kpis: {
    resilience_score: number;
    measured_availability_pct: number;
    backup_coverage_pct: number;
    recovery_readiness_pct: number;
    redundancy_coverage_pct: number;
    single_points_of_failure: number;
    rto_compliance_pct: number;
    rpo_compliance_pct: number;
    failed_backup_jobs: number;
    critical_resources_without_recovery_plan: number;
    backup_success_rate_pct: number;
    verified_restorable_jobs: number;
  };
  availability_trend: Array<{
    date: string;
    availability_pct: number;
    outage_count: number;
    downtime_minutes: number;
  }>;
  backup_health: {
    succeeded: number;
    failed: number;
    broken_chains: number;
    verified_restorable: number;
    untested_succeeded: number;
    success_rate_pct: number;
  };
  redundancy_distribution: Array<{ model: string; label: string; count: number }>;
  recovery_readiness_heatmap: Array<{
    provider: string;
    criticality: string;
    resource_count: number;
    readiness_pct: number;
    spof_count: number;
  }>;
  provider_comparison: Array<{
    provider: string;
    label: string;
    resource_count: number;
    availability_pct: number;
    redundancy_pct: number;
    backup_success_pct: number;
    spof_count: number;
  }>;
  outage_timeline: Array<{
    event_uid: string;
    occurred_at: string;
    provider: string;
    region: string;
    service_name: string;
    cause_category: string;
    duration_minutes: number;
    recovered_via_failover: boolean;
    availability_impact_pct: number;
    summary: string;
  }>;
  sla_reference_table: SlaReferenceRow[];
  simulated_disclaimer: string;
}

export interface AvailabilityCalculatorResponse {
  topology: "series" | "parallel";
  component_availabilities_pct: number[];
  shared_failure_beta: number;
  ideal_independent: SlaReferenceRow;
  with_shared_failure_domain: SlaReferenceRow;
  formula: string;
  assumptions: string[];
  standard_sla_table: SlaReferenceRow[];
}

export interface ResilienceResourceItem {
  id: number;
  resource_id: number;
  resource_uid: string;
  name: string;
  provider: "aws" | "azure" | "gcp";
  resource_type: string;
  region: string;
  environment: "prod" | "test" | "dev";
  owner: string;
  business_criticality: string;
  data_sensitivity: string;
  backup_enabled: boolean | null;
  lifecycle_state: string;
  provisioning_status: string;
  department: string;
  tier_size: string;
  cpu_utilization_pct: number;
  memory_utilization_pct: number;
  storage_utilization_pct: number;
  network_utilization_pct: number;
  allocated_capacity_units: number;
  consumed_capacity_units: number;
  storage_capacity_gb: number;
  storage_used_gb: number;
  is_underutilized: boolean;
  monthly_cost_usd: number;
  availability_model: string;
  primary_zone: string;
  secondary_zone: string | null;
  replica_count: number;
  load_balanced: boolean;
  multi_zone: boolean;
  multi_region: boolean;
  measured_availability_pct: number;
  is_single_point_of_failure: boolean;
  spof_reason: string | null;
  backup_location: string | null;
  dependency_count: number;
}

export interface ResilienceResourcesResponse {
  scenario_slug: string;
  scenario_name: string;
  summary: {
    total_resources: number;
    active_resources: number;
    idle_or_underutilized: number;
    single_points_of_failure: number;
    avg_cpu_pct: number;
    avg_memory_pct: number;
    avg_storage_pct: number;
    avg_network_pct: number;
    total_allocated_units: number;
    total_consumed_units: number;
    capacity_utilization_pct: number;
    avg_availability_pct: number;
    total_monthly_cost_usd: number;
    potential_idle_savings_usd: number;
    resilience_score: number;
  };
  charts: {
    utilization_trends: Array<{
      period: string;
      cpu_pct: number;
      memory_pct: number;
      storage_pct: number;
      network_pct: number;
    }>;
    by_provider: Array<{
      provider: string;
      label: string;
      count: number;
      monthly_cost_usd: number;
      allocated_units: number;
      consumed_units: number;
      underutilized_count: number;
    }>;
    by_criticality: Array<{
      criticality: string;
      count: number;
      monthly_cost_usd: number;
      allocated_units: number;
      consumed_units: number;
    }>;
    by_department: Array<{
      department: string;
      count: number;
      monthly_cost_usd: number;
      underutilized_count: number;
      avg_cpu_pct: number;
    }>;
  };
  departments: string[];
  total_filtered: number;
  items: ResilienceResourceItem[];
}

export interface ResourceSimulationResponse {
  action: string;
  target_resource_uid: string | null;
  affected_resources_count: number;
  sample_affected_uids: string[];
  current: {
    avg_cpu_pct: number;
    avg_memory_pct: number;
    avg_storage_pct: number;
    total_monthly_cost_usd: number;
    underutilized_count: number;
    spof_count: number;
    avg_availability_pct: number;
    resilience_score: number;
  };
  projected: {
    avg_cpu_pct: number;
    avg_memory_pct: number;
    avg_storage_pct: number;
    total_monthly_cost_usd: number;
    underutilized_count: number;
    spof_count: number;
    avg_availability_pct: number;
    resilience_score: number;
  };
  deltas: {
    monthly_cost_usd: number;
    avg_cpu_pct: number;
    avg_storage_pct: number;
    spof_count: number;
    underutilized_count: number;
    resilience_score: number;
  };
  reversible_notice: string;
}

export interface BackupJobItem {
  id: number;
  resource_id: number;
  resource_uid: string;
  resource_name: string;
  provider: "aws" | "azure" | "gcp";
  environment: string;
  business_criticality: string;
  backup_uid: string;
  backup_type: "full" | "incremental" | "differential" | "snapshot" | "immutable";
  chain_root_uid: string | null;
  parent_backup_uid: string | null;
  frequency: string;
  last_backup_at: string | null;
  next_scheduled_at: string | null;
  size_gb: number;
  storage_location: string;
  storage_media_type: string;
  is_offsite: boolean;
  copy_count: number;
  retention_days: number;
  encrypted: boolean;
  immutable: boolean;
  job_status: string;
  integrity_status: string;
  restoration_test_status: string;
  last_restoration_test_at: string | null;
  estimated_restore_minutes: number;
  rpo_gap_minutes: number;
  chain_valid: boolean;
  chain_depth: number;
  chain_lineage: string[];
  chain_break_reason: string | null;
  verified_restorable: boolean;
}

export interface ResilienceBackupsResponse {
  scenario_slug: string;
  scenario_name: string;
  summary: {
    eligible_resources: number;
    protected_resources: number;
    backup_coverage_pct: number;
    total_backup_jobs: number;
    succeeded_jobs: number;
    failed_jobs: number;
    broken_chains: number;
    backup_success_rate_pct: number;
    verified_restorable_jobs: number;
    untested_succeeded_jobs: number;
    unknown_restoration_tests: number;
    strategy_321: {
      three_copies_pct: number;
      two_media_types_pct: number;
      one_offsite_copy_pct: number;
      full_321_compliant_count: number;
      full_321_compliant_pct: number;
    };
    separate_controls: {
      immutability_coverage_pct: number;
      restoration_testing_coverage_pct: number;
      distinction_note: string;
    };
  };
  type_distribution: Array<{ backup_type: string; label: string; count: number }>;
  total_filtered: number;
  items: BackupJobItem[];
}

export interface BackupSimulationResponse {
  action: string;
  steps_executed: string[];
  current: {
    backup_success_rate_pct: number;
    broken_chains: number;
    verified_restorable_jobs: number;
    full_321_compliant_pct: number;
    restoration_testing_coverage_pct: number;
    resilience_score: number;
  };
  projected: {
    backup_success_rate_pct: number;
    broken_chains: number;
    verified_restorable_jobs: number;
    full_321_compliant_pct: number;
    restoration_testing_coverage_pct: number;
    resilience_score: number;
  };
  deltas: {
    broken_chains: number;
    verified_restorable_jobs: number;
    full_321_compliant_pct: number;
    restoration_testing_coverage_pct: number;
    resilience_score: number;
  };
  reversible_notice: string;
}

export interface BusinessServiceRecoveryItem {
  id: number;
  service_uid: string;
  name: string;
  description: string;
  department: string;
  business_criticality: string;
  recovery_priority: number;
  target_rto_minutes: number;
  target_rpo_minutes: number;
  mtpd_minutes: number;
  simulated_recovery_minutes: number | null;
  simulated_data_loss_minutes: number | null;
  mttr_minutes: number;
  mtbf_hours: number;
  latest_recoverable_backup_uid: string | null;
  linked_resource_uids_json: string[];
  dependency_service_uids_json: string[];
  rto_status: "compliant" | "non_compliant" | "unknown";
  rpo_status: "compliant" | "non_compliant" | "unknown";
  overall_status: "compliant" | "non_compliant" | "unknown";
  mtpd_consistent: boolean;
  rto_gap_minutes: number | null;
  rpo_gap_minutes: number | null;
  steady_state_availability_pct: number;
  dependency_issues: string[];
  recommendations: string[];
}

export interface RecoveryPlansResponse {
  scenario_slug: string;
  scenario_name: string;
  summary: {
    total_services: number;
    rto_compliant_count: number;
    rto_known_count: number;
    rto_compliance_pct: number;
    rpo_compliant_count: number;
    rpo_known_count: number;
    rpo_compliance_pct: number;
    unknown_evidence_services: number;
    dependency_resilient_pct: number;
    avg_mttr_minutes: number;
    avg_mtbf_hours: number;
  };
  services: BusinessServiceRecoveryItem[];
  ha_models: Array<{
    model: string;
    label: string;
    count: number;
    avg_availability_pct: number;
    spof_count: number;
    is_redundant: boolean;
  }>;
  sla_reference_table: SlaReferenceRow[];
  resilience_score: number;
}

export type DrNodeState = "healthy" | "degraded" | "offline" | "recovering" | "restored";

export interface DrDisasterScenarioItem {
  id: string;
  name: string;
  category: string;
  severity: string;
  blast_radius: string;
  description: string;
  downtime_cost_per_min_usd: number;
  requires_immutable_backups: boolean;
}

export interface DrRecoveryStrategyItem {
  id: string;
  name: string;
  short_label: string;
  tier: string;
  base_rpo_min: number;
  infra_cost_multiplier: number;
  assumptions: string[];
}

export interface DrExerciseDefinition {
  id: "tabletop" | "walkthrough" | "parallel" | "full_interruption";
  name: string;
  disruption_level: string;
  recommended_cadence: string;
  duration_minutes: number;
  description: string;
  objectives: string[];
}

export interface DrCatalogResponse {
  scenario_slug: string;
  scenario_name: string;
  disasters: DrDisasterScenarioItem[];
  strategies: DrRecoveryStrategyItem[];
  exercises: DrExerciseDefinition[];
  baseline_context: {
    total_resources: number;
    single_points_of_failure: number;
    monthly_fleet_cost_usd: number;
    backup_coverage_pct: number;
    broken_backup_chains: number;
    immutability_coverage_pct: number;
    restoration_testing_coverage_pct: number;
    total_services: number;
    unknown_evidence_services: number;
  };
  virtual_disclaimer: string;
}

export interface DrTopologyNode {
  id: string;
  label: string;
  subtitle: string;
  metric_summary: string;
  zone_group: "edge" | "primary" | "backup" | "dr";
  state: DrNodeState;
}

export interface DrTopologyEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  status: "normal" | "failed" | "redirected" | "syncing" | "restored";
  animated: boolean;
}

export interface DrTimelineStage {
  step_index: number;
  phase_key: string;
  title: string;
  phase_tag: string;
  elapsed_minutes: number;
  step_duration_minutes: number;
  summary: string;
  nodes: DrTopologyNode[];
  edges: DrTopologyEdge[];
}

export interface DrSimulationResponse {
  scenario_slug: string;
  scenario_name: string;
  disaster: DrDisasterScenarioItem;
  strategy: DrRecoveryStrategyItem;
  failover_mode: "automatic" | "manual";
  metrics: {
    simulated_recovery_minutes: number;
    full_failback_minutes: number;
    estimated_data_loss_minutes: number;
    estimated_downtime_cost_usd: number;
    monthly_dr_infrastructure_cost_usd: number;
    services_restored_pct: number;
    rto_compliance_pct: number;
    rpo_compliance_pct: number;
    remaining_operational_risk: number;
    backup_chain_penalty_minutes: number;
    immutability_penalty_minutes: number;
  };
  service_outcomes: Array<{
    service_uid: string;
    name: string;
    business_criticality: string;
    recovery_priority: number;
    target_rto_minutes: number;
    simulated_rto_minutes: number;
    rto_compliant: boolean;
    target_rpo_minutes: number;
    simulated_rpo_minutes: number;
    rpo_compliant: boolean;
    mtpd_minutes: number;
    exceeds_mtpd: boolean;
  }>;
  timeline: DrTimelineStage[];
  assumptions: string[];
  reversible_notice: string;
}

export interface DrCompareResponse {
  scenario_slug: string;
  scenario_name: string;
  disaster: DrDisasterScenarioItem;
  failover_mode: "automatic" | "manual";
  comparisons: Array<{
    strategy_id: string;
    strategy_name: string;
    short_label: string;
    tier: string;
    recovery_duration_minutes: number;
    full_failback_minutes: number;
    estimated_data_loss_minutes: number;
    estimated_downtime_cost_usd: number;
    monthly_infrastructure_cost_usd: number;
    total_first_incident_cost_usd: number;
    services_restored_pct: number;
    rto_compliance_pct: number;
    rpo_compliance_pct: number;
    remaining_operational_risk: number;
  }>;
  recommendations: Array<{
    angle: string;
    strategy: string;
    rationale: string;
  }>;
  virtual_disclaimer: string;
}

export interface DrExerciseResponse {
  scenario_slug: string;
  scenario_name: string;
  exercise: DrExerciseDefinition;
  disaster: DrDisasterScenarioItem;
  strategy: DrRecoveryStrategyItem;
  readiness_score: number;
  outcome_label: string;
  checkpoints: Array<{
    id: string;
    title: string;
    status: "pass" | "warning" | "fail";
    finding: string;
    action: string;
  }>;
  simulated_metrics: DrSimulationResponse["metrics"];
  virtual_safety_notice: string;
}

export interface BiaServiceItem {
  service_uid: string;
  name: string;
  description: string;
  department: string;
  tier: string;
  tier_label: string;
  recovery_priority: number;
  mtpd_minutes: number;
  target_rto_minutes: number;
  target_rpo_minutes: number;
  overall_recovery_status: string;
  operational_impact: number;
  financial_impact: number;
  reputational_impact: number;
  customer_impact: number;
  composite_criticality_score: number;
  hourly_revenue_exposure_cad: number;
  affected_customers_per_hour: number;
  linked_resource_uids: string[];
  upstream_dependencies: string[];
  downstream_impacted_services: Array<{
    service_uid: string;
    name: string;
    department: string;
    hop_distance: number;
    impact_type: string;
  }>;
}

export interface BiaOverviewResponse {
  scenario_slug: string;
  scenario_name: string;
  tiers: Array<{
    key: string;
    label: string;
    short_label: string;
    target_mtpd_range: string;
    description: string;
    service_count: number;
  }>;
  services: BiaServiceItem[];
  heatmap: Array<{
    service_uid: string;
    service_name: string;
    tier_label: string;
    operational: number;
    financial: number;
    reputational: number;
    customer: number;
    composite: number;
  }>;
  summary: {
    total_services: number;
    tier_1_count: number;
    tier_2_count: number;
    tier_3_count: number;
    tier_4_count: number;
    total_hourly_revenue_exposure_cad: number;
    highest_cascade_service: string;
  };
  disclaimer: string;
}

export interface FinancialLossResponse {
  currency: "CAD";
  inputs: Record<string, number>;
  results: {
    revenue_loss_cad: number;
    gross_productivity_loss_cad: number;
    overlap_deduction_cad: number;
    productivity_loss_cad: number;
    direct_recovery_expenditure_cad: number;
    total_business_impact_cad: number;
    cost_per_minute_cad: number;
  };
  double_counting_guard: string;
  duration_comparison: Array<{
    duration_label: string;
    hours: number;
    revenue_loss_cad: number;
    productivity_loss_cad: number;
    direct_recovery_cad: number;
    total_impact_cad: number;
  }>;
  strategy_comparison: Array<{
    strategy_id: string;
    strategy_name: string;
    recovery_hours: number;
    total_impact_cad: number;
    monthly_dr_cost_cad: number;
  }>;
  disclaimer: string;
}

export interface QuantitativeRiskResponse {
  currency: "CAD";
  formulas: { sle: string; ale: string; rosi: string };
  before: {
    asset_value_cad: number;
    exposure_factor: number;
    aro: number;
    sle_cad: number;
    ale_cad: number;
  };
  after: {
    exposure_factor: number;
    aro: number;
    sle_cad: number;
    ale_cad: number;
  };
  comparison: {
    annualized_loss_reduction_cad: number;
    annual_control_cost_cad: number;
    net_annual_benefit_cad: number;
    rosi_pct: number | null;
    rosi_display: string;
    cost_effective: boolean;
  };
  sensitivity: Array<{
    aro_multiplier: string;
    ale_before_cad: number;
    ale_after_cad: number;
    net_benefit_cad: number;
    rosi_pct: number | null;
  }>;
  warnings: string[];
  disclaimer: string;
}

export interface BusinessContinuityPlanResponse {
  scenario_slug: string;
  scenario_name: string;
  plan_version: string;
  service_inventory: Array<{
    service_uid: string;
    name: string;
    tier_label: string;
    recovery_priority: number;
    rto_minutes: number;
    rpo_minutes: number;
    mtpd_minutes: number;
    upstream_dependencies: string[];
    downstream_count: number;
  }>;
  response_team: Array<{
    role: string;
    lead: string;
    backup: string;
    responsibilities: string;
  }>;
  communication_procedures: string[];
  alternative_working_arrangements: string[];
  backup_and_restoration_requirements: {
    backup_coverage_pct: number;
    full_321_compliant_pct: number;
    immutability_coverage_pct: number;
    restoration_testing_coverage_pct: number;
    broken_chains: number;
    policy_standard: string;
  };
  escalation_procedures: Array<{ level: string; trigger: string; owner: string }>;
  recovery_validation_checklist: string[];
  exercise_schedule: Array<{ exercise: string; cadence: string; scope: string }>;
  lessons_learned: string[];
  pdf_report_type: string;
}

export interface DrOptimizerStrategyRow {
  strategy_id: string;
  strategy_name: string;
  short_label: string;
  tier: string;
  estimated_monthly_cost_cad: number;
  annualized_operational_cost_cad: number;
  estimated_recovery_minutes: number;
  estimated_data_loss_minutes: number;
  projected_financial_impact_cad: number;
  expected_availability_pct: number;
  rto_compliance_pct: number;
  rpo_compliance_pct: number;
  remaining_operational_risk: number;
  resilience_utility_score: number;
  feasible: boolean;
  constraint_violations: string[];
}

export interface DrOptimizerResponse {
  scenario_slug: string;
  scenario_name: string;
  constraints: Record<string, string | number>;
  feasible: boolean;
  feasible_count: number;
  recommended_strategy: DrOptimizerStrategyRow | null;
  recommendation_summary: string;
  infeasibility_report: {
    status: string;
    reason: string;
    min_budget_for_technical_targets_cad: number | null;
    fastest_achievable_recovery_minutes: number;
    fastest_achievable_strategy: string;
    suggested_relaxations: string[];
  } | null;
  strategies: DrOptimizerStrategyRow[];
  disclaimer: string;
}

export interface ExecutiveResilienceResponse {
  scenario_slug: string;
  scenario_name: string;
  distinct_score_notice: string;
  kpis: {
    security_posture_score: number;
    overall_security_risk: number;
    resilience_readiness_score: number;
    business_continuity_readiness: number;
    backup_coverage_pct: number;
    rto_compliance_pct: number;
    rpo_compliance_pct: number;
    estimated_annualized_loss_cad: number;
    projected_annualized_loss_after_cad: number;
    estimated_downtime_exposure_cad: number;
    single_points_of_failure: number;
    critical_dependencies_count: number;
  };
  risk_heatmap: BiaOverviewResponse["heatmap"];
  financial_exposure: Array<{ service: string; hourly_cad: number; four_hour_cad: number }>;
  cost_vs_availability: Array<{
    strategy: string;
    monthly_cost_cad: number;
    downtime_cost_cad: number;
    availability_pct: number;
    recovery_minutes: number;
  }>;
  utilization_analytics: {
    avg_cpu_pct: number;
    avg_memory_pct: number;
    avg_storage_pct: number;
    underutilized_count: number;
  };
  before_after_comparison: Array<{ metric: string; current: number; projected: number }>;
  strategy_recommendations: Array<{ angle: string; strategy: string; rationale: string }>;
  disclaimer: string;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "ApiError";
  }
}

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || "/api/v1";

function toQueryString(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "" && v !== null) {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const payload = (await response.json()) as {
        detail?: string | Array<{ msg?: string }>;
      };
      if (typeof payload.detail === "string") {
        detail = payload.detail;
      } else if (Array.isArray(payload.detail) && payload.detail[0]?.msg) {
        detail = payload.detail[0].msg;
      }
    } catch {
      // Keep fallback message
    }
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

export const api = {
  health: () => request<HealthResponse>("/health"),
  overview: (params?: {
    scenario?: string;
    environment?: string;
    provider?: string;
    severity?: string;
  }) =>
    request<OverviewResponse>(
      `/overview${toQueryString({
        scenario: params?.scenario,
        environment: params?.environment,
        provider: params?.provider,
        severity: params?.severity,
      })}`,
    ),
  quickSimulation: (payload: QuickSimulationRequest) =>
    request<QuickSimulationResponse>("/overview/quick-simulation", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  inventory: (params: InventoryQueryParams = {}) =>
    request<InventoryListResponse>(
      `/inventory${toQueryString({ ...params })}`,
    ),
  inventoryCsvUrl: (params: InventoryQueryParams = {}) =>
    `${API_BASE}/inventory/export.csv${toQueryString({ ...params })}`,
  resourceDetail: (resourceUid: string, scenario?: string) =>
    request<ResourceDetailResponse>(
      `/inventory/${encodeURIComponent(resourceUid)}${toQueryString({ scenario })}`,
    ),
  findings: (params: FindingsQueryParams = {}) =>
    request<FindingsListResponse>(
      `/findings${toQueryString({ ...params })}`,
    ),
  infrastructureGraph: (params: InfrastructureGraphParams = {}) =>
    request<InfrastructureGraphResponse>(
      `/infrastructure/graph${toQueryString({
        ...params,
        include_resilience: params.include_resilience ? "true" : undefined,
      })}`,
    ),
  infrastructureResourceExplorer: (resourceUid: string, scenario?: string) =>
    request<InfrastructureResourceExplorerResponse>(
      `/infrastructure/resource/${encodeURIComponent(resourceUid)}${toQueryString({ scenario })}`,
    ),
  iamOverview: (params: IAMQueryParams = {}) =>
    request<IAMOverviewResponse>(
      `/iam/overview${toQueryString({
        ...params,
        privileged_only: params.privileged_only ? "true" : undefined,
      })}`,
    ),
  iamMatrix: (scenario?: string) =>
    request<RolePermissionMatrixResponse>(`/iam/matrix${toQueryString({ scenario })}`),
  evaluateZeroTrust: (payload: ZeroTrustRequest) =>
    request<ZeroTrustResponse>("/iam/zero-trust/evaluate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  simulateIamImprovements: (payload: IAMImprovementRequest) =>
    request<IAMImprovementResponse>("/iam/simulate-improvements", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  runSimulation: (payload: SimulationControlsPayload) =>
    request<SimulationRunResponse>("/simulator/run", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  simulationPresets: (scenario?: string) =>
    request<SimulationPresetItem[]>(`/simulator/presets${toQueryString({ scenario })}`),
  optimizeBudget: (payload: {
    scenario?: string;
    budget_cad: number;
    max_hours: number;
    hourly_rate_cad?: number;
  }) =>
    request<OptimizationComparisonResponse>("/simulator/optimize", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listSavedSimulations: (scenario?: string) =>
    request<SavedSimulationScenario[]>(
      `/simulator/scenarios${toQueryString({ scenario })}`,
    ),
  saveSimulation: (
    payload: SimulationControlsPayload & { name: string; description?: string; slot?: string },
  ) =>
    request<SavedSimulationScenario>("/simulator/scenarios", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  duplicateSimulation: (id: number) =>
    request<SavedSimulationScenario>(`/simulator/scenarios/${id}/duplicate`, {
      method: "POST",
    }),
  deleteSimulation: (id: number) =>
    request<{ status: string }>(`/simulator/scenarios/${id}`, {
      method: "DELETE",
    }),
  exportSimulationUrl: (id: number, format: "csv" | "json") =>
    `${API_BASE}/simulator/scenarios/${id}/export?format=${format}`,
  search: (q: string, scenario?: string) =>
    request<GlobalSearchResponse>(
      `/search${toQueryString({ q, scenario })}`,
    ),
  me: () => request<Principal>("/auth/me"),
  login: (username: string, password: string) =>
    request<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  logout: () =>
    request<{ status: string }>("/auth/logout", {
      method: "POST",
    }),
  listScenarios: () => request<ScenarioItem[]>("/scenarios"),
  activateScenario: (slug: string) =>
    request<ScenarioItem>(`/scenarios/${encodeURIComponent(slug)}/activate`, {
      method: "POST",
    }),
  reseedScenario: (slug: string) =>
    request<ScenarioItem>(`/scenarios/${encodeURIComponent(slug)}/reseed`, {
      method: "POST",
    }),
  listPolicies: (params?: { scenario?: string; category?: string; severity?: string }) =>
    request<PolicySummaryItem[]>(
      `/policies${toQueryString({
        scenario: params?.scenario,
        category: params?.category,
        severity: params?.severity,
      })}`,
    ),
  togglePolicy: (policyCode: string, enabled: boolean) =>
    request<PolicySummaryItem>(`/policies/${encodeURIComponent(policyCode)}`, {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    }),
  getRiskModel: () => request<RiskModelConfig>("/settings/risk-model"),
  updateRiskModel: (payload: RiskModelUpdatePayload) =>
    request<RiskModelConfig>("/settings/risk-model", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  listAuditLogs: (params?: {
    event_type?: string;
    category?: string;
    actor?: string;
    q?: string;
    limit?: number;
    offset?: number;
  }) =>
    request<
      AuditLogListResponse & {
        category_counts?: Record<string, number>;
        items: Array<
          AuditLogListResponse["items"][number] & {
            category?: string;
            details_json?: Record<string, unknown>;
          }
        >;
      }
    >(
      `/audit-logs${toQueryString({
        event_type: params?.event_type,
        category: params?.category,
        actor: params?.actor,
        q: params?.q,
        limit: params?.limit,
        offset: params?.offset,
      })}`,
    ),
  exportAuditLogsCsvUrl: (category?: string) =>
    `${API_BASE}/audit-logs/export${toQueryString({ category })}`,
  complianceOverview: (params?: { scenario?: string; framework?: string }) =>
    request<ComplianceOverviewResponse>(
      `/compliance/overview${toQueryString({
        scenario: params?.scenario,
        framework: params?.framework,
      })}`,
    ),
  complianceExportCsvUrl: (params?: { scenario?: string; framework?: string }) =>
    `${API_BASE}/compliance/export${toQueryString({
      scenario: params?.scenario,
      framework: params?.framework,
    })}`,
  privacyOverview: (scenario?: string) =>
    request<PrivacyOverviewResponse>(`/privacy/overview${toQueryString({ scenario })}`),
  runPrivacyLab: (payload: {
    technique: PrivacyTechnique;
    dataset_size?: number;
    seed?: number;
    generalization_level?: number;
    k_value?: number;
    epsilon?: number;
  }) =>
    request<PrivacyLabResponse>("/privacy/lab/transform", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  runPrivacyUtilitySweep: (payload: { dataset_size?: number; seed?: number }) =>
    request<PrivacySweepResponse>("/privacy/lab/utility-sweep", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  analyticsOverview: (params?: { scenario?: string; days?: number }) =>
    request<AnalyticsOverviewResponse>(
      `/analytics/overview${toQueryString({
        scenario: params?.scenario,
        days: params?.days,
      })}`,
    ),
  remediationBoard: (params?: {
    scenario?: string;
    status?: string;
    severity?: string;
    provider?: string;
    q?: string;
  }) =>
    request<RemediationBoardResponse>(
      `/remediation/board${toQueryString({
        scenario: params?.scenario,
        status: params?.status,
        severity: params?.severity,
        provider: params?.provider,
        q: params?.q,
      })}`,
    ),
  remediationHistory: (findingId: number) =>
    request<RemediationHistoryResponse>(`/remediation/findings/${findingId}/history`),
  updateRemediation: (
    findingId: number,
    payload: {
      status?: RemediationStatus;
      assignee?: string | null;
      due_date?: string | null;
      notes?: string | null;
    },
  ) =>
    request<{
      finding_id: number;
      status: RemediationStatus;
      posture_before: number;
      posture_after: number;
      posture_delta: number;
    }>(`/remediation/findings/${findingId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  applyRemediationFix: (findingId: number, payload?: { assignee?: string; note?: string }) =>
    request<{
      finding_id: number;
      finding_uid: string;
      change_applied: string;
      re_evaluation_outcome: string;
      re_evaluation_reason: string;
      status: RemediationStatus;
      posture_before: number;
      posture_after: number;
      posture_delta: number;
    }>(`/remediation/findings/${findingId}/apply-fix`, {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),
  resetRemediationEnvironment: (scenario?: string) =>
    request<{ scenario_slug: string; posture_score: number; message: string }>(
      `/remediation/reset${toQueryString({ scenario })}`,
      { method: "POST" },
    ),
  reportCatalog: () => request<ReportCatalogItem[]>("/reports/catalog"),
  reportPreview: (reportType: string, scenario?: string) =>
    request<ReportPreviewResponse>(
      `/reports/preview${toQueryString({ report_type: reportType, scenario })}`,
    ),
  reportDownloadUrl: (reportType: string, format: "pdf" | "csv", scenario?: string) =>
    `${API_BASE}/reports/download${toQueryString({
      report_type: reportType,
      format,
      scenario,
    })}`,
  researchMetadata: () => request<ResearchMetadataResponse>("/research/metadata"),
  runResearchPilot: (payload: {
    scenarios: string[];
    dataset_sizes: number[];
    budget_mode: "fixed_cad" | "normalized_pct";
    budgets: number[];
    algorithms: ResearchAlgorithmKey[];
    full_num_seeds: number;
    seed_start: number;
  }) =>
    request<ResearchPilotResponse>("/research/pilot", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  launchResearchRun: (payload: {
    name: string;
    mode: "quick" | "full";
    scenarios: string[];
    dataset_sizes: number[];
    budget_mode: "fixed_cad" | "normalized_pct";
    budgets: number[];
    algorithms: ResearchAlgorithmKey[];
    num_seeds: number;
    seed_start: number;
    aggregation_method?: string;
    missing_data_strategy?: string;
  }) =>
    request<ResearchRunSummary>("/research/runs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listResearchRuns: () => request<ResearchRunSummary[]>("/research/runs"),
  getResearchRun: (runId: number) => request<ResearchRunDetail>(`/research/runs/${runId}`),
  pauseResearchRun: (runId: number) =>
    request<{ status: string }>(`/research/runs/${runId}/pause`, { method: "POST" }),
  resumeResearchRun: (runId: number) =>
    request<{ status: string }>(`/research/runs/${runId}/resume`, { method: "POST" }),
  cancelResearchRun: (runId: number) =>
    request<{ status: string }>(`/research/runs/${runId}/cancel`, { method: "POST" }),
  repeatResearchRun: (runId: number) =>
    request<ResearchRunSummary>(`/research/runs/${runId}/repeat`, { method: "POST" }),
  compareResearchRuns: (runA: number, runB: number) =>
    request<{
      run_a: ResearchRunSummary;
      run_b: ResearchRunSummary;
      comparison: Array<{
        strategy: string;
        run_a_mean: number;
        run_b_mean: number;
        delta: number;
        run_a_runtime_ms: number;
        run_b_runtime_ms: number;
      }>;
    }>(`/research/compare?run_a=${runA}&run_b=${runB}`),
  runSensitivityAnalysis: (payload: {
    scenario_slug: string;
    dataset_size: number;
    budget_cad: number;
    num_seeds: number;
    seed_start: number;
    w_severity: number;
    w_criticality: number;
    w_sensitivity: number;
    w_exposure: number;
    w_control_gap: number;
    missing_data_strategy: string;
    aggregation_method: string;
  }) =>
    request<SensitivityAnalysisResponse>("/research/sensitivity", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  researchExportUrl: (
    runId: number,
    kind: "raw_csv" | "summary_csv" | "config_json" | "report_pdf",
  ) => `${API_BASE}/research/runs/${runId}/export?kind=${kind}`,
  resilienceOverview: (scenario?: string) =>
    request<ResilienceOverviewResponse>(`/resilience/overview${toQueryString({ scenario })}`),
  updateResilienceWeights: (payload: {
    w_backup_coverage: number;
    w_rto_compliance: number;
    w_rpo_compliance: number;
    w_redundancy: number;
    w_restoration_testing: number;
    w_dependency_resilience: number;
    scenario?: string;
  }) =>
    request<{ simulated_only: boolean; readiness: ResilienceReadinessScore }>(
      "/resilience/score-weights",
      { method: "PUT", body: JSON.stringify(payload) },
    ),
  runAvailabilityCalculator: (payload: {
    component_availabilities_pct: number[];
    topology: "series" | "parallel";
    shared_failure_beta: number;
  }) =>
    request<AvailabilityCalculatorResponse>("/resilience/availability-calculator", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  resilienceResources: (params?: {
    scenario?: string;
    provider?: string;
    environment?: string;
    department?: string;
    lifecycle?: string;
    underutilized_only?: boolean;
    spof_only?: boolean;
    search?: string;
    limit?: number;
    offset?: number;
  }) =>
    request<ResilienceResourcesResponse>(
      `/resilience/resources${toQueryString({
        scenario: params?.scenario,
        provider: params?.provider,
        environment: params?.environment,
        department: params?.department,
        lifecycle: params?.lifecycle,
        underutilized_only: params?.underutilized_only ? "true" : undefined,
        spof_only: params?.spof_only ? "true" : undefined,
        search: params?.search,
        limit: params?.limit,
        offset: params?.offset,
      })}`,
    ),
  simulateResilienceResource: (payload: {
    scenario?: string;
    action:
      | "scale_up"
      | "scale_down"
      | "add_redundancy"
      | "reallocate_capacity"
      | "archive_unused"
      | "increase_storage";
    target_resource_uid?: string;
    scale_factor?: number;
  }) =>
    request<ResourceSimulationResponse>("/resilience/resources/simulate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  resilienceBackups: (params?: {
    scenario?: string;
    provider?: string;
    backup_type?: string;
    job_status?: string;
    broken_only?: boolean;
    search?: string;
    limit?: number;
    offset?: number;
  }) =>
    request<ResilienceBackupsResponse>(
      `/resilience/backups${toQueryString({
        scenario: params?.scenario,
        provider: params?.provider,
        backup_type: params?.backup_type,
        job_status: params?.job_status,
        broken_only: params?.broken_only ? "true" : undefined,
        search: params?.search,
        limit: params?.limit,
        offset: params?.offset,
      })}`,
    ),
  simulateResilienceBackup: (payload: {
    scenario?: string;
    action:
      | "create_backup"
      | "schedule_backup"
      | "change_retention"
      | "test_integrity"
      | "restore_resource"
      | "recover_failed_backup";
    backup_uid?: string;
    resource_uid?: string;
    backup_type?: "full" | "incremental" | "differential" | "snapshot" | "immutable";
    retention_days?: number;
    frequency?: "hourly" | "every_6h" | "daily" | "weekly";
  }) =>
    request<BackupSimulationResponse>("/resilience/backups/simulate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  resilienceRecoveryPlans: (scenario?: string) =>
    request<RecoveryPlansResponse>(`/resilience/recovery-plans${toQueryString({ scenario })}`),
  updateRecoveryPlan: (
    serviceUid: string,
    payload: {
      scenario?: string;
      target_rto_minutes: number;
      target_rpo_minutes: number;
      mtpd_minutes: number;
    },
  ) =>
    request<{
      simulated_only: boolean;
      service: BusinessServiceRecoveryItem;
      summary: RecoveryPlansResponse["summary"];
      resilience_score: number;
    }>(`/resilience/recovery-plans/${encodeURIComponent(serviceUid)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  drCatalog: (scenario?: string) =>
    request<DrCatalogResponse>(`/resilience/dr/catalog${toQueryString({ scenario })}`),
  runDrSimulation: (payload: {
    scenario?: string;
    disaster_type: string;
    recovery_strategy: string;
    failover_mode: "automatic" | "manual";
  }) =>
    request<DrSimulationResponse>("/resilience/dr/simulate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  compareDrStrategies: (payload: {
    scenario?: string;
    disaster_type: string;
    failover_mode: "automatic" | "manual";
  }) =>
    request<DrCompareResponse>("/resilience/dr/compare", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  runDrExercise: (payload: {
    scenario?: string;
    exercise_type: "tabletop" | "walkthrough" | "parallel" | "full_interruption";
    disaster_type: string;
    recovery_strategy: string;
  }) =>
    request<DrExerciseResponse>("/resilience/dr/exercise", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  resilienceBia: (scenario?: string) =>
    request<BiaOverviewResponse>(`/resilience/bia${toQueryString({ scenario })}`),
  calculateFinancialLoss: (payload: {
    scenario?: string;
    avg_hourly_revenue_cad: number;
    revenue_affected_pct: number;
    affected_employees: number;
    avg_hourly_employee_cost_cad: number;
    productivity_loss_pct: number;
    downtime_hours: number;
    recovery_expenses_cad: number;
    contractual_penalties_cad: number;
    lost_data_recovery_cad: number;
    revenue_staff_overlap_pct?: number;
    disaster_type?: string;
  }) =>
    request<FinancialLossResponse>("/resilience/bia/financial-loss", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  calculateQuantitativeRisk: (payload: {
    asset_value_cad: number;
    exposure_factor: number;
    aro_before: number;
    exposure_factor_after?: number | null;
    aro_after?: number | null;
    annual_control_cost_cad: number;
  }) =>
    request<QuantitativeRiskResponse>("/resilience/bia/quantitative-risk", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  resilienceBcp: (scenario?: string) =>
    request<BusinessContinuityPlanResponse>(`/resilience/bcp${toQueryString({ scenario })}`),
  optimizeDrStrategy: (payload: {
    scenario?: string;
    monthly_budget_cad: number;
    max_downtime_minutes: number;
    max_data_loss_minutes: number;
    business_criticality: "critical" | "high" | "medium" | "low";
    min_availability_pct: number;
    disaster_type?: string;
  }) =>
    request<DrOptimizerResponse>("/resilience/optimizer", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  executiveResilience: (scenario?: string) =>
    request<ExecutiveResilienceResponse>(`/resilience/executive${toQueryString({ scenario })}`),
};
