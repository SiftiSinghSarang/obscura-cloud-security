import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BarChart3,
  CheckSquare,
  ClipboardCheck,
  FileBarChart2,
  FlaskConical,
  KeyRound,
  LayoutDashboard,
  LockKeyhole,
  Network,
  Server,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";

export interface NavItem {
  id: string;
  label: string;
  path: string;
  group: "Posture" | "Governance & Risk" | "Operations" | "Research & Platform";
  icon: LucideIcon;
  description: string;
  phase: number;
  activeInPhase1?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Overview",
    path: "/",
    group: "Posture",
    icon: LayoutDashboard,
    description: "Multi-cloud security posture score, findings summary, and platform telemetry.",
    phase: 3,
    activeInPhase1: true,
  },
  {
    id: "inventory",
    label: "Cloud Inventory",
    path: "/inventory",
    group: "Posture",
    icon: Server,
    description: "Synthetic AWS, Azure, and GCP assets with encryption, logging, and ownership status.",
    phase: 3,
  },
  {
    id: "map",
    label: "Infrastructure Map",
    path: "/infrastructure-map",
    group: "Posture",
    icon: Network,
    description: "Interactive React Flow topology linking applications, networks, data stores, and controls.",
    phase: 4,
  },
  {
    id: "findings",
    label: "Security Findings",
    path: "/findings",
    group: "Posture",
    icon: ShieldAlert,
    description: "Deduplicated policy findings with explainable five-factor risk breakdowns.",
    phase: 3,
  },
  {
    id: "iam",
    label: "Identity & Access",
    path: "/identity-access",
    group: "Governance & Risk",
    icon: KeyRound,
    description: "Fictional IAM governance, MFA adoption, access reviews, and least-privilege simulations.",
    phase: 4,
  },
  {
    id: "simulator",
    label: "Risk Simulator",
    path: "/risk-simulator",
    group: "Governance & Risk",
    icon: SlidersHorizontal,
    description: "Non-mutating What-If simulation engine comparing Current vs Simulated posture.",
    phase: 5,
  },
  {
    id: "compliance",
    label: "Compliance",
    path: "/compliance",
    group: "Governance & Risk",
    icon: ClipboardCheck,
    description: "Educational control coverage mapping across NIST CSF 2.0, CIS, ISO 27001, SOC 2, GDPR, and PIPEDA.",
    phase: 6,
  },
  {
    id: "privacy",
    label: "Privacy & Data Protection",
    path: "/privacy",
    group: "Governance & Risk",
    icon: LockKeyhole,
    description: "Synthetic PII inventory, retention checks, and interactive masking/pseudonymization lab.",
    phase: 6,
  },
  {
    id: "analytics",
    label: "Security Analytics",
    path: "/analytics",
    group: "Operations",
    icon: BarChart3,
    description: "90-day deterministic posture history, MTTR, recurrence rates, and provider comparisons.",
    phase: 6,
  },
  {
    id: "remediation",
    label: "Remediation Centre",
    path: "/remediation",
    group: "Operations",
    icon: CheckSquare,
    description: "Defensive remediation workflow, assignments, live policy re-evaluation, and environment reset.",
    phase: 6,
  },
  {
    id: "logs",
    label: "Activity Logs",
    path: "/activity-logs",
    group: "Operations",
    icon: Activity,
    description: "Immutable platform security audit trail covering auth, scenario switches, and policy changes.",
    phase: 1,
    activeInPhase1: true,
  },
  {
    id: "reports",
    label: "Reports",
    path: "/reports",
    group: "Operations",
    icon: FileBarChart2,
    description: "Downloadable executive, inventory, risk, compliance, simulation, and research PDF/CSV reports.",
    phase: 6,
  },
  {
    id: "research",
    label: "Research Lab",
    path: "/research-lab",
    group: "Research & Platform",
    icon: FlaskConical,
    description: "Multi-seed experimental evaluation comparing prioritization strategies under limited budgets.",
    phase: 7,
  },
  {
    id: "settings",
    label: "Settings",
    path: "/settings",
    group: "Research & Platform",
    icon: Settings,
    description: "Configurable experimental risk weights, missing-data strategy, aggregation model, and RBAC.",
    phase: 1,
    activeInPhase1: true,
  },
];

export const NAV_GROUPS: Array<NavItem["group"]> = [
  "Posture",
  "Governance & Risk",
  "Operations",
  "Research & Platform",
];
