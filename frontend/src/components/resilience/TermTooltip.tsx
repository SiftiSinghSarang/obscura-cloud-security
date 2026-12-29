import { Info } from "lucide-react";

const GLOSSARY: Record<string, string> = {
  RTO: "Recovery Time Objective — the maximum acceptable duration to restore a service after an outage.",
  RPO: "Recovery Point Objective — the maximum acceptable data loss measured backwards in time from an incident.",
  MTTR: "Mean Time to Restore — the average elapsed time required to repair and return a failed service to operation.",
  MTBF: "Mean Time Between Failures — the average operational duration between consecutive service failures.",
  MTPD: "Maximum Tolerable Period of Disruption — the absolute outage threshold beyond which business viability is threatened (RTO must never exceed MTPD).",
  SPOF: "Single Point of Failure — a critical or high-priority active asset with no redundancy or automatic failover.",
  "3-2-1": "3-2-1 Backup Strategy — keep 3 copies of data on 2 different storage media types, with at least 1 copy off-site.",
  Immutability: "Write-Once-Read-Many (WORM) protection preventing backups from deletion or encryption during ransomware attacks.",
  "Verified Restorable": "A backup that succeeded, has an unbroken ancestor chain, verified checksum integrity, AND passed a sandbox restoration drill.",
  "Shared Failure Domain": "Common-cause factor (β) capturing correlated faults such as shared DNS, IAM control plane, region outages, or bad deployments.",
};

export function TermTooltip({ term, customText }: { term: string; customText?: string }) {
  const explanation = customText ?? GLOSSARY[term] ?? term;
  return (
    <span className="group relative inline-flex items-center align-middle ml-1">
      <button
        type="button"
        aria-label={`Explain ${term}`}
        title={explanation}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-text-muted hover:bg-brand-blush/60 hover:text-brand-burgundy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-purple/40"
      >
        <Info className="h-3 w-3" />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-40 mb-2 w-64 -translate-x-1/2 rounded-xl border border-border-subtle bg-brand-plum px-3 py-2 text-left text-[11px] font-normal leading-relaxed text-white opacity-0 shadow-plum transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
      >
        <strong className="block font-serif text-xs text-brand-apricot">{term}</strong>
        {explanation}
      </span>
    </span>
  );
}
