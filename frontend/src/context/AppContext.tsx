import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Principal, type ScenarioItem } from "@/lib/api";

export type EnvironmentFilter = "all" | "prod" | "test" | "dev";
export type ProviderFilter = "all" | "aws" | "azure" | "gcp";

const STORAGE_KEYS = {
  scenario: "obscura_selected_scenario",
  environment: "obscura_filter_env",
  provider: "obscura_filter_provider",
};

interface AppContextValue {
  environment: EnvironmentFilter;
  setEnvironment: (env: EnvironmentFilter) => void;
  provider: ProviderFilter;
  setProvider: (provider: ProviderFilter) => void;
  principal: Principal | undefined;
  isLoadingPrincipal: boolean;
  scenarios: ScenarioItem[];
  selectedScenarioSlug: string;
  activeScenario: ScenarioItem | undefined;
  selectScenario: (slug: string) => Promise<void>;
  isSwitchingScenario: boolean;
  loginModalOpen: boolean;
  setLoginModalOpen: (open: boolean) => void;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  authError: string | null;
  clearAuthError: () => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function readStored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const val = window.localStorage.getItem(key) as T | null;
    if (val && allowed.includes(val)) return val;
  } catch {
    // Ignore storage read errors in restricted contexts
  }
  return fallback;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const [environment, setEnvironmentState] = useState<EnvironmentFilter>(() =>
    readStored(STORAGE_KEYS.environment, ["all", "prod", "test", "dev"] as const, "all"),
  );
  const [provider, setProviderState] = useState<ProviderFilter>(() =>
    readStored(STORAGE_KEYS.provider, ["all", "aws", "azure", "gcp"] as const, "all"),
  );
  const [selectedScenarioSlug, setSelectedScenarioSlug] = useState<string>(() =>
    readStored(
      STORAGE_KEYS.scenario,
      ["startup", "ecommerce", "financial", "enterprise"] as const,
      "enterprise",
    ),
  );
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const { data: principal, isLoading: isLoadingPrincipal } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: api.me,
    retry: false,
  });

  const { data: scenarios = [] } = useQuery({
    queryKey: ["scenarios"],
    queryFn: api.listScenarios,
    retry: false,
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.environment, environment);
    } catch {
      // Ignore
    }
  }, [environment]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.provider, provider);
    } catch {
      // Ignore
    }
  }, [provider]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.scenario, selectedScenarioSlug);
    } catch {
      // Ignore
    }
  }, [selectedScenarioSlug]);

  const activeScenario = useMemo(
    () =>
      scenarios.find((s) => s.slug === selectedScenarioSlug) ??
      scenarios.find((s) => s.is_active) ??
      scenarios[0],
    [scenarios, selectedScenarioSlug],
  );

  const activateMutation = useMutation({
    mutationFn: (slug: string) => api.activateScenario(slug),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["scenarios"] });
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
    },
  });

  const selectScenario = async (slug: string) => {
    setSelectedScenarioSlug(slug);
    // Persist default scenario server-side if authenticated as Analyst/Admin
    if (principal && !principal.is_demo_readonly) {
      try {
        await activateMutation.mutateAsync(slug);
      } catch {
        // Keep client-side scenario preview active even if persistence fails
      }
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["overview"] }),
      queryClient.invalidateQueries({ queryKey: ["inventory"] }),
      queryClient.invalidateQueries({ queryKey: ["findings"] }),
      queryClient.invalidateQueries({ queryKey: ["policies"] }),
      queryClient.invalidateQueries({ queryKey: ["resource-detail"] }),
      queryClient.invalidateQueries({ queryKey: ["compliance-overview"] }),
      queryClient.invalidateQueries({ queryKey: ["privacy-overview"] }),
      queryClient.invalidateQueries({ queryKey: ["analytics-overview"] }),
      queryClient.invalidateQueries({ queryKey: ["remediation-board"] }),
      queryClient.invalidateQueries({ queryKey: ["report-preview"] }),
      queryClient.invalidateQueries({ queryKey: ["resilience-overview"] }),
      queryClient.invalidateQueries({ queryKey: ["resilience-resources"] }),
      queryClient.invalidateQueries({ queryKey: ["resilience-backups"] }),
      queryClient.invalidateQueries({ queryKey: ["resilience-recovery"] }),
      queryClient.invalidateQueries({ queryKey: ["dr-catalog"] }),
      queryClient.invalidateQueries({ queryKey: ["resilience-bia"] }),
      queryClient.invalidateQueries({ queryKey: ["resilience-bcp"] }),
      queryClient.invalidateQueries({ queryKey: ["resilience-executive"] }),
      queryClient.invalidateQueries({ queryKey: ["infra-graph"] }),
    ]);
  };

  const login = async (username: string, password: string) => {
    setAuthError(null);
    try {
      await api.login(username, password);
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      await queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
      setLoginModalOpen(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Authentication failed.";
      setAuthError(message);
      throw err;
    }
  };

  const logout = async () => {
    await api.logout();
    await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    await queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
  };

  const value: AppContextValue = {
    environment,
    setEnvironment: setEnvironmentState,
    provider,
    setProvider: setProviderState,
    principal,
    isLoadingPrincipal,
    scenarios,
    selectedScenarioSlug,
    activeScenario,
    selectScenario,
    isSwitchingScenario: activateMutation.isPending,
    loginModalOpen,
    setLoginModalOpen,
    login,
    logout,
    authError,
    clearAuthError: () => setAuthError(null),
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside AppProvider");
  }
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAppContext = useApp;
