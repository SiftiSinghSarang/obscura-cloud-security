import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Activity,
  AlertTriangle,
  AppWindow,
  Bot,
  Database,
  HardDrive,
  KeyRound,
  Lock,
  Minus,
  Network,
  Plus,
  Server,
  ShieldCheck,
  User,
} from "lucide-react";
import { ProviderIcon, type CloudProvider } from "@/components/brand/ProviderIcon";
import { cn } from "@/lib/utils";

const RISK_DOT: Record<string, string> = {
  critical: "#9F1D35",
  high: "#FFAB65",
  medium: "#E4C067",
  low: "#216944",
};

const RISK_BORDER: Record<string, string> = {
  critical: "border-[#9F1D35]/70",
  high: "border-[#D97724]/65",
  medium: "border-[#C49A31]/60",
  low: "border-[#C99AE5]",
};

function TypeGlyph({ type, className }: { type: string; className?: string }) {
  const props = { className: cn("h-3.5 w-3.5 shrink-0", className) };
  switch (type) {
    case "virtual_machine":
      return <Server {...props} />;
    case "storage_bucket":
      return <HardDrive {...props} />;
    case "managed_database":
      return <Database {...props} />;
    case "virtual_network":
      return <Network {...props} />;
    case "identity_account":
      return <User {...props} />;
    case "service_identity":
      return <Bot {...props} />;
    case "application":
      return <AppWindow {...props} />;
    case "encryption_key":
      return <KeyRound {...props} />;
    case "logging_service":
      return <Activity {...props} />;
    case "backup_resource":
      return <ShieldCheck {...props} />;
    default:
      return <Server {...props} />;
  }
}

