import { useState } from "react";
import {
  Activity,
  Cloud,
  Database,
  DatabaseBackup,
  Globe,
  HardDrive,
  Server,
  ShieldCheck,
} from "lucide-react";
import type { DrNodeState, DrTopologyEdge, DrTopologyNode } from "@/lib/api";
import { cn } from "@/lib/utils";

const STATE_STYLES: Record<
  DrNodeState,
  { badge: string; border: string; dot: string; label: string }
> = {
  healthy: {
    badge: "bg-[#E8F3EC] text-[#216944] border-[#BEDEC9]",
    border: "border-[#BEDEC9] bg-[#FFFAF8]",
    dot: "#216944",
    label: "Healthy",
  },
  degraded: {
    badge: "bg-[#FDECE0] text-[#A84A12] border-[#F7CCA9]",
    border: "border-[#F7CCA9] bg-[#FFF8F3]",
    dot: "#D97724",
    label: "Degraded",
  },
  offline: {
    badge: "bg-[#FBE3E6] text-[#9F1D35] border-[#EDBBC4]",
    border: "border-[#9F1D35] bg-[#FDF2F4] ring-2 ring-[#9F1D35]/20",
    dot: "#9F1D35",
    label: "Offline",
  },
  recovering: {
    badge: "bg-[#F2E8FA] text-[#6A2A88] border-[#DEC4F2]",
    border: "border-[#7B2465] bg-[#FAF4FD] ring-2 ring-[#C99AE5]/45",
    dot: "#7B2465",
    label: "Recovering",
  },
  restored: {
    badge: "bg-[#E6F0FB] text-[#1E4E8C] border-[#BBD5F5]",
    border: "border-[#501B3D] bg-[#F7FAFE] ring-2 ring-[#C99AE5]/40",
    dot: "#2B6CB0",
    label: "Restored",
  },
};

const NODE_COORDS: Record<string, { x: number; y: number }> = {
  load_balancer: { x: 450, y: 48 },
  primary_az: { x: 165, y: 158 },
  primary_server: { x: 165, y: 256 },
  primary_db: { x: 165, y: 356 },
  primary_storage: { x: 165, y: 452 },
  backup_vault: { x: 450, y: 356 },
  secondary_az: { x: 735, y: 158 },
  dr_database: { x: 735, y: 306 },
  dr_site: { x: 735, y: 446 },
};

const EDGE_COLORS: Record<DrTopologyEdge["status"], string> = {
  normal: "#BFA5B4",
  failed: "#9F1D35",
  redirected: "#FFAB65",
  syncing: "#7B2465",
  restored: "#216944",
};

function NodeIcon({ id }: { id: string }) {
  const cls = "h-4 w-4 shrink-0 text-brand-burgundy";
  if (id === "load_balancer") return <Globe className={cls} />;
  if (id === "primary_az" || id === "dr_site") return <Cloud className={cls} />;
  if (id === "primary_server" || id === "secondary_az") return <Server className={cls} />;
  if (id === "primary_db" || id === "dr_database") return <Database className={cls} />;
  if (id === "primary_storage") return <HardDrive className={cls} />;
  if (id === "backup_vault") return <DatabaseBackup className={cls} />;
  return <Activity className={cls} />;
}

