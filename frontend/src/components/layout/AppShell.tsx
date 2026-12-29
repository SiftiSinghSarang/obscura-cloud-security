import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Bell,
  Building2,
  ChevronDown,
  ChevronRight,
  LogIn,
  LogOut,
  Menu,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { ObscuraLogo } from "@/components/brand/ObscuraLogo";
import { Badge, Button, Modal } from "@/components/ui/primitives";
import { useApp } from "@/context/AppContext";
import { api } from "@/lib/api";
import { NAV_ITEMS } from "@/lib/navigation";
import { cn, formatUtcTimestamp } from "@/lib/utils";

const PRIMARY_NAV_PATHS = new Set([
  "/",
  "/inventory",
  "/findings",
  "/risk-simulator",
  "/research-lab",
]);

const PRIMARY_NAV_LABELS: Record<string, string> = {
  "/": "Overview",
  "/inventory": "Inventory",
  "/findings": "Findings",
  "/risk-simulator": "Simulator",
  "/research-lab": "Research Lab",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    principal,
    scenarios,
    selectedScenarioSlug,
    activeScenario,
    selectScenario,
    isSwitchingScenario,
    loginModalOpen,
    setLoginModalOpen,
    login,
    logout,
    authError,
    clearAuthError,
  } = useApp();

  const location = useLocation();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();

  const [resilienceOpen, setResilienceOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [submittingLogin, setSubmittingLogin] = useState(false);

  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchQuery.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const { data: recentLogs } = useQuery({
    queryKey: ["audit-logs", "notifications"],
    queryFn: () => api.listAuditLogs({ limit: 8 }),
    retry: false,
  });

  const liveSearchQuery = useQuery({
    queryKey: ["global-search", selectedScenarioSlug, debouncedQuery],
    queryFn: () => api.search(debouncedQuery, selectedScenarioSlug),
    enabled: searchOpen && debouncedQuery.length >= 2,
    retry: false,
  });

  const primaryItems = useMemo(
    () => NAV_ITEMS.filter((item) => PRIMARY_NAV_PATHS.has(item.path)),
    [],
  );
  const resilienceItems = useMemo(
    () => NAV_ITEMS.filter((item) => item.group === "Resilience & Recovery"),
    [],
  );
  const overflowItems = useMemo(
    () =>
      NAV_ITEMS.filter(
        (item) => !PRIMARY_NAV_PATHS.has(item.path) && item.group !== "Resilience & Recovery",
      ),
    [],
  );
  const isResilienceActive = useMemo(
    () => resilienceItems.some((item) => item.path === location.pathname),
    [resilienceItems, location.pathname],
  );
  const isOverflowActive = useMemo(
    () => overflowItems.some((item) => item.path === location.pathname),
    [overflowItems, location.pathname],
  );
  const currentNav = useMemo(
    () => NAV_ITEMS.find((item) => item.path === location.pathname) ?? NAV_ITEMS[0],
    [location.pathname],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (event.key === "Escape") {
        setResilienceOpen(false);
        setMoreOpen(false);
        setSearchOpen(false);
        setNotificationsOpen(false);
        setProfileOpen(false);
        setMobileMenuOpen(false);
      }
    };
    const onClickOutside = (event: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setResilienceOpen(false);
        setMoreOpen(false);
        setNotificationsOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, []);

  const searchModuleMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return NAV_ITEMS.slice(0, 6);
    return NAV_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const handleLoginSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmittingLogin(true);
    try {
      await login(username, password);
      setPassword("");
    } catch {
      // Handled via authError
    } finally {
      setSubmittingLogin(false);
    }
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-bg-primary text-text-primary flex flex-col">
      {/* Sticky Horizontal Editorial Navigation Bar */}
      <header
        ref={navRef}
        className="sticky top-0 z-40 border-b border-border-subtle bg-bg-primary/95 backdrop-blur-sm"
      >
        <div className="mx-auto flex h-[68px] max-w-[1360px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-5 lg:px-8">
          {/* Left: Custom OBSCURA Ribbon Emblem */}
          <Link
            to="/"
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-purple/40 rounded-lg"
          >
            <ObscuraLogo />
          </Link>

          {/* Center: Horizontal Navigation Links with Burgundy Active Underline */}
          <nav
            aria-label="Primary navigation"
            className="hidden xl:flex items-center gap-1 h-full"
          >
            {primaryItems.map((item) => (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === "/"}
                className={({ isActive }) =>
                  cn(
                    "relative inline-flex h-full items-center whitespace-nowrap px-2.5 text-[13px] font-medium transition-colors",
                    isActive
                      ? "text-brand-burgundy font-semibold"
                      : "text-text-secondary hover:text-text-primary",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span>{PRIMARY_NAV_LABELS[item.path] ?? item.label}</span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 left-3.5 right-3.5 h-[2px] rounded-full bg-brand-burgundy"
                      />
                    )}
                  </>
                )}
              </NavLink>
            ))}

            {/* Resilience & Recovery Dropdown (v2.0) */}
            <div className="relative h-full flex items-center">
              <button
                type="button"
                onClick={() => {
                  setResilienceOpen((prev) => !prev);
                  setMoreOpen(false);
                  setNotificationsOpen(false);
                  setProfileOpen(false);
                }}
                aria-expanded={resilienceOpen}
                aria-haspopup="menu"
                className={cn(
                  "relative inline-flex h-full items-center gap-1 px-2.5 text-[13px] font-medium transition-colors whitespace-nowrap",
                  isResilienceActive || resilienceOpen
                    ? "text-brand-burgundy font-semibold"
                    : "text-text-secondary hover:text-text-primary",
                )}
              >
                <span>Resilience &amp; Recovery</span>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-150",
                    resilienceOpen && "rotate-180",
                  )}
                />
                {isResilienceActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-brand-burgundy"
                  />
                )}
              </button>

              <AnimatePresence>
                {resilienceOpen && (
                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, y: 4 }}
                    transition={{ duration: 0.14 }}
                    role="menu"
                    className="absolute left-0 top-[64px] w-[540px] rounded-2xl border border-border-subtle bg-bg-card p-3 shadow-editorial-hover"
                  >
                    <div className="mb-2 flex items-center justify-between px-2.5 pt-1">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                        Cloud Resilience &amp; Disaster Recovery · v2.0
                      </span>
                      <Badge variant="accent">4 Active · 2 Phase 2</Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {resilienceItems.map((item) => {
                        const Icon = item.icon;
                        const active = location.pathname === item.path;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              navigate(item.path);
                              setResilienceOpen(false);
                            }}
                            className={cn(
                              "flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors",
                              active
                                ? "bg-brand-blush/65 text-brand-burgundy"
                                : "hover:bg-bg-elevated text-text-primary",
                            )}
                          >
                            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-burgundy" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="text-xs font-semibold truncate">{item.label}</p>
                                {item.phase2Preview && (
                                  <span className="rounded bg-bg-elevated px-1.5 py-0.5 font-mono text-[9px] text-text-muted">
                                    Phase 2
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-text-secondary">
                                {item.description}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* More Dropdown for Remaining 9 Modules */}
            <div className="relative h-full flex items-center">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen((prev) => !prev);
                  setResilienceOpen(false);
                  setNotificationsOpen(false);
                  setProfileOpen(false);
                }}
                aria-expanded={moreOpen}
                aria-haspopup="menu"
                className={cn(
                  "relative inline-flex h-full items-center gap-1 whitespace-nowrap px-2.5 text-[13px] font-medium transition-colors",
                  isOverflowActive || moreOpen
                    ? "text-brand-burgundy font-semibold"
                    : "text-text-secondary hover:text-text-primary",
                )}
              >
                <span>More</span>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-150",
                    moreOpen && "rotate-180",
                  )}
                />
                {isOverflowActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-3.5 right-3.5 h-[2px] rounded-full bg-brand-burgundy"
                  />
                )}
              </button>

              <AnimatePresence>
                {moreOpen && (
                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, y: 4 }}
                    transition={{ duration: 0.14 }}
                    role="menu"
                    className="absolute left-0 top-[64px] w-[540px] rounded-2xl border border-border-subtle bg-bg-card p-3 shadow-editorial-hover"
                  >
                    <div className="mb-2 flex items-center justify-between px-2.5 pt-1">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                        Governance, Compliance &amp; Operations
                      </span>
                      <Badge variant="blush">9 Modules</Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {overflowItems.map((item) => {
                        const Icon = item.icon;
                        const active = location.pathname === item.path;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              navigate(item.path);
                              setMoreOpen(false);
                            }}
                            className={cn(
                              "flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors",
                              active
                                ? "bg-brand-blush/65 text-brand-burgundy"
                                : "hover:bg-bg-elevated text-text-primary",
                            )}
                          >
                            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-burgundy" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold">{item.label}</p>
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-text-secondary">
                                {item.description}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </nav>

          {/* Right: Scenario Switcher, Search, Notifications, and SS Profile */}
          <div className="flex items-center gap-2">
            {/* Organization Scenario Switcher (works smoothly for all visitors) */}
            <div className="hidden md:inline-flex h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-bg-card px-3">
              <Building2 className="h-3.5 w-3.5 text-brand-burgundy shrink-0" />
              <select
                aria-label="Switch organization scenario"
                value={selectedScenarioSlug}
                disabled={isSwitchingScenario || scenarios.length === 0}
                onChange={(e) => void selectScenario(e.target.value)}
                className="h-full max-w-[140px] truncate bg-transparent text-xs font-semibold text-text-primary focus:outline-none"
              >
                {scenarios.map((scenario) => (
                  <option key={scenario.slug} value={scenario.slug}>
                    {scenario.name} ({scenario.target_resource_count})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Open global search"
              className="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-bg-card px-3 py-1.5 text-xs text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Search</span>
              <kbd className="hidden xl:inline rounded bg-bg-elevated px-1.5 py-0.5 font-mono text-[10px] text-text-muted">
                ⌘K
              </kbd>
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen((prev) => !prev);
                  setMoreOpen(false);
                  setProfileOpen(false);
                }}
                aria-label="Open notification centre"
                className="relative flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-bg-card text-text-secondary transition-colors hover:border-border-strong hover:text-brand-burgundy"
              >
                <Bell className="h-4 w-4" />
                {(recentLogs?.items.length ?? 0) > 0 && (
                  <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-brand-purple" />
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2.5 w-80 rounded-2xl border border-border-subtle bg-bg-card shadow-editorial-hover z-50">
                  <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
                    <span className="font-serif text-sm font-semibold">Activity Feed</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotificationsOpen(false);
                        navigate("/activity-logs");
                      }}
                      className="text-xs font-medium text-brand-burgundy hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  <div className="max-h-72 divide-y divide-border-subtle overflow-y-auto">
                    {recentLogs?.items.length ? (
                      recentLogs.items.map((item) => (
                        <div key={item.id} className="px-4 py-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-medium text-brand-purple">
                              {item.event_type}
                            </span>
                            <span className="font-mono text-[10px] text-text-muted">
                              {item.actor_username}
                            </span>
                          </div>
                          <p className="mt-1 text-text-primary">{item.summary}</p>
                          <p className="mt-1 font-mono text-[10px] text-text-muted">
                            {formatUtcTimestamp(item.created_at)}
                          </p>
                        </div>
                      ))
                    ) : (
                      <p className="px-4 py-6 text-center text-xs text-text-secondary">
                        No recent platform events.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Button with Initials SS */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((prev) => !prev);
                  setMoreOpen(false);
                  setNotificationsOpen(false);
                }}
                aria-label="Open user profile menu"
                className="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-bg-card py-1 pl-1 pr-2.5 transition-colors hover:border-border-strong"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-plum font-serif text-xs font-semibold tracking-wide text-white">
                  SS
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-text-secondary" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2.5 w-72 rounded-2xl border border-border-subtle bg-bg-card p-4 shadow-editorial-hover z-50">
                  <div className="flex items-center gap-3 border-b border-border-subtle pb-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-plum font-serif text-sm font-semibold text-white">
                      SS
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-text-primary">
                        {principal?.full_name ?? "Read-Only Demo Visitor"}
                      </p>
                      <p className="truncate font-mono text-[11px] text-text-secondary">
                        {principal?.email ?? "viewer@obscura.local"}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5 border-b border-border-subtle pb-3">
                    <label
                      htmlFor="profile-scenario-select"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                    >
                      Organization Scenario
                    </label>
                    <select
                      id="profile-scenario-select"
                      value={selectedScenarioSlug}
                      disabled={isSwitchingScenario || scenarios.length === 0}
                      onChange={(e) => void selectScenario(e.target.value)}
                      className="w-full rounded-lg border border-border-subtle bg-bg-primary px-2.5 py-1.5 text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
                    >
                      {scenarios.map((scenario) => (
                        <option key={scenario.slug} value={scenario.slug}>
                          {scenario.name} (seed {scenario.seed})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="text-text-secondary">Access Role</span>
                    <Badge variant={principal?.is_demo_readonly ? "blush" : "accent"}>
                      {principal?.role ?? "viewer"}
                    </Badge>
                  </div>

                  <div className="mt-3">
                    {principal?.is_demo_readonly ? (
                      <Button
                        variant="primary"
                        className="w-full"
                        onClick={() => {
                          setProfileOpen(false);
                          clearAuthError();
                          setLoginModalOpen(true);
                        }}
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        Sign In (Analyst / Admin)
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        className="w-full"
                        onClick={() => {
                          setProfileOpen(false);
                          void logout();
                        }}
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign Out to Demo Mode
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Mobile & Tablet Hamburger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle mobile navigation"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-bg-card text-text-primary xl:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile & Tablet Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-border-subtle bg-bg-card px-5 py-4 space-y-3 xl:hidden">
            <select
              aria-label="Mobile organization scenario selector"
              value={selectedScenarioSlug}
              onChange={(e) => void selectScenario(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-xs font-semibold text-text-primary"
            >
              {scenarios.map((scenario) => (
                <option key={scenario.slug} value={scenario.slug}>
                  {scenario.name} ({scenario.target_resource_count} assets)
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.path;
                return (
                  <Link
                    key={item.id}
                    to={item.path}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium",
                      active
                        ? "bg-brand-blush/70 text-brand-burgundy font-semibold"
                        : "text-text-secondary hover:bg-bg-elevated hover:text-text-primary",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Editorial Canvas */}
      <main className="flex-1 px-5 py-8 lg:px-8 lg:py-10">
        <div className="mx-auto max-w-[1360px]">
          {location.pathname !== "/" && (
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                {/* Accessible Breadcrumbs */}
                <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-1.5 text-[11px] text-text-muted">
                  <Link to="/" className="hover:text-brand-burgundy hover:underline">
                    OBSCURA
                  </Link>
                  <ChevronRight className="h-3 w-3" />
                  <span>{currentNav.group}</span>
                  <ChevronRight className="h-3 w-3" />
                  <span className="font-semibold text-brand-burgundy">{currentNav.label}</span>
                </nav>

                <h1 className="font-serif text-3xl font-semibold tracking-tight text-text-primary sm:text-[36px]">
                  {currentNav.label}
                </h1>
                <p className="mt-1.5 max-w-2xl text-sm text-text-secondary">
                  {currentNav.description}
                </p>
              </div>
              {activeScenario && (
                <Badge variant="blush">
                  Synthetic · {activeScenario.name} (Seed {activeScenario.seed})
                </Badge>
              )}
            </div>
          )}

          <motion.div
            key={location.pathname}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            {children}
          </motion.div>
        </div>
      </main>

      {/* Editorial Footer */}
      <footer className="border-t border-border-subtle bg-bg-primary px-5 py-4 lg:px-8">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2 text-[11px] text-text-secondary">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-burgundy" />
            <span>
              <strong className="font-serif font-semibold text-text-primary">OBSCURA</strong> —
              Visibility into the unseen. Strictly simulated multi-cloud datasets.
            </span>
          </div>
          <span className="font-mono text-[10px] text-text-muted">
            Experimental Weighted Risk Model · No Live Cloud Credentials
          </span>
        </div>
      </footer>

      {/* Live Global Search Modal (Modules + Cloud Resources + Findings + Policies) */}
      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        size="lg"
        title="Search OBSCURA"
        description="Search across navigation modules, synthetic cloud resources, open findings, and policies."
      >
        <div className="space-y-4">
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search resource UID, finding title, policy code (e.g. OBS-ENC-001), or module..."
            className="w-full rounded-lg border border-border-subtle bg-bg-primary px-3.5 py-2.5 text-xs text-text-primary placeholder:text-text-muted focus:border-brand-burgundy focus:outline-none"
          />

          <div className="max-h-96 space-y-4 overflow-y-auto pr-1">
            {/* Live Synthetic Resource Hits */}
            {liveSearchQuery.data && liveSearchQuery.data.resources.length > 0 && (
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                  Cloud Resources ({liveSearchQuery.data.resources.length})
                </p>
                <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle">
                  {liveSearchQuery.data.resources.map((res) => (
                    <li key={res.resource_uid}>
                      <button
                        type="button"
                        onClick={() => {
                          navigate(`/inventory?resource=${encodeURIComponent(res.resource_uid)}`);
                          setSearchOpen(false);
                          setSearchQuery("");
                        }}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-bg-elevated"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Server className="h-4 w-4 shrink-0 text-brand-burgundy" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-text-primary">
                              {res.name}
                            </p>
                            <p className="truncate font-mono text-[10px] text-text-muted">
                              {res.resource_uid} · {res.provider.toUpperCase()} · {res.environment.toUpperCase()}
                            </p>
                          </div>
                        </div>
                        <span className="font-serif text-sm font-semibold text-brand-burgundy">
                          {res.risk_score.toFixed(1)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Live Security Findings Hits */}
            {liveSearchQuery.data && liveSearchQuery.data.findings.length > 0 && (
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                  Security Findings ({liveSearchQuery.data.findings.length})
                </p>
                <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle">
                  {liveSearchQuery.data.findings.map((f) => (
                    <li key={f.id}>
                      <button
                        type="button"
                        onClick={() => {
                          navigate(`/findings?search=${encodeURIComponent(f.finding_uid)}`);
                          setSearchOpen(false);
                          setSearchQuery("");
                        }}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-bg-elevated"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ShieldAlert className="h-4 w-4 shrink-0 text-[#9F1D35]" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-text-primary">
                              {f.title}
                            </p>
                            <p className="truncate font-mono text-[10px] text-text-muted">
                              {f.finding_uid} · {f.policy_code} · {f.resource_uid}
                            </p>
                          </div>
                        </div>
                        <Badge variant={f.severity} className="capitalize">
                          {f.severity}
                        </Badge>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Live Policy Hits */}
            {liveSearchQuery.data && liveSearchQuery.data.policies.length > 0 && (
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                  Security Policies ({liveSearchQuery.data.policies.length})
                </p>
                <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle">
                  {liveSearchQuery.data.policies.map((pol) => (
                    <li key={pol.policy_code}>
                      <button
                        type="button"
                        onClick={() => {
                          navigate(`/findings?policy_code=${encodeURIComponent(pol.policy_code)}`);
                          setSearchOpen(false);
                          setSearchQuery("");
                        }}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-bg-elevated"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-text-primary">
                            {pol.title}
                          </p>
                          <p className="font-mono text-[10px] text-text-muted">
                            {pol.policy_code} · {pol.category.replace(/_/g, " ")}
                          </p>
                        </div>
                        <Badge variant={pol.severity} className="capitalize">
                          {pol.severity}
                        </Badge>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Navigation Modules */}
            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                Platform Modules
              </p>
              <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle">
                {searchModuleMatches.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          navigate(item.path);
                          setSearchOpen(false);
                          setSearchQuery("");
                        }}
                        className="flex w-full items-start gap-3 px-3.5 py-2.5 text-left hover:bg-bg-elevated"
                      >
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-burgundy" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-text-primary">{item.label}</p>
                          <p className="truncate text-[11px] text-text-secondary">
                            {item.description}
                          </p>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </Modal>

      {/* Argon2id + JWT Sign-In Modal */}
      <Modal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        title="Sign In to OBSCURA"
        description="Authenticate with a local RBAC account to modify risk weights, policies, or remediation state."
      >
        <form onSubmit={handleLoginSubmit} className="space-y-4">
          {authError && (
            <div className="rounded-lg border border-[#EDBBC4] bg-[#FBE3E6] px-3 py-2 text-xs text-[#9F1D35]">
              {authError}
            </div>
          )}
          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-medium text-text-secondary"
            >
              Username
            </label>
            <input
              id="login-username"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="analyst or admin"
              className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 font-mono text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-text-secondary"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter local account password"
              className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 font-mono text-xs text-text-primary focus:border-brand-burgundy focus:outline-none"
            />
          </div>
          <p className="text-[11px] leading-relaxed text-text-muted">
            Verified via Argon2id hashing and signed <code className="font-mono">HttpOnly</code>{" "}
            JWT sessions. Demo credentials are configured via <code className="font-mono">.env</code>.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setLoginModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submittingLogin}>
              {submittingLogin ? "Verifying..." : "Sign In"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
