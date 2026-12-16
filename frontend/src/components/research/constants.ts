import type { ResearchAlgorithmKey } from "@/lib/api";

export const ALGO_LABELS: Record<ResearchAlgorithmKey, string> = {
  severity_first: "Severity-First",
  context_aware: "Context-Aware",
  risk_per_effort: "Risk/Effort",
  knapsack_01: "0/1 Knapsack",
  random_baseline: "Random",
};

export const ALGO_COLORS: Record<ResearchAlgorithmKey, string> = {
  severity_first: "#9F1D35",
  context_aware: "#7B2465",
  risk_per_effort: "#FFAB65",
  knapsack_01: "#501B3D",
  random_baseline: "#9A8594",
};