export function ProviderHubNode({ data }: NodeProps) {
  const d = data as {
    provider: CloudProvider;
    label: string;
    resource_count: number;
    open_findings: number;
    avg_posture_score: number;
    critical_count: number;
    dimmed?: boolean;
  };

  return (
    <div
      className={cn(
        "w-[235px] rounded-2xl border border-brand-lavender/40 bg-brand-plum px-4 py-3 text-white shadow-plum transition-opacity",
        d.dimmed && "opacity-35",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ProviderIcon provider={d.provider} />
          <span className="font-serif text-sm font-semibold tracking-tight">{d.label}</span>
        </div>
        <span className="rounded-full bg-white/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-brand-apricot">
          {d.avg_posture_score.toFixed(0)}/100
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-brand-blush/85">
        <span className="font-mono">{d.resource_count} assets</span>
        <span className="font-mono">
          {d.open_findings} open · {d.critical_count} crit
        </span>
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2 !w-2 !border-brand-plum !bg-brand-lavender"
      />
    </div>
  );
}

export function GroupClusterNode({ data }: NodeProps) {
  const d = data as {
    group_key: string;
    provider: CloudProvider;
    resource_type: string;
    label: string;
    resource_count: number;
    open_findings: number;
    avg_posture_score: number;
    highest_risk_tier: string;
    expanded: boolean;
    dimmed?: boolean;
    spof_count?: number;
    redundant_count?: number;
    showResilience?: boolean;
    onToggleExpand?: (groupKey: string) => void;
  };

  return (
    <div
      className={cn(
        "w-[218px] rounded-xl border-[1.5px] bg-[#FFFAF8] px-3.5 py-2.5 text-text-primary shadow-editorial transition-all hover:shadow-editorial-hover",
        d.expanded ? "border-brand-burgundy ring-2 ring-brand-lavender/45" : RISK_BORDER[d.highest_risk_tier] ?? "border-border-subtle",
        d.dimmed && "opacity-30",
      )}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-2 !w-2 !border-[#FFFAF8] !bg-brand-burgundy"
      />
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-brand-blush/80 text-brand-burgundy">
            <TypeGlyph type={d.resource_type} />
          </span>
          <span className="truncate text-xs font-semibold text-text-primary">{d.label}</span>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            d.onToggleExpand?.(d.group_key);
          }}
          aria-label={d.expanded ? `Collapse ${d.label}` : `Expand ${d.label}`}
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-brand-burgundy/30 bg-brand-blush/60 text-brand-burgundy hover:bg-brand-burgundy hover:text-white transition-colors"
        >
          {d.expanded ? <Minus className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
        </button>
      </div>

      <div className="mt-2 flex items-center justify-between text-[10.5px] text-text-secondary">
        <span className="inline-flex items-center gap-1.5 font-mono">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: RISK_DOT[d.highest_risk_tier] ?? "#795D70" }}
          />
          {d.resource_count} assets
        </span>
        <span className="font-mono">
          {d.open_findings} open · {d.avg_posture_score.toFixed(0)}pt
        </span>
      </div>
      {d.showResilience && (
        <div className="mt-1.5 flex items-center justify-between border-t border-border-subtle/70 pt-1.5 font-mono text-[9.5px]">
          <span className="text-[#216944]">{d.redundant_count ?? 0} HA</span>
          <span className={d.spof_count ? "font-semibold text-[#9F1D35]" : "text-text-muted"}>
            {d.spof_count ?? 0} SPOF
          </span>
        </div>
      )}
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2 !w-2 !border-[#FFFAF8] !bg-brand-purple"
      />
    </div>
  );
}

export function ResourceLeafNode({ data }: NodeProps) {
  const d = data as {
    resource_uid: string;
    name: string;
    provider: CloudProvider;
    resource_type: string;
    environment: string;
    encryption_at_rest: boolean | null;
    risk_score: number;
    risk_tier: string;
    open_findings_count: number;
    availability_model?: string | null;
    primary_zone?: string | null;
    secondary_zone?: string | null;
    replica_count?: number;
    is_single_point_of_failure?: boolean;
    backup_location?: string | null;
    showResilience?: boolean;
    selected?: boolean;
    dimmed?: boolean;
  };

  return (
    <div
      className={cn(
        "w-[196px] rounded-xl border bg-[#FFFAF8] px-3 py-2 text-text-primary shadow-editorial transition-all hover:border-brand-burgundy",
        d.selected
          ? "border-brand-burgundy ring-2 ring-brand-lavender/65 bg-brand-blush/35"
          : RISK_BORDER[d.risk_tier] ?? "border-border-subtle",
        d.dimmed && "opacity-25",
      )}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-1.5 !w-1.5 !border-[#FFFAF8] !bg-brand-purple"
      />
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <ProviderIcon provider={d.provider} />
          <span className="truncate text-[11px] font-semibold text-text-primary">{d.name}</span>
        </div>
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: RISK_DOT[d.risk_tier] ?? "#795D70" }}
          title={`Risk tier: ${d.risk_tier}`}
        />
      </div>
      <p className="mt-0.5 truncate font-mono text-[9.5px] text-text-muted">{d.resource_uid}</p>
      <div className="mt-1.5 flex items-center justify-between text-[10px]">
        <span className="rounded bg-bg-elevated px-1.5 py-0.5 font-mono uppercase text-text-secondary">
          {d.environment}
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-text-secondary">
          {d.encryption_at_rest === true && <Lock className="h-2.5 w-2.5 text-[#216944]" />}
          <strong className="text-brand-burgundy">{d.risk_score.toFixed(0)}</strong>
          <span>risk</span>
        </span>
      </div>
      {d.showResilience && (
        <div className="mt-1.5 space-y-0.5 border-t border-border-subtle/70 pt-1.5 font-mono text-[9px]">
          <div className="flex items-center justify-between">
            <span className="truncate text-brand-purple">
              {(d.availability_model ?? "single").replace(/_/g, " ")} ({d.replica_count ?? 1}x)
            </span>
            {d.is_single_point_of_failure && (
              <span className="inline-flex items-center gap-0.5 rounded bg-[#FBE3E6] px-1 py-0.5 font-semibold text-[#9F1D35]">
                <AlertTriangle className="h-2.5 w-2.5" />
                SPOF
              </span>
            )}
          </div>
          <p className="truncate text-text-muted">
            AZ: {d.primary_zone ?? "n/a"}
            {d.secondary_zone ? ` ↔ ${d.secondary_zone}` : ""}
          </p>
          {d.backup_location && (
            <p className="truncate text-[#216944]">Bkp: {d.backup_location}</p>
          )}
        </div>
      )}
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-1.5 !w-1.5 !border-[#FFFAF8] !bg-brand-lavender"
      />
    </div>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const MAP_NODE_TYPES = {
  providerHub: ProviderHubNode,
  groupCluster: GroupClusterNode,
  resourceLeaf: ResourceLeafNode,
};
