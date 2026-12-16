import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Clock, Repeat, TrendingUp } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorAlert,
  Skeleton,
} from "@/components/ui/primitives";
import { useAppContext } from "@/context/AppContext";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const WINDOWS = [7, 30, 90] as const;

export function AnalyticsPage() {
  const { selectedScenarioSlug } = useAppContext();
  const [days, setDays] = useState<7 | 30 | 90>(90);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["analytics-overview", selectedScenarioSlug, days],
    queryFn: () => api.analyticsOverview({ scenario: selectedScenarioSlug, days }),
  });

  return (
    <div className="space-y-6">
      {/* Window Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Analytics time range"
          className="inline-flex rounded-xl border border-border-subtle bg-bg-card p-1"
        >
          {WINDOWS.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setDays(w)}
              className={cn(
                "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
                days === w
                  ? "bg-brand-burgundy text-white"
                  : "text-text-secondary hover:text-text-primary",
              )}
            >
              {w} Days
            </button>
          ))}
        </div>
      </div>

      {isError && (
        <ErrorAlert
          message={error instanceof Error ? error.message : "Failed to load analytics."}
          onRetry={() => void refetch()}
        />
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="bg-brand-plum text-white border-brand-plum">
              <CardContent className="pt-5">
                <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-brand-lavender">
                  <span>Posture Score ({days}d)</span>
                  <TrendingUp className="h-4 w-4 text-brand-apricot" />
                </div>
                <p className="mt-1 font-serif text-3xl font-semibold">
                  {data.summary.current_posture_score.toFixed(1)}
                  <span className="ml-1.5 font-mono text-xs text-brand-apricot">
                    ({data.summary.posture_delta_window >= 0 ? "+" : ""}
                    {data.summary.posture_delta_window.toFixed(1)})
                  </span>
                </p>
                <p className="mt-1 text-xs text-brand-blush/80">
                  Policy coverage: {data.summary.current_compliance_pct.toFixed(1)}%
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-text-muted">
                  <span>Mean Time to Remediation</span>
                  <Clock className="h-4 w-4 text-brand-burgundy" />
                </div>
                <p className="mt-1 font-serif text-3xl font-semibold text-brand-burgundy">
                  {data.summary.avg_mttr_hours.toFixed(1)}h
                </p>
                <p className="mt-1 text-xs text-text-secondary">
                  Averaged across {days}-day synthetic history
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-text-muted">
                  <span>Finding Recurrence Rate</span>
                  <Repeat className="h-4 w-4 text-brand-burgundy" />
                </div>
                <p className="mt-1 font-serif text-3xl font-semibold text-brand-burgundy">
                  {data.summary.recurrence_rate_pct.toFixed(1)}%
                </p>
                <p className="mt-1 text-xs text-text-secondary">
                  {data.summary.total_recurred_window} recurred /{" "}
                  {data.summary.total_resolved_window} resolved
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-text-muted">
                  <span>Active vs. Resolved</span>
                  <Activity className="h-4 w-4 text-brand-burgundy" />
                </div>
                <p className="mt-1 font-serif text-3xl font-semibold text-brand-burgundy">
                  {data.summary.current_open_findings}
                </p>
                <p className="mt-1 text-xs text-text-secondary">
                  {data.summary.current_resolved_findings} resolved in dataset (seed {data.seed})
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Primary Trend Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>{days}-Day Security Posture Trend</CardTitle>
                  <CardDescription>
                    Overall posture score and risk index trajectories.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.time_series}>
                      <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fill: "#795D70", fontSize: 10.5 }}
                        tickFormatter={(v: string) => v.slice(5)}
                      />
                      <YAxis domain={[0, 100]} tick={{ fill: "#795D70", fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Area
                        type="monotone"
                        dataKey="posture_score"
                        name="Posture Score"
                        stroke="#501B3D"
                        fill="#C99AE5"
                        fillOpacity={0.28}
                        strokeWidth={2.5}
                      />
                      <Line
                        type="monotone"
                        dataKey="overall_risk_score"
                        name="Risk Index"
                        stroke="#FFAB65"
                        strokeWidth={2}
                        dot={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Control Coverage Trends (Compliance, Encryption &amp; MFA)</CardTitle>
                  <CardDescription>
                    Internally consistent multi-control adoption curves over {days} days.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.time_series}>
                      <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fill: "#795D70", fontSize: 10.5 }}
                        tickFormatter={(v: string) => v.slice(5)}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fill: "#795D70", fontSize: 11 }}
                      />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="compliance_pct" name="Policy Compliance %" stroke="#501B3D" strokeWidth={2.2} dot={false} />
                      <Line type="monotone" dataKey="encryption_pct" name="Encryption %" stroke="#7B2465" strokeWidth={2.2} dot={false} />
                      <Line type="monotone" dataKey="mfa_pct" name="MFA Adoption %" stroke="#FFAB65" strokeWidth={2.2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Provider Comparison & MTTR vs SLA */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Findings &amp; Posture by Cloud Provider</CardTitle>
                  <CardDescription>
                    Cross-cloud comparison of open findings and posture score across AWS, Azure, and GCP.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.findings_by_provider}>
                      <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="provider" tick={{ fill: "#795D70", fontSize: 11 }} />
                      <YAxis tick={{ fill: "#795D70", fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="critical_findings" name="Critical" fill="#9F1D35" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="high_findings" name="High" fill="#FFAB65" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="medium_findings" name="Medium" fill="#7B2465" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Mean Time to Remediation vs. Target SLA (Hours)</CardTitle>
                  <CardDescription>
                    Simulated MTTR per severity tier compared against internal remediation targets.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.mttr_by_severity}>
                      <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="severity" tick={{ fill: "#795D70", fontSize: 11 }} />
                      <YAxis tick={{ fill: "#795D70", fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="mttr_hours" name="Measured MTTR (h)" fill="#501B3D" radius={[5, 5, 0, 0]} />
                      <Bar dataKey="target_hours" name="Target SLA (h)" fill="#C99AE5" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Security Improvement Effectiveness Table */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Security Improvement Effectiveness by Control Domain</CardTitle>
                <CardDescription>
                  Measured resolution rate and risk points retired across each defensive domain.
                </CardDescription>
              </div>
              <Badge variant="neutral">{data.improvement_effectiveness.length} domains</Badge>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border-subtle text-[10.5px] uppercase tracking-wider text-text-muted">
                    <tr>
                      <th className="py-2.5 pr-3">Control Domain</th>
                      <th className="py-2.5 pr-3 text-right">Resolved</th>
                      <th className="py-2.5 pr-3 text-right">Open</th>
                      <th className="py-2.5 pr-3 text-right">Resolution Rate</th>
                      <th className="py-2.5 pr-3 text-right">Risk Retired</th>
                      <th className="py-2.5 text-right">Remaining Risk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {data.improvement_effectiveness.map((row) => (
                      <tr key={row.category} className="hover:bg-bg-primary/60">
                        <td className="py-2.5 pr-3 font-semibold text-text-primary">{row.label}</td>
                        <td className="py-2.5 pr-3 text-right font-mono text-emerald-700">
                          {row.resolved_findings}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-text-secondary">
                          {row.open_findings}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono font-semibold text-brand-burgundy">
                          {row.resolution_rate_pct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono">
                          {row.risk_points_reduced.toFixed(1)} pts
                        </td>
                        <td className="py-2.5 text-right font-mono text-text-muted">
                          {row.remaining_risk_points.toFixed(1)} pts
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