export function DrTopologyCanvas({
  nodes,
  edges,
  phaseTitle,
  phaseTag,
  elapsedMinutes,
}: {
  nodes: DrTopologyNode[];
  edges: DrTopologyEdge[];
  phaseTitle: string;
  phaseTag: string;
  elapsedMinutes: number;
}) {
  const [selectedId, setSelectedId] = useState<string>("load_balancer");
  const selectedNode = nodes.find((n) => n.id === selectedId) ?? nodes[0];

  return (
    <div className="space-y-3">
      {/* Operational State Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-bg-primary px-4 py-2.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          {(["healthy", "degraded", "offline", "recovering", "restored"] as const).map((st) => (
            <span key={st} className="inline-flex items-center gap-1.5 font-medium text-text-secondary">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: STATE_STYLES[st].dot }}
              />
              {STATE_STYLES[st].label}
            </span>
          ))}
        </div>
        <span className="font-mono text-[11px] font-semibold text-brand-burgundy">
          T+{elapsedMinutes.toFixed(1)}m · {phaseTag}: {phaseTitle}
        </span>
      </div>

      {/* Interactive SVG & Card Topology Canvas */}
      <div className="relative overflow-x-auto rounded-2xl border border-border-subtle bg-[#FCF5EF] p-4">
        <div className="relative mx-auto h-[520px] min-w-[880px] max-w-[920px]">
          {/* Zone Containers */}
          <div className="pointer-events-none absolute left-2 top-[112px] h-[396px] w-[326px] rounded-2xl border border-dashed border-border-strong/75 bg-bg-card/40 p-2.5">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-text-muted">
              Primary Cloud Region (AZ-a)
            </span>
          </div>
          <div className="pointer-events-none absolute right-2 top-[112px] h-[396px] w-[326px] rounded-2xl border border-dashed border-brand-purple/40 bg-[#F2E8FA]/35 p-2.5">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-brand-purple">
              Secondary AZ &amp; DR Region
            </span>
          </div>

          {/* Animated SVG Dependency & Traffic Redirection Lines */}
          <svg
            viewBox="0 0 900 520"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-label="Disaster recovery traffic and dependency graph"
          >
            <defs>
              <style>{`
                @keyframes obscuraFlow {
                  to { stroke-dashoffset: -28; }
                }
                .dr-edge-animated {
                  stroke-dasharray: 8 6;
                  animation: obscuraFlow 1.1s linear infinite;
                }
                @media (prefers-reduced-motion: reduce) {
                  .dr-edge-animated { animation: none; }
                }
              `}</style>
            </defs>
            {edges.map((edge) => {
              const s = NODE_COORDS[edge.source];
              const t = NODE_COORDS[edge.target];
              if (!s || !t) return null;
              const stroke = EDGE_COLORS[edge.status];
              const mx = (s.x + t.x) / 2;
              const my = (s.y + t.y) / 2;
              const curveOffset = edge.id === "e-failback-sync" ? 42 : 0;
              const d = `M ${s.x} ${s.y} Q ${mx} ${my + curveOffset} ${t.x} ${t.y}`;
              return (
                <g key={edge.id}>
                  <path
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={edge.status === "redirected" || edge.status === "syncing" ? 3 : 2}
                    strokeDasharray={edge.status === "failed" ? "4 5" : undefined}
                    opacity={edge.status === "normal" ? 0.55 : 0.95}
                    className={edge.animated ? "dr-edge-animated" : undefined}
                  />
                  {edge.status !== "normal" && (
                    <text
                      x={mx}
                      y={my + curveOffset - 6}
                      textAnchor="middle"
                      fill={stroke}
                      fontSize="9.5"
                      fontFamily="IBM Plex Mono, monospace"
                      fontWeight={600}
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Interactive Operational State Nodes */}
          {nodes.map((node) => {
            const pos = NODE_COORDS[node.id];
            if (!pos) return null;
            const st = STATE_STYLES[node.state];
            const isSelected = selectedNode?.id === node.id;
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedId(node.id)}
                style={{
                  left: `${pos.x - 114}px`,
                  top: `${pos.y - 34}px`,
                }}
                className={cn(
                  "absolute w-[228px] rounded-xl border-[1.5px] px-3 py-2 text-left shadow-editorial transition-all duration-300 hover:shadow-editorial-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-purple",
                  st.border,
                  isSelected && "ring-2 ring-brand-burgundy/60",
                )}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <NodeIcon id={node.id} />
                    <span className="truncate text-[11.5px] font-semibold text-text-primary">
                      {node.label}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase",
                      st.badge,
                    )}
                  >
                    {st.label}
                  </span>
                </div>
                <p className="mt-1 truncate font-mono text-[10px] text-text-muted">
                  {node.metric_summary}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Node Detail Bar */}
      {selectedNode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-card px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-brand-burgundy shrink-0" />
            <div>
              <p className="font-semibold text-text-primary">
                {selectedNode.label}{" "}
                <span className="font-normal text-text-secondary">· {selectedNode.subtitle}</span>
              </p>
              <p className="font-mono text-[11px] text-text-muted">{selectedNode.metric_summary}</p>
            </div>
          </div>
          <span
            className={cn(
              "rounded-full border px-3 py-1 font-mono text-[10.5px] font-semibold uppercase",
              STATE_STYLES[selectedNode.state].badge,
            )}
          >
            State: {STATE_STYLES[selectedNode.state].label}
          </span>
        </div>
      )}
    </div>
  );
}
