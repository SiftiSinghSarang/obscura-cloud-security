import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/primitives";
import { AppProvider } from "@/context/AppContext";

const OverviewPage = lazy(() =>
  import("@/pages/OverviewPage").then((m) => ({ default: m.OverviewPage })),
);
const InventoryPage = lazy(() =>
  import("@/pages/InventoryPage").then((m) => ({ default: m.InventoryPage })),
);
const InfrastructureMapPage = lazy(() =>
  import("@/pages/InfrastructureMapPage").then((m) => ({ default: m.InfrastructureMapPage })),
);
const FindingsPage = lazy(() =>
  import("@/pages/FindingsPage").then((m) => ({ default: m.FindingsPage })),
);
const IdentityAccessPage = lazy(() =>
  import("@/pages/IdentityAccessPage").then((m) => ({ default: m.IdentityAccessPage })),
);
const RiskSimulatorPage = lazy(() =>
  import("@/pages/RiskSimulatorPage").then((m) => ({ default: m.RiskSimulatorPage })),
);
const CompliancePage = lazy(() =>
  import("@/pages/CompliancePage").then((m) => ({ default: m.CompliancePage })),
);
const PrivacyPage = lazy(() =>
  import("@/pages/PrivacyPage").then((m) => ({ default: m.PrivacyPage })),
);
const AnalyticsPage = lazy(() =>
  import("@/pages/AnalyticsPage").then((m) => ({ default: m.AnalyticsPage })),
);
const RemediationPage = lazy(() =>
  import("@/pages/RemediationPage").then((m) => ({ default: m.RemediationPage })),
);
const ActivityLogsPage = lazy(() =>
  import("@/pages/ActivityLogsPage").then((m) => ({ default: m.ActivityLogsPage })),
);
const ReportsPage = lazy(() =>
  import("@/pages/ReportsPage").then((m) => ({ default: m.ReportsPage })),
);
const ResearchLabPage = lazy(() =>
  import("@/pages/ResearchLabPage").then((m) => ({ default: m.ResearchLabPage })),
);
const SettingsPage = lazy(() =>
  import("@/pages/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const ResourceManagementPage = lazy(() =>
  import("@/pages/ResourceManagementPage").then((m) => ({
    default: m.ResourceManagementPage,
  })),
);
const ResilienceOverviewPage = lazy(() =>
  import("@/pages/ResilienceOverviewPage").then((m) => ({
    default: m.ResilienceOverviewPage,
  })),
);
const BackupManagementPage = lazy(() =>
  import("@/pages/BackupManagementPage").then((m) => ({
    default: m.BackupManagementPage,
  })),
);
const RecoveryPlanningPage = lazy(() =>
  import("@/pages/RecoveryPlanningPage").then((m) => ({
    default: m.RecoveryPlanningPage,
  })),
);
const DisasterRecoverySimulatorPage = lazy(() =>
  import("@/pages/DisasterRecoverySimulatorPage").then((m) => ({
    default: m.DisasterRecoverySimulatorPage,
  })),
);
const BusinessImpactAnalysisPage = lazy(() =>
  import("@/pages/BusinessImpactAnalysisPage").then((m) => ({
    default: m.BusinessImpactAnalysisPage,
  })),
);
const ExecutiveResiliencePage = lazy(() =>
  import("@/pages/ExecutiveResiliencePage").then((m) => ({
    default: m.ExecutiveResiliencePage,
  })),
);

const defaultQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: 2,
      retryDelay: (attempt) => Math.min(1500 * 2 ** attempt, 6000),
    },
  },
});

function RouteFallback() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
      <Skeleton className="h-72 w-full" />
    </div>
  );
}

export function AppRoutes() {
  return (
    <AppShell>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/infrastructure-map" element={<InfrastructureMapPage />} />
          <Route path="/findings" element={<FindingsPage />} />
          <Route path="/identity-access" element={<IdentityAccessPage />} />
          <Route path="/risk-simulator" element={<RiskSimulatorPage />} />
          <Route path="/compliance" element={<CompliancePage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/remediation" element={<RemediationPage />} />
          <Route path="/activity-logs" element={<ActivityLogsPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/research-lab" element={<ResearchLabPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/resilience/resources" element={<ResourceManagementPage />} />
          <Route path="/resilience/overview" element={<ResilienceOverviewPage />} />
          <Route path="/resilience/backups" element={<BackupManagementPage />} />
          <Route path="/resilience/recovery-planning" element={<RecoveryPlanningPage />} />
          <Route path="/resilience/dr-simulator" element={<DisasterRecoverySimulatorPage />} />
          <Route path="/resilience/business-impact" element={<BusinessImpactAnalysisPage />} />
          <Route path="/resilience/executive" element={<ExecutiveResiliencePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}

export default function App({ queryClient = defaultQueryClient }: { queryClient?: QueryClient }) {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppProvider>
          <AppRoutes />
        </AppProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
