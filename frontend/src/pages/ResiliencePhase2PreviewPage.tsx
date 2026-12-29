import { Link } from "react-router-dom";
import { ArrowRight, Briefcase, Flame } from "lucide-react";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";

export function ResiliencePhase2PreviewPage({
  module,
}: {
  module: "dr-simulator" | "business-impact";
}) {
  const isDr = module === "dr-simulator";
  const Icon = isDr ? Flame : Briefcase;

  return (
    <div className="space-y-6">
      <Card className="border-brand-burgundy/25">
        <CardHeader>
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-plum text-white">
              <Icon className="h-5 w-5" />
            </span>
            <div>
              <CardTitle>
                {isDr ? "Disaster Recovery Simulator" : "Business Impact Analysis"}
              </CardTitle>
              <CardDescription>
                Scheduled for OBSCURA v2.0 Phase 2 (awaiting Phase 1 approval).
              </CardDescription>
            </div>
          </div>
          <Badge variant="secondary">v2.0 Phase 2 Roadmap</Badge>
        </CardHeader>
        <CardContent className="space-y-4 text-xs text-text-secondary leading-relaxed">
          <p>
            {isDr
              ? "In Phase 2, the Disaster Recovery Simulator will build directly on Phase 1's synthetic resource topology, backup chain model, and RTO/RPO service plans to run isolated regional outage, failover, and ransomware recovery drills."
              : "In Phase 2, Business Impact Analysis (BIA) will extend Phase 1's 7 fictional business services with hourly downtime financial curves, reputational impact modeling, and continuity investment trade-offs."}
          </p>
          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { to: "/resilience/overview", label: "Resilience Overview" },
              { to: "/resilience/resources", label: "Resource Management" },
              { to: "/resilience/backups", label: "Backup Management" },
              { to: "/resilience/recovery-planning", label: "Recovery Planning" },
            ].map((lnk) => (
              <Link
                key={lnk.to}
                to={lnk.to}
                className="flex items-center justify-between rounded-xl border border-border-subtle bg-bg-primary px-4 py-3 font-semibold text-brand-burgundy hover:border-brand-burgundy/40 hover:bg-brand-blush/35 transition-colors"
              >
                <span>{lnk.label}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
