import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  KeyRound,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ProviderIcon, type CloudProvider } from "@/components/brand/ProviderIcon";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorAlert,
  Skeleton,
} from "@/components/ui/primitives";
import { useApp } from "@/context/AppContext";
import {
  api,
  type IAMIdentityProfile,
  type IAMImprovementRequest,
  type MatrixAccessLevel,
  type ZeroTrustRequest,
} from "@/lib/api";
import { cn, formatUtcTimestamp } from "@/lib/utils";

type IAMTab = "directory" | "matrix" | "zero-trust" | "improvements";

const MATRIX_CELL_STYLES: Record<MatrixAccessLevel, { label: string; classes: string }> = {
  none: {
    label: "No Access",
    classes: "border-border-subtle bg-bg-primary text-text-muted",
  },
  read: {
    label: "Read",
    classes: "border-[#DEC4F2] bg-[#F2E8FA] text-[#6A2A88]",
  },
  write: {
    label: "Write",
    classes: "border-[#F7CCA9] bg-[#FDECE0] text-[#A84A12]",
  },
  admin: {
    label: "Admin",
    classes: "border-[#501B3D]/40 bg-[#501B3D] text-white",
  },
};

export function IdentityAccessPage() {
  const { selectedScenarioSlug } = useApp();
  const prefersReducedMotion = useReducedMotion();

  const [activeTab, setActiveTab] = useState<IAMTab>("directory");
  const [search, setSearch] = useState("");
  const [provider, setProvider] = useState("all");
  const [environment, setEnvironment] = useState("all");
  const [identityType, setIdentityType] = useState("all");
  const [accountStatus, setAccountStatus] = useState("all");
  const [mfaStatus, setMfaStatus] = useState("all");
  const [privilegedOnly, setPrivilegedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [selectedIdentity, setSelectedIdentity] = useState<IAMIdentityProfile | null>(null);

  // Role-Permission Matrix comparison toggle + hovered cell tooltip
  const [compareBaseline, setCompareBaseline] = useState(true);
  const [activeCellTip, setActiveCellTip] = useState<string | null>(null);

  // Zero-Trust Policy Simulator state
  const [ztForm, setZtForm] = useState<Omit<ZeroTrustRequest, "scenario">>({
    identity_uid: "",
    resource_uid: "",
    device_compliance: "compliant",
    mfa_verified: true,
    location_trust: "corporate_trusted",
    requested_access: "read",
    access_time: "business_hours",
  });

  // Reversible IAM Governance Improvement toggles
  const [simControls, setSimControls] = useState<Omit<IAMImprovementRequest, "scenario">>({
    enable_mfa: true,
    complete_access_reviews: true,
    remove_unnecessary_permissions: true,
    deactivate_dormant_accounts: true,
  });

  // Reset pagination & profile drawer on scenario switch
  useEffect(() => {
    setPage(1);
    setSelectedIdentity(null);
  }, [selectedScenarioSlug]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && selectedIdentity) {
        setSelectedIdentity(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedIdentity]);

  const iamQuery = useQuery({
    queryKey: [
      "iam-overview",
      selectedScenarioSlug,
      search.trim(),
      provider,
      environment,
      identityType,
      accountStatus,
      mfaStatus,
      privilegedOnly,
      page,
    ],
    queryFn: () =>
      api.iamOverview({
        scenario: selectedScenarioSlug,
        search: search.trim() || undefined,
        provider,
        environment,
        identity_type: identityType,
        status: accountStatus,
        mfa_status: mfaStatus,
        privileged_only: privilegedOnly,
        page,
        page_size: 15,
      }),
  });

  const matrixQuery = useQuery({
    queryKey: ["iam-matrix", selectedScenarioSlug],
    queryFn: () => api.iamMatrix(selectedScenarioSlug),
  });

  // Sample synthetic resources for Zero-Trust target picker
  const sampleResourcesQuery = useQuery({
    queryKey: ["inventory-zt-options", selectedScenarioSlug],
    queryFn: () =>
      api.inventory({
        scenario: selectedScenarioSlug,
        page: 1,
        page_size: 25,
        sort_by: "risk_score",
        sort_dir: "desc",
      }),
  });

  // Seed default identity & resource selection when data loads
  useEffect(() => {
    const firstId = iamQuery.data?.items[0]?.identity_uid;
    const firstRes = sampleResourcesQuery.data?.items[0]?.resource_uid;
    setZtForm((prev) => ({
      ...prev,
      identity_uid:
        prev.identity_uid &&
        iamQuery.data?.items.some((i) => i.identity_uid === prev.identity_uid)
          ? prev.identity_uid
          : firstId ?? prev.identity_uid,
      resource_uid:
        prev.resource_uid &&
        sampleResourcesQuery.data?.items.some((r) => r.resource_uid === prev.resource_uid)
          ? prev.resource_uid
          : firstRes ?? prev.resource_uid,
    }));
  }, [iamQuery.data, sampleResourcesQuery.data, selectedScenarioSlug]);

  const zeroTrustMutation = useMutation({
    mutationFn: (payload: Omit<ZeroTrustRequest, "scenario">) =>
      api.evaluateZeroTrust({ scenario: selectedScenarioSlug, ...payload }),
  });

  const improvementsQuery = useQuery({
    queryKey: ["iam-improvements", selectedScenarioSlug, simControls],
    queryFn: () =>
      api.simulateIamImprovements({
        scenario: selectedScenarioSlug,
        ...simControls,
      }),
  });

  const data = iamQuery.data;
  const metrics = data?.metrics;

  const governanceBarData = metrics
    ? [
        { name: "MFA Adoption", value: metrics.mfa_adoption_pct, color: "#501B3D" },
        {
          name: "Least Privilege",
          value: metrics.least_privilege_compliance_pct,
          color: "#7B2465",
        },
        {
          name: "Active Accounts",
          value: Math.round(
            (metrics.active_accounts / Math.max(1, metrics.total_identities)) * 100,
          ),
          color: "#C99AE5",
        },
        {
          name: "Reviews Current",
          value: Math.round(
            ((metrics.total_identities - metrics.pending_access_reviews) /
              Math.max(1, metrics.total_identities)) *
              100,
          ),
          color: "#FFAB65",
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        {[
          {
            label: "Total Identities",
            value: metrics?.total_identities ?? 0,
            suffix: "",
            decimals: 0,
            sub: `${metrics?.active_accounts ?? 0} active · ${metrics?.inactive_accounts ?? 0} inactive`,
            icon: Users,
          },
          {
            label: "MFA Adoption",
            value: metrics?.mfa_adoption_pct ?? 0,
            suffix: "%",
            decimals: 1,
            sub: "Fictional human accounts",
            icon: KeyRound,
          },
          {
            label: "Privileged Accounts",
            value: metrics?.privileged_accounts ?? 0,
            suffix: "",
            decimals: 0,
            sub: "Admin & elevated roles",
            icon: ShieldAlert,
          },
          {
            label: "Service Identities",
            value: metrics?.service_identities ?? 0,
            suffix: "",
            decimals: 0,
            sub: "Non-human workloads",
            icon: Bot,
          },
          {
            label: "Pending Reviews",
            value: metrics?.pending_access_reviews ?? 0,
            suffix: "",
            decimals: 0,
            sub: "Overdue (> 90 days)",
            icon: Clock,
          },
          {
            label: "Least-Privilege",
            value: metrics?.least_privilege_compliance_pct ?? 0,
            suffix: "%",
            decimals: 1,
            sub: "No excess permissions",
            icon: ShieldCheck,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-medium text-text-secondary">
                  {item.label}
                </span>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-blush/75 text-brand-burgundy">
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              {iamQuery.isLoading ? (
                <Skeleton className="mt-2 h-8 w-16" />
              ) : (
                <AnimatedCounter
                  value={item.value}
                  decimals={item.decimals}
                  suffix={item.suffix}
                  className="mt-2 block font-serif text-3xl font-semibold text-text-primary leading-none"
                />
              )}
              <p className="mt-1.5 truncate text-[10.5px] text-text-muted">{item.sub}</p>
            </Card>
          );
        })}
      </div>

      {/* Role Distribution & Governance Compliance Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6 p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-lg font-semibold text-text-primary">
                Fictional Role Distribution
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Identity counts across organizational roles (burgundy indicates privileged roles).
              </p>
            </div>
            <Badge variant="blush">{data?.role_distribution?.length ?? 0} roles</Badge>
          </div>
          <div className="mt-4 h-[210px] w-full">
            {iamQuery.isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data?.role_distribution ?? []}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 26, bottom: 0 }}
                >
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="role"
                    axisLine={false}
                    tickLine={false}
                    width={120}
                    tick={{ fill: "#350C28", fontSize: 11 }}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(243, 223, 226, 0.35)" }}
                    contentStyle={{
                      backgroundColor: "#3D0C2E",
                      border: "1px solid rgba(201,154,229,0.3)",
                      borderRadius: "12px",
                      color: "#FFFFFF",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" radius={[0, 8, 8, 0]}>
                    {(data?.role_distribution ?? []).map((entry) => (
                      <Cell
                        key={entry.role}
                        fill={entry.privileged ? "#501B3D" : "#C99AE5"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="lg:col-span-6 p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-lg font-semibold text-text-primary">
                IAM Governance Posture Breakdown
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Real-time percentage compliance across core identity security controls.
              </p>
            </div>
            <Badge variant="secondary">Synthetic IAM</Badge>
          </div>
          <div className="mt-4 h-[210px] w-full">
            {iamQuery.isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={governanceBarData}
                  margin={{ top: 8, right: 16, left: -16, bottom: 0 }}
                >
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#795D70", fontSize: 11 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#93788A", fontSize: 10 }}
                    unit="%"
                  />
                  <Tooltip
                    formatter={(val: number) => [`${val}%`, "Compliance"]}
                    contentStyle={{
                      backgroundColor: "#3D0C2E",
                      border: "1px solid rgba(201,154,229,0.3)",
                      borderRadius: "12px",
                      color: "#FFFFFF",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                    {governanceBarData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      {/* Sub-Module Navigation Tabs */}
      <div className="border-b border-border-subtle">
        <div role="tablist" aria-label="IAM workspace sections" className="flex flex-wrap gap-2">
          {(
            [
              ["directory", "Identity Directory & Profiles"],
              ["matrix", "Role-Permission Matrix"],
              ["zero-trust", "Zero-Trust Policy Simulator"],
              ["improvements", "Governance Improvements"],
            ] as const
          ).map(([tabKey, label]) => {
            const active = activeTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tabKey)}
                className={cn(
                  "relative px-4 py-3 text-xs font-semibold transition-colors",
                  active
                    ? "text-brand-burgundy"
                    : "text-text-secondary hover:text-text-primary",
                )}
              >
                {label}
                {active && (
                  <span className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-brand-burgundy" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: SEARCHABLE IDENTITY DIRECTORY */}
      {activeTab === "directory" && (
        <Card>
          <CardContent className="space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[230px] flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
                <input
                  type="text"
                  aria-label="Search fictional identities"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by identity name, UID, role, or department..."
                  className="w-full rounded-lg border border-border-subtle bg-bg-primary py-2 pl-9 pr-3 text-xs text-text-primary placeholder:text-text-muted focus:border-brand-burgundy focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter identities by provider"
                value={provider}
                onChange={(e) => {
                  setProvider(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary"
              >
                <option value="all">All Providers</option>
                <option value="aws">AWS</option>
                <option value="azure">Azure</option>
                <option value="gcp">GCP</option>
              </select>

              <select
                aria-label="Filter identities by environment"
                value={environment}
                onChange={(e) => {
                  setEnvironment(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary"
              >
                <option value="all">All Environments</option>
                <option value="prod">Production</option>
                <option value="test">Testing</option>
                <option value="dev">Development</option>
              </select>

              <select
                aria-label="Filter identities by type"
                value={identityType}
                onChange={(e) => {
                  setIdentityType(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary"
              >
                <option value="all">All Types</option>
                <option value="user">Human Accounts</option>
                <option value="service_identity">Service Identities</option>
              </select>

              <select
                aria-label="Filter identities by MFA"
                value={mfaStatus}
                onChange={(e) => {
                  setMfaStatus(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary"
              >
                <option value="all">All MFA</option>
                <option value="enabled">MFA Enabled</option>
                <option value="disabled">MFA Missing</option>
                <option value="unknown">MFA Unknown</option>
              </select>

              <select
                aria-label="Filter identities by status"
                value={accountStatus}
                onChange={(e) => {
                  setAccountStatus(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs font-medium text-text-primary"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs font-medium text-text-primary">
                <input
                  type="checkbox"
                  checked={privilegedOnly}
                  onChange={(e) => {
                    setPrivilegedOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="accent-brand-burgundy"
                />
                Privileged Only
              </label>
            </div>

            {iamQuery.isError ? (
              <ErrorAlert
                message={
                  iamQuery.error instanceof Error
                    ? iamQuery.error.message
                    : "Unable to load identities."
                }
                onRetry={() => void iamQuery.refetch()}
              />
            ) : iamQuery.isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-11 w-full" />
                <Skeleton className="h-11 w-full" />
                <Skeleton className="h-11 w-full" />
              </div>
            ) : data && data.items.length > 0 ? (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border-subtle bg-bg-primary/60 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                      <tr>
                        <th className="py-3 pl-4 pr-3">Fictional Identity</th>
                        <th className="py-3 px-3">Department &amp; Role</th>
                        <th className="py-3 px-3">Provider</th>
                        <th className="py-3 px-3">MFA</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-3">Access Review</th>
                        <th className="py-3 pl-3 pr-4 text-right">Governance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {data.items.map((ident) => (
                        <tr
                          key={ident.identity_uid}
                          onClick={() => setSelectedIdentity(ident)}
                          className="cursor-pointer transition-colors hover:bg-bg-primary/75"
                        >
                          <td className="py-3.5 pl-4 pr-3">
                            <p className="font-semibold text-text-primary">{ident.name}</p>
                            <p className="mt-0.5 font-mono text-[11px] text-text-muted">
                              {ident.identity_uid} ·{" "}
                              {ident.identity_type === "service_identity" ? "Service" : "User"}
                            </p>
                          </td>
                          <td className="py-3.5 px-3">
                            <p className="font-medium text-text-primary">{ident.assigned_role}</p>
                            <p className="text-[11px] text-text-muted">{ident.department}</p>
                          </td>
                          <td className="py-3.5 px-3">
                            <ProviderIcon
                              provider={ident.provider as CloudProvider}
                              showLabel
                            />
                          </td>
                          <td className="py-3.5 px-3">
                            {ident.mfa_enabled === true ? (
                              <Badge variant="secure">Enabled</Badge>
                            ) : ident.mfa_enabled === false ? (
                              <Badge variant="critical">Disabled</Badge>
                            ) : (
                              <Badge variant="blush">Unknown</Badge>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            <Badge
                              variant={ident.status === "active" ? "neutral" : "medium"}
                              className="capitalize"
                            >
                              {ident.status}
                            </Badge>
                          </td>
                          <td className="py-3.5 px-3 font-mono text-[11px]">
                            {ident.review_overdue ? (
                              <span className="font-semibold text-[#9F1D35]">Overdue</span>
                            ) : (
                              <span className="text-[#216944]">Current</span>
                            )}
                          </td>
                          <td className="py-3.5 pl-3 pr-4 text-right">
                            <Badge
                              variant={
                                ident.governance_status === "compliant"
                                  ? "secure"
                                  : ident.governance_status === "review_required"
                                    ? "medium"
                                    : "critical"
                              }
                              className="capitalize"
                            >
                              {ident.governance_status.replace("_", " ")}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between border-t border-border-subtle pt-4 text-xs text-text-secondary">
                  <span>
                    Showing{" "}
                    <strong className="font-mono text-text-primary">
                      {(data.page - 1) * data.page_size + 1}–
                      {Math.min(data.page * data.page_size, data.total)}
                    </strong>{" "}
                    of <strong className="font-mono text-text-primary">{data.total}</strong>{" "}
                    fictional identities
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      disabled={data.page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Previous
                    </Button>
                    <span className="font-mono text-[11px]">
                      Page {data.page} / {data.total_pages}
                    </span>
                    <Button
                      size="sm"
                      disabled={data.page >= data.total_pages}
                      onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <EmptyState
                title="No fictional identities match these filters"
                description="Clear or adjust your provider, MFA, or role filters to view identities."
              />
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 2: INTERACTIVE ROLE-PERMISSION MATRIX */}
      {activeTab === "matrix" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Interactive Role-Permission Matrix</CardTitle>
              <p className="mt-0.5 text-xs text-text-secondary">
                Compare assigned synthetic entitlements across organizational roles against
                least-privilege business requirements.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border-subtle bg-bg-primary px-3.5 py-1.5 text-xs font-semibold text-brand-burgundy">
              <input
                type="checkbox"
                checked={compareBaseline}
                onChange={(e) => setCompareBaseline(e.target.checked)}
                className="accent-brand-burgundy"
              />
              Compare vs Business Requirements
            </label>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Color Legend */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-primary/65 px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                {(["none", "read", "write", "admin"] as const).map((lvl) => (
                  <span
                    key={lvl}
                    className={cn(
                      "rounded-md border px-2.5 py-0.5 text-[11px] font-semibold",
                      MATRIX_CELL_STYLES[lvl].classes,
                    )}
                  >
                    {MATRIX_CELL_STYLES[lvl].label}
                  </span>
                ))}
              </div>
              {compareBaseline && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#9F1D35]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Dashed crimson border = Exceeds business requirement
                </span>
              )}
            </div>

            {matrixQuery.isLoading ? (
              <Skeleton className="h-64 w-full" />
            ) : matrixQuery.data ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-separate border-spacing-y-2">
                  <thead>
                    <tr className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                      <th className="pb-2 pr-4">Organizational Role</th>
                      {matrixQuery.data.categories.map((cat) => (
                        <th key={cat.key} className="pb-2 px-2 text-center">
                          {cat.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {matrixQuery.data.rows.map((row) => (
                      <tr key={row.role}>
                        <td className="pr-4 py-1">
                          <p className="font-semibold text-text-primary">{row.role}</p>
                          <p className="text-[11px] text-text-muted">
                            {row.department} · {row.identity_count} accounts
                          </p>
                        </td>
                        {row.cells.map((cell) => {
                          const style = MATRIX_CELL_STYLES[cell.assigned_level];
                          const highlightOver = compareBaseline && cell.over_privileged;
                          return (
                            <td key={cell.category_key} className="px-1.5 py-1 text-center">
                              <button
                                type="button"
                                title={cell.tooltip}
                                onMouseEnter={() => setActiveCellTip(cell.tooltip)}
                                onFocus={() => setActiveCellTip(cell.tooltip)}
                                onClick={() => setActiveCellTip(cell.tooltip)}
                                className={cn(
                                  "w-full rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-all hover:scale-[1.02]",
                                  style.classes,
                                  highlightOver &&
                                    "ring-2 ring-[#9F1D35] ring-offset-1 ring-offset-[#FFFAF8] border-dashed",
                                )}
                              >
                                <div>{style.label}</div>
                                {highlightOver && (
                                  <div className="mt-0.5 font-mono text-[9.5px] opacity-90">
                                    req: {cell.required_level}
                                  </div>
                                )}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {activeCellTip && (
              <div className="rounded-xl border border-brand-lavender/55 bg-[#F8F1FA] px-4 py-3 text-xs text-text-primary">
                <strong className="text-brand-burgundy">Permission Insight:</strong>{" "}
                {activeCellTip}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: EDUCATIONAL ZERO-TRUST POLICY SIMULATOR */}
      {activeTab === "zero-trust" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>Zero-Trust Access Context</CardTitle>
              <Badge variant="secondary">Educational PDP</Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label
                  htmlFor="zt-identity"
                  className="block text-xs font-medium text-text-secondary"
                >
                  Fictional Employee / Identity
                </label>
                <select
                  id="zt-identity"
                  value={ztForm.identity_uid}
                  onChange={(e) =>
                    setZtForm((prev) => ({ ...prev, identity_uid: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary"
                >
                  {(data?.items ?? []).map((ident) => (
                    <option key={ident.identity_uid} value={ident.identity_uid}>
                      {ident.name} — {ident.assigned_role} ({ident.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="zt-resource"
                  className="block text-xs font-medium text-text-secondary"
                >
                  Requested Synthetic Resource
                </label>
                <select
                  id="zt-resource"
                  value={ztForm.resource_uid}
                  onChange={(e) =>
                    setZtForm((prev) => ({ ...prev, resource_uid: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary"
                >
                  {(sampleResourcesQuery.data?.items ?? []).map((res) => (
                    <option key={res.resource_uid} value={res.resource_uid}>
                      {res.name} ({res.environment.toUpperCase()} · {res.data_sensitivity})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="zt-device"
                    className="block text-xs font-medium text-text-secondary"
                  >
                    Device Compliance
                  </label>
                  <select
                    id="zt-device"
                    value={ztForm.device_compliance}
                    onChange={(e) =>
                      setZtForm((prev) => ({
                        ...prev,
                        device_compliance: e.target.value as ZeroTrustRequest["device_compliance"],
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs text-text-primary"
                  >
                    <option value="compliant">Managed &amp; Compliant</option>
                    <option value="unmanaged">Unmanaged Device</option>
                    <option value="non_compliant">Non-Compliant</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="zt-mfa"
                    className="block text-xs font-medium text-text-secondary"
                  >
                    MFA Verification
                  </label>
                  <select
                    id="zt-mfa"
                    value={ztForm.mfa_verified ? "verified" : "missing"}
                    onChange={(e) =>
                      setZtForm((prev) => ({
                        ...prev,
                        mfa_verified: e.target.value === "verified",
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs text-text-primary"
                  >
                    <option value="verified">MFA Verified</option>
                    <option value="missing">Not Verified</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="zt-location"
                    className="block text-xs font-medium text-text-secondary"
                  >
                    Location Trust
                  </label>
                  <select
                    id="zt-location"
                    value={ztForm.location_trust}
                    onChange={(e) =>
                      setZtForm((prev) => ({
                        ...prev,
                        location_trust: e.target.value as ZeroTrustRequest["location_trust"],
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs text-text-primary"
                  >
                    <option value="corporate_trusted">Corporate Trusted</option>
                    <option value="known_remote">Known Remote VPN</option>
                    <option value="untrusted_external">Untrusted External</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="zt-access"
                    className="block text-xs font-medium text-text-secondary"
                  >
                    Requested Access Level
                  </label>
                  <select
                    id="zt-access"
                    value={ztForm.requested_access}
                    onChange={(e) =>
                      setZtForm((prev) => ({
                        ...prev,
                        requested_access: e.target.value as ZeroTrustRequest["requested_access"],
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-2 text-xs text-text-primary"
                  >
                    <option value="read">Read</option>
                    <option value="write">Write</option>
                    <option value="admin">Administrative</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="zt-time"
                  className="block text-xs font-medium text-text-secondary"
                >
                  Time of Access
                </label>
                <select
                  id="zt-time"
                  value={ztForm.access_time}
                  onChange={(e) =>
                    setZtForm((prev) => ({
                      ...prev,
                      access_time: e.target.value as ZeroTrustRequest["access_time"],
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs text-text-primary"
                >
                  <option value="business_hours">Standard Business Hours</option>
                  <option value="after_hours">After Hours (Off-Shift)</option>
                  <option value="maintenance_window">Approved Maintenance Window</option>
                </select>
              </div>

              <Button
                variant="primary"
                className="w-full py-2.5"
                disabled={!ztForm.identity_uid || !ztForm.resource_uid || zeroTrustMutation.isPending}
                onClick={() => zeroTrustMutation.mutate(ztForm)}
              >
                <ShieldCheck className="h-4 w-4" />
                {zeroTrustMutation.isPending
                  ? "Evaluating Policies..."
                  : "Evaluate Access Decision"}
              </Button>

              <p className="text-[11px] leading-relaxed text-text-muted">
                Educational Zero-Trust Policy Decision Point (PDP) simulation using purely
                synthetic identities and resources.
              </p>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle>Explainable Access Decision</CardTitle>
              {zeroTrustMutation.data && (
                <Badge
                  variant={
                    zeroTrustMutation.data.decision === "allow"
                      ? "secure"
                      : zeroTrustMutation.data.decision === "deny"
                        ? "critical"
                        : "high"
                  }
                >
                  Contextual Risk: {zeroTrustMutation.data.contextual_risk_score.toFixed(0)}/100
                </Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              {zeroTrustMutation.data ? (
                <>
                  <div
                    className={cn(
                      "rounded-2xl border p-5",
                      zeroTrustMutation.data.decision === "allow"
                        ? "border-[#BEDEC9] bg-[#E8F3EC]"
                        : zeroTrustMutation.data.decision === "deny"
                          ? "border-[#EDBBC4] bg-[#FBE3E6]"
                          : "border-[#F7CCA9] bg-[#FDECE0]",
                    )}
                  >
                    <div className="flex items-center gap-3">
                      {zeroTrustMutation.data.decision === "allow" ? (
                        <CheckCircle2 className="h-7 w-7 text-[#216944]" />
                      ) : zeroTrustMutation.data.decision === "deny" ? (
                        <XCircle className="h-7 w-7 text-[#9F1D35]" />
                      ) : (
                        <AlertTriangle className="h-7 w-7 text-[#A84A12]" />
                      )}
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-text-secondary">
                          Zero-Trust Decision
                        </p>
                        <h3 className="font-serif text-2xl font-semibold text-text-primary">
                          {zeroTrustMutation.data.decision_label}
                        </h3>
                      </div>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-text-primary">
                      {zeroTrustMutation.data.summary}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                      Policy Evaluation Breakdown (7 Contextual Rules)
                    </p>
                    {zeroTrustMutation.data.policy_checks.map((chk) => (
                      <div
                        key={chk.rule_id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-border-subtle bg-bg-primary/65 px-4 py-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-text-primary">
                            <span className="mr-1.5 font-mono text-[11px] text-brand-purple">
                              {chk.rule_id}
                            </span>
                            {chk.rule_name}
                          </p>
                          <p className="mt-0.5 text-text-secondary">{chk.explanation}</p>
                        </div>
                        <Badge
                          variant={
                            chk.outcome === "pass"
                              ? "secure"
                              : chk.outcome === "block"
                                ? "critical"
                                : "high"
                          }
                          className="shrink-0 uppercase"
                        >
                          {chk.outcome === "step_up" ? "Verify" : chk.outcome}
                        </Badge>
                      </div>
                    ))}
                  </div>

                  <p className="text-[11px] text-text-muted">
                    {zeroTrustMutation.data.educational_disclaimer}
                  </p>
                </>
              ) : (
                <EmptyState
                  title="Select context and evaluate a Zero-Trust request"
                  description="Choose a fictional employee, synthetic target resource, device compliance, MFA status, and network trust on the left to inspect how Zero-Trust rules compute Allow, Require Additional Verification, or Deny."
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: REVERSIBLE IAM GOVERNANCE IMPROVEMENTS */}
      {activeTab === "improvements" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>Simulated Governance Actions</CardTitle>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setSimControls({
                    enable_mfa: false,
                    complete_access_reviews: false,
                    remove_unnecessary_permissions: false,
                    deactivate_dormant_accounts: false,
                  })
                }
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {(
                [
                  [
                    "enable_mfa",
                    "Enable MFA for Fictional Accounts",
                    "Enroll all non-compliant human identities in MFA.",
                  ],
                  [
                    "complete_access_reviews",
                    "Complete Overdue Access Reviews",
                    "Certify entitlements overdue beyond 90 days.",
                  ],
                  [
                    "remove_unnecessary_permissions",
                    "Remove Unnecessary Mock Permissions",
                    "Strip wildcard admin and KMS grants to enforce least privilege.",
                  ],
                  [
                    "deactivate_dormant_accounts",
                    "Deactivate Fictional Dormant Accounts",
                    "Suspend synthetic accounts inactive for > 90 days.",
                  ],
                ] as const
              ).map(([key, title, desc]) => (
                <label
                  key={key}
                  className={cn(
                    "flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-4 transition-colors",
                    simControls[key]
                      ? "border-brand-burgundy bg-brand-blush/45"
                      : "border-border-subtle bg-bg-primary hover:border-border-strong",
                  )}
                >
                  <div>
                    <p className="text-xs font-semibold text-text-primary">{title}</p>
                    <p className="mt-0.5 text-[11px] text-text-secondary">{desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={simControls[key]}
                    onChange={() =>
                      setSimControls((prev) => ({ ...prev, [key]: !prev[key] }))
                    }
                    className="mt-0.5 h-4 w-4 accent-brand-burgundy"
                  />
                </label>
              ))}
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle>Before vs. Simulated IAM Governance</CardTitle>
              {improvementsQuery.data && (
                <Badge variant="accent">
                  +{improvementsQuery.data.governance_score_delta.toFixed(1)} pts projected
                </Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-5">
              {improvementsQuery.isLoading ? (
                <Skeleton className="h-48 w-full" />
              ) : improvementsQuery.data ? (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-2xl border border-border-subtle bg-bg-primary p-5">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-text-muted">
                        Baseline State
                      </p>
                      <p className="mt-2 font-serif text-4xl font-semibold text-text-primary">
                        {improvementsQuery.data.current.iam_governance_score.toFixed(1)}
                        <span className="ml-1 text-base font-normal text-text-muted">/ 100</span>
                      </p>
                      <dl className="mt-4 space-y-2 text-xs text-text-secondary">
                        <div className="flex justify-between">
                          <dt>MFA Adoption</dt>
                          <dd className="font-mono text-text-primary">
                            {improvementsQuery.data.current.mfa_adoption_pct.toFixed(1)}%
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Least-Privilege Compliance</dt>
                          <dd className="font-mono text-text-primary">
                            {improvementsQuery.data.current.least_privilege_compliance_pct.toFixed(
                              1,
                            )}
                            %
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Pending Access Reviews</dt>
                          <dd className="font-mono text-[#9F1D35]">
                            {improvementsQuery.data.current.pending_access_reviews}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Dormant Accounts</dt>
                          <dd className="font-mono text-text-primary">
                            {improvementsQuery.data.current.dormant_active_risk_count}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="rounded-2xl bg-brand-plum p-5 text-white shadow-plum">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand-blush/80">
                          Simulated State
                        </p>
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-apricot/20 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-apricot">
                          <Sparkles className="h-3 w-3" />+
                          {improvementsQuery.data.governance_score_delta.toFixed(1)} pts
                        </span>
                      </div>
                      <p className="mt-2 font-serif text-4xl font-semibold text-white">
                        <AnimatedCounter
                          value={improvementsQuery.data.simulated.iam_governance_score}
                          decimals={1}
                        />
                        <span className="ml-1 text-base font-normal text-brand-blush/70">
                          / 100
                        </span>
                      </p>
                      <dl className="mt-4 space-y-2 text-xs text-brand-blush/85">
                        <div className="flex justify-between">
                          <dt>MFA Adoption</dt>
                          <dd className="font-mono text-white">
                            {improvementsQuery.data.simulated.mfa_adoption_pct.toFixed(1)}%
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Least-Privilege Compliance</dt>
                          <dd className="font-mono text-white">
                            {improvementsQuery.data.simulated.least_privilege_compliance_pct.toFixed(
                              1,
                            )}
                            %
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Pending Access Reviews</dt>
                          <dd className="font-mono text-brand-apricot">
                            {improvementsQuery.data.simulated.pending_access_reviews}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Dormant Accounts</dt>
                          <dd className="font-mono text-white">
                            {improvementsQuery.data.simulated.dormant_active_risk_count}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-bg-elevated/65 px-4 py-3 text-xs">
                    <span>
                      Affected Identities:{" "}
                      <strong className="font-mono text-text-primary">
                        {improvementsQuery.data.affected_identities}
                      </strong>
                    </span>
                    <span>
                      Simulated Effort:{" "}
                      <strong className="font-mono text-text-primary">
                        {improvementsQuery.data.estimated_effort_hours}h
                      </strong>
                    </span>
                  </div>

                  <p className="text-[11px] text-text-muted">
                    {improvementsQuery.data.reversible_notice}
                  </p>
                </>
              ) : null}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Identity Profile Slide-Over Panel */}
      <AnimatePresence>
        {selectedIdentity && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div
              className="fixed inset-0 bg-brand-plum/35 backdrop-blur-xs"
              onClick={() => setSelectedIdentity(null)}
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Fictional identity profile"
              initial={prefersReducedMotion ? false : { x: "100%" }}
              animate={{ x: 0 }}
              exit={prefersReducedMotion ? undefined : { x: "100%" }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-border-subtle bg-bg-primary shadow-plum"
            >
              <div className="flex items-start justify-between gap-4 border-b border-border-subtle bg-bg-card px-6 py-5">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-text-muted">
                    Fictional Identity Profile
                  </p>
                  <h2 className="mt-1 font-serif text-2xl font-semibold text-text-primary">
                    {selectedIdentity.name}
                  </h2>
                  <p className="mt-0.5 font-mono text-xs text-text-secondary">
                    {selectedIdentity.identity_uid}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedIdentity(null)}
                  aria-label="Close identity profile"
                  className="rounded-full border border-border-subtle bg-bg-primary p-2 text-text-secondary hover:border-border-strong hover:text-brand-burgundy"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
                <div className="rounded-2xl bg-brand-plum p-5 text-white shadow-plum">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <UserCheck className="h-5 w-5 text-brand-apricot" />
                      <div>
                        <p className="font-serif text-lg font-semibold">
                          {selectedIdentity.assigned_role}
                        </p>
                        <p className="text-brand-blush/80">{selectedIdentity.department}</p>
                      </div>
                    </div>
                    <Badge
                      variant={
                        selectedIdentity.governance_status === "compliant"
                          ? "secure"
                          : selectedIdentity.governance_status === "review_required"
                            ? "medium"
                            : "critical"
                      }
                      className="capitalize"
                    >
                      {selectedIdentity.governance_status.replace("_", " ")}
                    </Badge>
                  </div>
                </div>

                <div className="rounded-xl border border-border-subtle bg-bg-card p-5">
                  <h3 className="font-serif text-base font-semibold text-text-primary">
                    Account &amp; Lifecycle Details
                  </h3>
                  <dl className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <dt className="text-text-muted">Provider &amp; Env</dt>
                      <dd className="mt-0.5 font-mono text-text-primary uppercase">
                        {selectedIdentity.provider} · {selectedIdentity.environment}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-muted">MFA Status</dt>
                      <dd className="mt-0.5 font-semibold text-text-primary">
                        {selectedIdentity.mfa_enabled === true
                          ? "Enabled"
                          : selectedIdentity.mfa_enabled === false
                            ? "Disabled"
                            : "Unknown"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-muted">Account Created</dt>
                      <dd className="mt-0.5 font-mono text-[11px] text-text-primary">
                        {formatUtcTimestamp(selectedIdentity.created_at).slice(0, 10)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-muted">Last Simulated Activity</dt>
                      <dd className="mt-0.5 font-mono text-[11px] text-text-primary">
                        {selectedIdentity.last_activity_at
                          ? formatUtcTimestamp(selectedIdentity.last_activity_at).slice(0, 10)
                          : "Unknown"}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-xl border border-border-subtle bg-bg-card p-5 space-y-3">
                  <h3 className="font-serif text-base font-semibold text-text-primary">
                    Assigned Permissions
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedIdentity.permissions.map((perm) => {
                      const isExcess = selectedIdentity.unnecessary_permissions.includes(perm);
                      return (
                        <Badge key={perm} variant={isExcess ? "critical" : "neutral"}>
                          <span className="font-mono">{perm}</span>
                          {isExcess && " (excess)"}
                        </Badge>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-border-subtle bg-bg-card p-5 space-y-3">
                  <h3 className="font-serif text-base font-semibold text-text-primary">
                    Access Review History
                  </h3>
                  <div className="space-y-2.5">
                    {selectedIdentity.review_history.map((rev, idx) => (
                      <div
                        key={`${rev.review_date}-${idx}`}
                        className="rounded-xl border border-border-subtle bg-bg-primary/65 p-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[11px] font-semibold text-brand-burgundy">
                            {rev.review_date}
                          </span>
                          <Badge
                            variant={rev.outcome === "Certified" ? "secure" : "medium"}
                          >
                            {rev.outcome}
                          </Badge>
                        </div>
                        <p className="mt-1 text-text-primary">{rev.notes}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-text-muted">
                          Reviewer: {rev.reviewer}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {selectedIdentity.linked_resource_uid && (
                  <Link
                    to={`/inventory?resource=${encodeURIComponent(
                      selectedIdentity.linked_resource_uid,
                    )}`}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-burgundy px-4 py-2.5 text-xs font-semibold text-white hover:bg-brand-plum"
                  >
                    Inspect Linked Cloud Identity Asset <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
