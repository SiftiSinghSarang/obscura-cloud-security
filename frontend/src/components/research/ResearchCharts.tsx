import { useRef } from "react";
import { toPng } from "html-to-image";
import { Download } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/primitives";
import {
  ALGO_COLORS,
  ALGO_LABELS,
} from "@/components/research/constants";
import type { ResearchAlgorithmKey, ResearchChartsBundle } from "@/lib/api";

function DownloadableChartCard({
  title,
  description,
  filename,
  children,
}: {
  title: string;
  description: string;
  filename: string;
  children: React.ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  const exportPng = async () => {
    if (!containerRef.current) return;
    try {
      const dataUrl = await toPng(containerRef.current, {
        backgroundColor: "#FFFAF8",
        pixelRatio: 2,
      });
      const link = document.createElement("a");
      link.download = `${filename}.png`;
      link.href = dataUrl;
      link.click();
    } catch {
      // Fallback ignored in jsdom test environments
    }
  };

  const exportSvg = () => {
    const svgEl = containerRef.current?.querySelector("svg");
    if (!svgEl) return;
    const serialized = new XMLSerializer().serializeToString(svgEl);
    const blob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = `${filename}.svg`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="text-base">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void exportPng()}
            title="Download high-resolution PNG"
            className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-bg-primary px-2 py-1 font-mono text-[10px] font-semibold text-text-secondary hover:border-brand-burgundy hover:text-brand-burgundy"
          >
            <Download className="h-3 w-3" /> PNG
          </button>
          <button
            type="button"
            onClick={exportSvg}
            title="Download vector SVG"
            className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-bg-primary px-2 py-1 font-mono text-[10px] font-semibold text-text-secondary hover:border-brand-burgundy hover:text-brand-burgundy"
          >
            <Download className="h-3 w-3" /> SVG
          </button>
        </div>
      </CardHeader>
      <CardContent>
        <div ref={containerRef} className="w-full">
          {children}
        </div>
      </CardContent>
    </Card>
  );
}

