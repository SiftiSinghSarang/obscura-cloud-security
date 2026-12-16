import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  Printer,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ObscuraLogo } from "@/components/brand/ObscuraLogo";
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
import { cn, formatUtcTimestamp } from "@/lib/utils";

export function ReportsPage() {
  const { selectedScenarioSlug } = useAppContext();
  const [selectedReportType, setSelectedReportType] = useState<string>("executive_summary");

  const catalogQuery = useQuery({
    queryKey: ["report-catalog"],
    queryFn: () => api.reportCatalog(),
  });

  const previewQuery = useQuery({
    queryKey: ["report-preview", selectedReportType, selectedScenarioSlug],
    queryFn: () => api.reportPreview(selectedReportType, selectedScenarioSlug),
  });

  const pdfUrl = api.reportDownloadUrl(selectedReportType, "pdf", selectedScenarioSlug);
  const csvUrl = api.reportDownloadUrl(selectedReportType, "csv", selectedScenarioSlug);
  const preview = previewQuery.data;

  return (
    <div className="space-y-6">
      {/* Export Actions Bar */}
      <div className="flex flex-wrap items-center justify-end gap-2.5">
        <a
          href={csvUrl}
          download
          className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-card px-4 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-brand-burgundy"
        >
          <FileSpreadsheet className="h-4 w-4 text-brand-purple" />
          Download CSV
        </a>
        <a
          href={pdfUrl}
          download
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-burgundy px-4 py-2 text-xs font-semibold text-white shadow-editorial transition-colors hover:bg-brand-plum"
        >
          <Download className="h-4 w-4" />
          Download PDF Report
        </a>
      </div>

      {/* Report Catalog Grid (8 Report Types) */}
      {catalogQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : catalogQuery.data ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {catalogQuery.data.map((item) => {
            const active = item.report_type === selectedReportType;
            return (
              <button
                key={item.report_type}
                type="button"
                onClick={() => setSelectedReportType(item.report_type)}
                className={cn(
                  "rounded-2xl border p-4 text-left transition-all",
                  active
                    ? "border-brand-burgundy bg-brand-plum text-white shadow-editorial-hover"
                    : "border-border-subtle bg-bg-card text-text-primary shadow-editorial hover:border-brand-burgundy/50",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                      active
                        ? "bg-white/15 text-brand-lavender"
                        : "bg-brand-blush text-brand-burgundy",
                    )}
                  >
                    {item.category}
                  </span>
                  <FileText
                    className={cn(
                      "h-4 w-4",
                      active ? "text-brand-apricot" : "text-text-muted",
                    )}
                  />
                </div>
                <h2 className="mt-2 font-serif text-base font-semibold leading-snug">
                  {item.title}
                </h2>
                <p
                  className={cn(
                    "mt-1 text-[11px] line-clamp-2",
                    active ? "text-brand-blush/85" : "text-text-secondary",
                  )}
                >
                  {item.description}
                </p>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Live Print-Friendly Report Preview */}
      {previewQuery.isError && (
        <ErrorAlert
          message={
            previewQuery.error instanceof Error
              ? previewQuery.error.message
              : "Failed to build report preview."
          }
          onRetry={() => void previewQuery.refetch()}
        />
      )}

      {previewQuery.isLoading ? (
        <Skeleton className="h-[520px] w-full" />
      ) : preview ? (
        <Card className="overflow-hidden border-brand-burgundy/25">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-brand-blush/40 px-6 py-3 text-xs">
            <span className="inline-flex items-center gap-2 font-semibold text-brand-burgundy">
              <Printer className="h-4 w-4" />
              Live Print-Friendly Report Preview — Exact Data Rendered in PDF &amp; CSV Exports
            </span>
            <span className="font-mono text-[11px] text-text-secondary">
              {preview.scenario_name} · Seed {preview.seed} · Generated{" "}
              {formatUtcTimestamp(preview.generated_at)}
            </span>
          </div>

          <CardContent className="p-6 lg:p-8 space-y-6 bg-white/80">
            {/* Simulated Cover Header */}
            <div className="rounded-2xl border border-border-subtle bg-bg-primary p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <ObscuraLogo />
                <Badge variant="neutral">Simulated Synthetic Dataset</Badge>
              </div>
              <div className="pt-2">
                <p className="font-mono text-[11px] uppercase tracking-widest text-brand-purple">
                  OBSCURA · {preview.category} Report
                </p>
                <h2 className="mt-1 font-serif text-3xl font-semibold text-brand-plum">
                  {preview.title}
                </h2>
                <p className="mt-1 text-sm text-text-secondary">{preview.subtitle}</p>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 gap-3 pt-2 md:grid-cols-4">
                {preview.kpis.map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl border border-border-subtle bg-bg-card p-3.5"
                  >
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-text-muted">
                      {kpi.label}
                    </p>
                    <p className="mt-1 font-serif text-xl font-semibold text-brand-burgundy">
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Executive Summary + Preview Chart */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
              <div className="lg:col-span-2 space-y-3">
                <h3 className="font-serif text-xl font-semibold text-brand-plum">
                  1. Executive Summary
                </h3>
                <p className="text-sm leading-relaxed text-text-primary">
                  {preview.executive_summary}
                </p>

                <h3 className="pt-3 font-serif text-xl font-semibold text-brand-plum">
                  2. Recommended Improvements
                </h3>
                <ul className="space-y-2 text-xs text-text-secondary">
                  {preview.recommendations.map((rec, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-burgundy" />
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-3 rounded-2xl border border-border-subtle bg-bg-card p-4">
                <CardHeader className="p-0 pb-3">
                  <div>
                    <CardTitle className="text-base">{preview.chart_title}</CardTitle>
                    <CardDescription>
                      Rendered as crisp vector graphics inside the exported PDF report.
                    </CardDescription>
                  </div>
                </CardHeader>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={preview.chart_data}>
                      <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: "#795D70", fontSize: 11 }} />
                      <YAxis tick={{ fill: "#795D70", fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="value" name="Value" fill="#501B3D" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Preview Table */}
            <div>
              <h3 className="mb-3 font-serif text-xl font-semibold text-brand-plum">
                3. Detailed Records Preview ({preview.table_rows.length} rows included)
              </h3>
              <div className="overflow-x-auto rounded-xl border border-border-subtle">
                <table className="w-full text-left text-xs">
                  <thead className="bg-brand-burgundy text-white text-[10.5px] uppercase tracking-wider">
                    <tr>
                      {preview.table_headers.map((h) => (
                        <th key={h} className="px-3 py-2.5">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {preview.table_rows.slice(0, 12).map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={rIdx % 2 === 1 ? "bg-bg-primary/65" : "bg-white"}
                      >
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={cn(
                              "px-3 py-2",
                              cIdx === 0
                                ? "font-mono text-[11px] font-semibold text-brand-burgundy"
                                : "text-text-primary",
                            )}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Methodology, Limitations & Simulated Disclaimer */}
            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-border-subtle bg-bg-primary/70 p-4 text-xs md:grid-cols-2">
              <div>
                <p className="font-semibold text-brand-plum">Methodology</p>
                <p className="mt-1 leading-relaxed text-text-secondary">{preview.methodology}</p>
              </div>
              <div>
                <p className="font-semibold text-brand-plum">Limitations</p>
                <p className="mt-1 leading-relaxed text-text-secondary">{preview.limitations}</p>
              </div>
              <div className="md:col-span-2 flex items-start gap-2.5 rounded-xl border border-brand-burgundy/25 bg-brand-blush/55 p-3 text-text-primary">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-burgundy" />
                <p>{preview.disclaimer}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
