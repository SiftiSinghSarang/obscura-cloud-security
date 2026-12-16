import { useState } from "react";
import { HelpCircle } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import type { FactorBreakdown } from "@/lib/api";

interface ExplainableRiskBreakdownProps {
  riskScore: number;
  factorBreakdown: FactorBreakdown;
  whyThisScore: string;
  compact?: boolean;
}

const FACTOR_ROWS = [
  { key: "severity", label: "Finding Severity", color: "#9F1D35" },
  { key: "business_criticality", label: "Business Criticality", color: "#501B3D" },
  { key: "data_sensitivity", label: "Data Sensitivity", color: "#7B2465" },
  { key: "exposure", label: "Exposure Classification", color: "#FFAB65" },
  { key: "control_gap", label: "Control Coverage Gap", color: "#C99AE5" },
] as const;

export function ExplainableRiskBreakdown({
  riskScore,
  factorBreakdown,
  whyThisScore,
  compact = false,
}: ExplainableRiskBreakdownProps) {
  const [showWhy, setShowWhy] = useState(false);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
            Explainable Risk Breakdown
          </p>
          {factorBreakdown.missing_data_applied && (
            <Badge variant="blush">Unknown Telemetry Handled</Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowWhy((prev) => !prev)}
            aria-expanded={showWhy}
            className="inline-flex items-center gap-1 rounded-full border border-brand-burgundy/30 bg-brand-blush/55 px-2.5 py-1 text-[11px] font-semibold text-brand-burgundy transition-colors hover:bg-brand-blush"
          >
            <HelpCircle className="h-3 w-3" />
            Why this score?
          </button>
          <span className="font-serif text-base font-semibold text-text-primary">
            {riskScore.toFixed(1)}
            <span className="ml-0.5 font-sans text-[10px] font-normal text-text-muted">
              / 100
            </span>
          </span>
        </div>
      </div>

      {showWhy && (
        <div className="rounded-xl border border-brand-lavender/55 bg-[#F8F1FA] px-4 py-3 text-xs leading-relaxed text-text-primary">
          <p className="font-semibold text-brand-burgundy">Plain-Language Explanation</p>
          <p className="mt-1 text-text-primary">{whyThisScore}</p>
          <p className="mt-1.5 font-mono text-[10px] text-text-secondary">
            Experimental weighted formula: {factorBreakdown.formula ?? "0.30*Sev + 0.25*Crit + 0.20*Sens + 0.15*Exp + 0.10*Gap"}
          </p>
        </div>
      )}

      <div
        className={
          compact
            ? "space-y-2 rounded-xl border border-border-subtle bg-bg-card p-3.5"
            : "space-y-2.5 rounded-xl border border-border-subtle bg-bg-card p-4"
        }
      >
        {FACTOR_ROWS.map((row) => {
          const factor = factorBreakdown[row.key];
          const raw = factor?.raw ?? 0;
          const weight = factor?.weight ?? 0;
          const weighted = factor?.weighted ?? 0;
          const isMissing = Boolean(factor?.missing);
          return (
            <div key={row.key} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-text-primary">
                  {row.label}{" "}
                  <span className="text-text-muted">({Math.round(weight * 100)}%)</span>
                  {isMissing && (
                    <span className="ml-1.5 font-mono text-[10px] text-brand-purple">
                      [midpoint]
                    </span>
                  )}
                </span>
                <span className="font-mono text-text-secondary">
                  {factor?.raw === null ? "excluded" : `${raw} × ${weight.toFixed(2)}`} ={" "}
                  <strong className="text-text-primary">+{weighted.toFixed(1)}</strong>
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-elevated">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.max(0, raw))}%`,
                    backgroundColor: row.color,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
