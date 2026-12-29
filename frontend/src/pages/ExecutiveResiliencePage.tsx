import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight, Download, Gauge, ShieldCheck } from "lucide-react";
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
import { useApp } from "@/context/AppContext";
import { api } from "@/lib/api";

export function ExecutiveResiliencePage() {
  const { selectedScenarioSlug } = useApp();

  const execQuery = useQuery({
    queryKey: ["resilience-executive", selectedScenarioSlug],
    queryFn: () => api.executiveResilience(selectedScenarioSlug),
  });

  if (execQuery.isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (execQuery.isError || !execQuery.data) {
    return (
      <ErrorAlert
        message={
          execQuery.error instanceof Error
            ? execQuery.error.message
            : "Failed to load Executive Cloud Resilience Dashboard."
        }
        onRetry={() => void execQuery.refetch()}
      />
    );
  }

  const data = execQuery.data;
  const k = data.kpis;

  return (
    <div className="space-y-6">
      {/* Mathematical Separation Disclosure */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-burgundy/25 bg-brand-blush/50 px-4 py-3 text-xs text-text-primary">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-brand-burgundy shrink-0" />
          <span>{data.distinct_score_notice}</span>
        </div>
        <a
          href={api.reportDownloadUrl("executive_cloud_resilience", "pdf", selectedScenarioSlug)}
          className="inline-flex items-center gap-1.5 font-semibold text-brand-burgundy hover:underline"
        >
          <Download className="h-3.5 w-3.5" />
          Download Executive Resilience PDF
        </a>
      </div>

      {/* Deep Plum Four-Pillar Executive Banner */}
      <div className="rounded-2xl bg-brand-plum p-6 text-white shadow-plum lg:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-widest text-brand-apricot">
              OBSCURA v2.0 Consolidated Board Brief · {data.scenario_name}
            </span>
            <h2 className="mt-1 font-serif text-2xl font-semibold sm:text-3xl">
              Executive Security, Resilience &amp; Financial Exposure
            </h2>
          </div>
          <Link
            to="/reports"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
          >
            All 15 PDF/CSV Reports <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "Cybersecurity Posture",
              val: `${k.security_posture_score}/100`,
              sub: `Security Risk Index: ${k.overall_security_risk}`,
              pill: "Security Model",
            },
            {
              title: "Resilience Readiness",
              val: `${k.resilience_readiness_score}/100`,
              sub: `${k.single_points_of_failure} SPOFs · ${k.backup_coverage_pct}% backup cov`,
              pill: "6-Factor Resilience",
            },
            {
              title: "Business Continuity",
              val: `${k.business_continuity_readiness}/100`,
              sub: `RTO ${k.rto_compliance_pct}% · RPO ${k.rpo_compliance_pct}%`,
              pill: "Continuity Index",
            },
            {
              title: "Estimated ALE (CAD)",
              val: `$${k.estimated_annualized_loss_cad.toLocaleString()}`,
              sub: `4h Downtime Exp: $${k.estimated_downtime_exposure_cad.toLocaleString()}`,
              pill: "Financial Risk",
            },
          ].map((pillar) => (
            <div key={pillar.title} className="rounded-xl bg-white/10 p-4">
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-[9.5px] uppercase text-brand-apricot">
                {pillar.pill}
              </span>
              <p className="mt-2 text-xs text-brand-blush/85">{pillar.title}</p>
              <p className="mt-1 font-serif text-2xl font-bold text-white">{pillar.val}</p>
              <p className="mt-1 font-mono text-[10.5px] text-brand-blush/80">{pillar.sub}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Charts Row 1: Before vs After Improvement + Financial Exposure by Service */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Before-and-After Improvement Projections</CardTitle>
              <CardDescription>
                Independent security, resilience, continuity, and redundancy indices.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.before_after_comparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                <XAxis dataKey="metric" tick={{ fontSize: 11, fill: "#795D70" }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#795D70" }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="current" name="Current" fill="#C99AE5" radius={[6, 6, 0, 0]} />
                <Bar dataKey="projected" name="Projected" fill="#501B3D" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>4-Hour Simulated Financial Exposure by Service (CAD)</CardTitle>
              <CardDescription>Hypothetical revenue exposure across top critical services.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.financial_exposure} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                <XAxis type="number" tick={{ fontSize: 11, fill: "#795D70" }} />
                <YAxis dataKey="service" type="category" width={135} tick={{ fontSize: 10.5, fill: "#350C28" }} />
                <Tooltip />
                <Bar dataKey="four_hour_cad" name="4h Exposure (CAD)" fill="#FFAB65" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2: Cost vs Availability + Utilization Analytics & Recommendations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Cost vs. Availability Across 6 DR Strategies (CAD)</CardTitle>
              <CardDescription>Monthly standby infrastructure spend vs. single-outage downtime cost.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.cost_vs_availability}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5CED7" />
                <XAxis dataKey="strategy" tick={{ fontSize: 10.5, fill: "#795D70" }} />
                <YAxis tick={{ fontSize: 11, fill: "#795D70" }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="monthly_cost_cad" name="Monthly DR Cost (CAD)" fill="#7B2465" radius={[6, 6, 0, 0]} />
                <Bar dataKey="downtime_cost_cad" name="Downtime Cost (CAD)" fill="#9F1D35" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-1.5">
                <Gauge className="h-4 w-4 text-brand-burgundy" />
                Resource Utilization &amp; DR Picks
              </CardTitle>
              <CardDescription>Fleet telemetry and balanced recommendations.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2.5 font-mono">
              <div className="rounded-lg border border-border-subtle bg-bg-primary p-2.5">
                <p className="text-[10px] text-text-muted">Avg CPU</p>
                <p className="font-semibold text-brand-burgundy">{data.utilization_analytics.avg_cpu_pct}%</p>
              </div>
              <div className="rounded-lg border border-border-subtle bg-bg-primary p-2.5">
                <p className="text-[10px] text-text-muted">Avg Memory</p>
                <p className="font-semibold text-brand-burgundy">{data.utilization_analytics.avg_memory_pct}%</p>
              </div>
              <div className="rounded-lg border border-border-subtle bg-bg-primary p-2.5">
                <p className="text-[10px] text-text-muted">Avg Storage</p>
                <p className="font-semibold text-brand-burgundy">{data.utilization_analytics.avg_storage_pct}%</p>
              </div>
              <div className="rounded-lg border border-border-subtle bg-bg-primary p-2.5">
                <p className="text-[10px] text-text-muted">Idle Assets</p>
                <p className="font-semibold text-[#A84A12]">{data.utilization_analytics.underutilized_count}</p>
              </div>
            </div>

            <div className="space-y-2 border-t border-border-subtle pt-3">
              {data.strategy_recommendations.map((rec) => (
                <div key={rec.angle} className="rounded-lg border border-border-subtle bg-bg-primary p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-brand-burgundy">{rec.strategy}</span>
                    <Badge variant="blush">{rec.angle.split(" ")[0]}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-text-secondary">{rec.rationale}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