export function ResearchChartsGrid({
  charts,
  algorithms,
}: {
  charts: ResearchChartsBundle;
  algorithms: ResearchAlgorithmKey[];
}) {
  const maxBoxVal = Math.max(1, ...charts.box_plot.map((b) => b.max));
  const maxCiVal = Math.max(1, ...charts.confidence_intervals.map((c) => c.ci95_high));
  const maxHeat = Math.max(
    0.01,
    ...charts.efficiency_heatmap.flatMap((row) => row.cells.map((c) => c.efficiency)),
  );
  const heatBudgets = charts.efficiency_heatmap[0]?.cells.map((c) => c.budget_label) ?? [];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* 1. Algorithm Comparison Bar Chart */}
      <DownloadableChartCard
        title="1. Algorithm Comparison (Primary Metric vs. Modeled Risk)"
        description="Mean Independent Synthetic Impact Reduction (ISIR — non-circular primary metric)."
        filename="obscura-algorithm-comparison"
      >
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={charts.bar_comparison}>
              <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="strategy"
                tickFormatter={(v: ResearchAlgorithmKey) => ALGO_LABELS[v] ?? v}
                tick={{ fill: "#795D70", fontSize: 10.5 }}
              />
              <YAxis tick={{ fill: "#795D70", fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="independent_impact_reduction" name="Mean ISIR" radius={[6, 6, 0, 0]}>
                {charts.bar_comparison.map((entry) => (
                  <Cell key={entry.strategy} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </DownloadableChartCard>

      {/* 2. Risk & Impact Reduction vs. Budget Curve */}
      <DownloadableChartCard
        title="2. Impact Reduction vs. Remediation Budget Curve"
        description="Mean ISIR across budget levels under identical paired starting conditions."
        filename="obscura-budget-curve"
      >
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={charts.budget_curve}>
              <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="budget_label" tick={{ fill: "#795D70", fontSize: 11 }} />
              <YAxis tick={{ fill: "#795D70", fontSize: 11 }} />
              <Tooltip />
              <Legend />
              {algorithms.map((alg) => (
                <Line
                  key={alg}
                  type="monotone"
                  dataKey={alg}
                  name={ALGO_LABELS[alg]}
                  stroke={ALGO_COLORS[alg]}
                  strokeWidth={2.4}
                  dot={{ r: 3 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </DownloadableChartCard>

      {/* 3. Execution Time vs. Dataset Size Scaling */}
      <DownloadableChartCard
        title="3. Algorithm Execution Time vs. Dataset Size (ms)"
        description="Measured mean runtime scaling from 100 to 1,000 synthetic resources."
        filename="obscura-runtime-scaling"
      >
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={charts.scaling_runtime}>
              <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="dataset_size"
                tickFormatter={(v) => `N=${v}`}
                tick={{ fill: "#795D70", fontSize: 11 }}
              />
              <YAxis tick={{ fill: "#795D70", fontSize: 11 }} />
              <Tooltip />
              <Legend />
              {algorithms.map((alg) => (
                <Line
                  key={alg}
                  type="monotone"
                  dataKey={alg}
                  name={`${ALGO_LABELS[alg]} (ms)`}
                  stroke={ALGO_COLORS[alg]}
                  strokeWidth={2.2}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </DownloadableChartCard>

      {/* 4. Box Plot Distribution SVG */}
      <DownloadableChartCard
        title="4. Result Distribution Box Plot (Min · Q1 · Median · Q3 · Max)"
        description="Spread and interquartile variability of ISIR across independent seeds."
        filename="obscura-boxplot-distribution"
      >
        <svg viewBox="0 0 540 245" className="h-64 w-full">
          <line x1="48" y1="205" x2="520" y2="205" stroke="#E5CED7" strokeWidth="1.2" />
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = 205 - frac * 175;
            return (
              <g key={frac}>
                <line x1="48" y1={y} x2="520" y2={y} stroke="#E5CED7" strokeDasharray="3 3" />
                <text x="42" y={y + 3} textAnchor="end" fontSize="9.5" fill="#795D70">
                  {(maxBoxVal * frac).toFixed(0)}
                </text>
              </g>
            );
          })}
          {charts.box_plot.map((b, idx) => {
            const step = 460 / Math.max(1, charts.box_plot.length);
            const cx = 56 + step * idx + step / 2;
            const yOf = (v: number) => 205 - (v / maxBoxVal) * 175;
            const yMin = yOf(b.min);
            const yQ1 = yOf(b.q1);
            const yMed = yOf(b.median);
            const yQ3 = yOf(b.q3);
            const yMax = yOf(b.max);
            const boxH = Math.max(3, yQ1 - yQ3);
            return (
              <g key={b.strategy}>
                <line x1={cx} y1={yMax} x2={cx} y2={yMin} stroke={b.color} strokeWidth="1.8" />
                <line x1={cx - 12} y1={yMax} x2={cx + 12} y2={yMax} stroke={b.color} strokeWidth="1.8" />
                <line x1={cx - 12} y1={yMin} x2={cx + 12} y2={yMin} stroke={b.color} strokeWidth="1.8" />
                <rect
                  x={cx - 19}
                  y={yQ3}
                  width={38}
                  height={boxH}
                  rx="4"
                  fill={b.color}
                  fillOpacity="0.25"
                  stroke={b.color}
                  strokeWidth="2"
                />
                <line x1={cx - 19} y1={yMed} x2={cx + 19} y2={yMed} stroke="#350C28" strokeWidth="2.4" />
                <circle cx={cx} cy={yOf(b.mean)} r="3.2" fill="#FFAB65" stroke="#350C28" />
                <text x={cx} y="224" textAnchor="middle" fontSize="10" fill="#350C28">
                  {ALGO_LABELS[b.strategy]}
                </text>
              </g>
            );
          })}
        </svg>
      </DownloadableChartCard>

      {/* 5. Budget Efficiency Heatmap */}
      <DownloadableChartCard
        title="5. Budget Efficiency Heatmap (Impact Reduced per $1,000 CAD)"
        description="Darker burgundy cells indicate higher independent impact retired per $1k spent."
        filename="obscura-efficiency-heatmap"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-separate border-spacing-1">
            <thead>
              <tr className="text-[10.5px] uppercase text-text-muted">
                <th className="py-1.5 pr-2">Algorithm</th>
                {heatBudgets.map((lbl) => (
                  <th key={lbl} className="px-2 py-1.5 text-center font-mono">
                    {lbl}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {charts.efficiency_heatmap.map((row) => (
                <tr key={row.strategy}>
                  <td className="py-1.5 pr-2 font-semibold text-text-primary whitespace-nowrap">
                    {ALGO_LABELS[row.strategy]}
                  </td>
                  {row.cells.map((cell) => {
                    const intensity = Math.min(1, cell.efficiency / maxHeat);
                    const bgAlpha = 0.1 + intensity * 0.78;
                    const darkText = intensity < 0.52;
                    return (
                      <td
                        key={cell.budget_label}
                        className="rounded-lg px-2 py-2.5 text-center font-mono text-[11px] font-semibold"
                        style={{
                          backgroundColor: `rgba(80, 27, 61, ${bgAlpha.toFixed(2)})`,
                          color: darkText ? "#350C28" : "#FFFFFF",
                        }}
                      >
                        {cell.efficiency.toFixed(1)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DownloadableChartCard>

      {/* 6. Remaining Risk & Critical Findings */}
      <DownloadableChartCard
        title="6. Remaining Risk Index & Critical Findings (Lower Is Better)"
        description="Residual portfolio risk index and unaddressed critical alerts after budget spend."
        filename="obscura-remaining-risk"
      >
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={charts.remaining_risk}>
              <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="strategy"
                tickFormatter={(v: ResearchAlgorithmKey) => ALGO_LABELS[v] ?? v}
                tick={{ fill: "#795D70", fontSize: 10.5 }}
              />
              <YAxis tick={{ fill: "#795D70", fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="remaining_risk_index" name="Remaining Risk Index" fill="#501B3D" radius={[5, 5, 0, 0]} />
              <Bar dataKey="remaining_critical_findings" name="Remaining Critical" fill="#FFAB65" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </DownloadableChartCard>

      {/* 7. 95% Confidence Interval Forest Plot */}
      <DownloadableChartCard
        title="7. 95% Student-t Confidence Intervals (Primary Metric)"
        description="Mean ISIR with exact 95% CI whiskers communicating statistical uncertainty."
        filename="obscura-confidence-intervals"
      >
        <svg viewBox="0 0 540 235" className="h-60 w-full">
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const x = 128 + frac * 375;
            return (
              <g key={frac}>
                <line x1={x} y1="18" x2={x} y2="195" stroke="#E5CED7" strokeDasharray="3 3" />
                <text x={x} y="214" textAnchor="middle" fontSize="9.5" fill="#795D70">
                  {(maxCiVal * frac).toFixed(0)}
                </text>
              </g>
            );
          })}
          {charts.confidence_intervals.map((c, idx) => {
            const y = 36 + idx * 34;
            const xOf = (v: number) => 128 + (Math.max(0, v) / maxCiVal) * 375;
            const xLo = xOf(c.ci95_low);
            const xHi = xOf(c.ci95_high);
            const xMean = xOf(c.mean);
            return (
              <g key={c.strategy}>
                <text x="120" y={y + 4} textAnchor="end" fontSize="11" fontWeight="600" fill="#350C28">
                  {ALGO_LABELS[c.strategy]}
                </text>
                <line x1={xLo} y1={y} x2={xHi} y2={y} stroke={c.color} strokeWidth="3" />
                <line x1={xLo} y1={y - 7} x2={xLo} y2={y + 7} stroke={c.color} strokeWidth="2" />
                <line x1={xHi} y1={y - 7} x2={xHi} y2={y + 7} stroke={c.color} strokeWidth="2" />
                <circle cx={xMean} cy={y} r="5.5" fill={c.color} stroke="#FFFAF8" strokeWidth="1.5" />
                <text x={xHi + 7} y={y + 4} fontSize="9.5" fontFamily="monospace" fill="#795D70">
                  {c.mean.toFixed(1)}
                </text>
              </g>
            );
          })}
        </svg>
      </DownloadableChartCard>

      {/* 8. Business-Critical Resources Improved & Policy Coverage Gain */}
      <DownloadableChartCard
        title="8. Business-Critical Assets Improved & Policy Coverage Gain"
        description="Mean high/critical-tier resources remediated and policy pass-rate uplift (%)."
        filename="obscura-resource-improvements"
      >
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={charts.resource_improvements}>
              <CartesianGrid stroke="#E5CED7" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="strategy"
                tickFormatter={(v: ResearchAlgorithmKey) => ALGO_LABELS[v] ?? v}
                tick={{ fill: "#795D70", fontSize: 10.5 }}
              />
              <YAxis tick={{ fill: "#795D70", fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="business_critical_improved" name="Critical/High Assets" fill="#7B2465" radius={[5, 5, 0, 0]} />
              <Bar dataKey="policy_coverage_delta" name="Policy Coverage +%" fill="#C99AE5" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </DownloadableChartCard>
    </div>
  );
}
