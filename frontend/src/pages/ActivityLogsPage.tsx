import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, RefreshCw, Search, Shield } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorAlert,
  Skeleton,
} from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { cn, formatUtcTimestamp } from "@/lib/utils";

const CATEGORIES = [
  { key: "all", label: "All Events" },
  { key: "remediation", label: "Remediation" },
  { key: "simulation", label: "Simulations" },
  { key: "privacy", label: "Privacy Lab" },
  { key: "report", label: "Reports" },
  { key: "scenario", label: "Scenarios" },
  { key: "policy", label: "Policies" },
  { key: "settings", label: "Settings" },
  { key: "auth", label: "Auth" },
];

export function ActivityLogsPage() {
  const [category, setCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [actorFilter, setActorFilter] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["audit-logs", category, searchQuery, actorFilter],
    queryFn: () =>
      api.listAuditLogs({
        category: category === "all" ? undefined : category,
        q: searchQuery.trim() || undefined,
        actor: actorFilter.trim() || undefined,
        limit: 80,
      }),
  });

  const exportUrl = api.exportAuditLogsCsvUrl(category === "all" ? undefined : category);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {CATEGORIES.map((cat) => {
            const active = category === cat.key;
            const cnt =
              cat.key === "all"
                ? data?.total
                : (data?.category_counts?.[cat.key] ?? 0);
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setCategory(cat.key)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  active
                    ? "border-brand-burgundy bg-brand-burgundy text-white"
                    : "border-border-subtle bg-bg-card text-text-secondary hover:border-brand-burgundy/50 hover:text-text-primary",
                )}
              >
                <span>{cat.label}</span>
                {cnt !== undefined && (
                  <span
                    className={cn(
                      "font-mono text-[10.5px]",
                      active ? "text-brand-lavender" : "text-text-muted",
                    )}
                  >
                    ({cnt})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={exportUrl}
            download
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-card px-3.5 py-2 text-xs font-semibold text-text-primary hover:border-brand-burgundy"
          >
            <Download className="h-3.5 w-3.5 text-brand-burgundy" />
            Export CSV
          </a>
          <Button size="sm" onClick={() => void refetch()} disabled={isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-brand-burgundy" />
              Platform Activity Timeline
            </CardTitle>
            <CardDescription>
              Sanitized audit records — sensitive credentials, tokens, and raw PII are
              automatically redacted before persistence.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-text-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search summary or event..."
                className="rounded-xl border border-border-subtle bg-bg-primary py-1.5 pl-8 pr-3 text-xs text-text-primary placeholder:text-text-muted focus:border-brand-burgundy focus:outline-none"
              />
            </div>
            <input
              type="text"
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              placeholder="Filter actor..."
              className="rounded-xl border border-border-subtle bg-bg-primary px-3 py-1.5 font-mono text-xs text-text-primary placeholder:text-text-muted focus:border-brand-burgundy focus:outline-none"
            />
          </div>
        </CardHeader>

        <CardContent>
          {isError && (
            <ErrorAlert
              message={error instanceof Error ? error.message : "Failed to load audit logs."}
              onRetry={() => void refetch()}
            />
          )}

          {isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : data && data.items.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border-subtle text-[10.5px] uppercase tracking-wider text-text-muted">
                  <tr>
                    <th className="py-3 pr-4">Timestamp (UTC)</th>
                    <th className="py-3 pr-4">Category</th>
                    <th className="py-3 pr-4">Actor</th>
                    <th className="py-3 pr-4">Event Type</th>
                    <th className="py-3 pr-4">Entity</th>
                    <th className="py-3">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.items.map((entry) => {
                    const isOpen = expandedId === entry.id;
                    return (
                      <tr
                        key={entry.id}
                        onClick={() => setExpandedId(isOpen ? null : entry.id)}
                        className="cursor-pointer hover:bg-bg-primary/65 align-top"
                      >
                        <td className="whitespace-nowrap py-3 pr-4 font-mono text-[11px] text-text-secondary">
                          {formatUtcTimestamp(entry.created_at)}
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4">
                          <Badge variant="neutral">{entry.category ?? "platform"}</Badge>
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4">
                          <span className="font-mono font-medium text-text-primary">
                            {entry.actor_username}
                          </span>{" "}
                          <Badge variant="neutral">{entry.actor_role}</Badge>
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4 font-mono text-[11px] text-brand-purple">
                          {entry.event_type}
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4 font-mono text-[11px] text-text-secondary">
                          {entry.entity_type}
                          {entry.entity_id ? `:${entry.entity_id}` : ""}
                        </td>
                        <td className="py-3 text-text-primary">
                          <p>{entry.summary}</p>
                          {isOpen && entry.details_json && Object.keys(entry.details_json).length > 0 && (
                            <pre className="mt-2 overflow-x-auto rounded-xl border border-border-subtle bg-bg-primary p-2.5 font-mono text-[10.5px] text-text-secondary">
                              {JSON.stringify(entry.details_json, null, 2)}
                            </pre>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No matching audit events"
              description="Adjust your category, actor, or search filter to inspect recorded platform activity."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
