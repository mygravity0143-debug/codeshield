import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Bot,
  Bug,
  ChevronLeft,
  ChevronRight,
  Command,
  FileCode2,
  FileText,
  FolderGit2,
  Globe,
  LogOut,
  Menu,
  Moon,
  PackageSearch,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import { NavTab } from "../../types";
import { Tooltip } from "../ui/Primitives";

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }>; shortcut: string }> = [
  { id: "dashboard", label: "Security Dashboard", icon: Activity, shortcut: "1" },
  { id: "assistant", label: "AI Coding Assistant", icon: Bot, shortcut: "2" },
  { id: "projects", label: "Projects & Files", icon: FolderGit2, shortcut: "3" },
  { id: "analysis", label: "Code Analysis", icon: FileCode2, shortcut: "4" },
  { id: "debugger", label: "Smart Debugging", icon: Bug, shortcut: "5" },
  { id: "dependencies", label: "Dependency Scanner", icon: PackageSearch, shortcut: "6" },
  { id: "url-scanner", label: "Website Scanner", icon: Globe, shortcut: "7" },
  { id: "sbom", label: "SBOM Generator", icon: ShieldAlert, shortcut: "8" },
  { id: "reports", label: "Reports & History", icon: FileText, shortcut: "9" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    user,
    theme,
    toggleTheme,
    reducedMotion,
    toggleReducedMotion,
    activeTab,
    setActiveTab,
    projects,
    selectedProjectId,
    setSelectedProjectId,
    logout,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const SidebarContent = (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 h-16 border-b border-slate-200 dark:border-navy-800">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-sky-400 flex items-center justify-center text-white shrink-0 shadow-glow">
            <ShieldCheck className="w-5 h-5" />
          </div>
          {!collapsed && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="truncate">
              <div className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                CodeShield
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                DevSecOps AI
              </div>
            </motion.div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileOpen(false);
              }}
              className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                active
                  ? "text-white"
                  : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800/70"
              }`}
            >
              {active && (
                <motion.div
                  layoutId="activeNavPill"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 shadow-glow-blue -z-10"
                />
              )}
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-navy-800">
        <div className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-100/80 dark:bg-navy-850/90">
          <div className="w-8 h-8 rounded-lg bg-sky-500/20 text-sky-600 dark:text-sky-300 font-bold text-xs flex items-center justify-center shrink-0">
            {user?.full_name
              ?.split(" ")
              .map((w) => w[0])
              .slice(0, 2)
              .join("") || "CS"}
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold truncate text-slate-900 dark:text-white">
                {user?.full_name}
              </p>
              <p className="text-[11px] truncate text-slate-500 dark:text-slate-400">
                {user?.role}
              </p>
            </div>
          )}
          <Tooltip label="Sign out">
            <button
              type="button"
              onClick={logout}
              aria-label="Sign out"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-navy-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 76 : 256 }}
        transition={{ type: "spring", stiffness: 320, damping: 32 }}
        className="hidden lg:block shrink-0 border-r border-slate-200 dark:border-navy-800 bg-white/90 dark:bg-navy-900/95 backdrop-blur-xl sticky top-0 h-screen z-20"
      >
        {SidebarContent}
      </motion.aside>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden"
            />
            <motion.aside
              initial={{ x: -270 }}
              animate={{ x: 0 }}
              exit={{ x: -270 }}
              transition={{ type: "spring", stiffness: 340, damping: 32 }}
              className="fixed inset-y-0 left-0 w-64 bg-white dark:bg-navy-900 border-r border-slate-200 dark:border-navy-800 z-50 lg:hidden"
            >
              {SidebarContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 sticky top-0 z-10 border-b border-slate-200 dark:border-navy-800 bg-white/85 dark:bg-navy-900/85 backdrop-blur-xl px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-navy-700"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 hidden sm:inline">
                Active Project:
              </span>
              <select
                value={selectedProjectId ?? ""}
                onChange={(e) => setSelectedProjectId(e.target.value ? Number(e.target.value) : null)}
                aria-label="Select active project"
                className="rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-850 px-3 py-1.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500 max-w-[220px]"
              >
                {projects.length === 0 && <option value="">No projects yet</option>}
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.language})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-850 text-xs font-medium text-slate-500 dark:text-slate-300 hover:border-sky-400 transition-colors"
            >
              <Command className="w-3.5 h-3.5" />
              Quick Jump
              <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-navy-700 text-[10px]">Ctrl+K</kbd>
            </button>

            <Tooltip label={reducedMotion ? "Motion: Reduced" : "Motion: Full"}>
              <button
                type="button"
                onClick={toggleReducedMotion}
                aria-label="Toggle reduced motion"
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                  reducedMotion
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                    : "border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-850 text-slate-600 dark:text-slate-300"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden md:inline">{reducedMotion ? "Reduced" : "Motion"}</span>
              </button>
            </Tooltip>

            <Tooltip label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}>
              <motion.button
                whileTap={{ rotate: 180, scale: 0.9 }}
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle color theme"
                className="p-2 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-850 hover:border-sky-400 transition-colors"
              >
                {theme === "dark" ? (
                  <Sun className="w-4 h-4 text-sky-400" />
                ) : (
                  <Moon className="w-4 h-4 text-slate-700" />
                )}
              </motion.button>
            </Tooltip>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-7 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Quick Command Palette Modal */}
      <AnimatePresence>
        {paletteOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPaletteOpen(false)}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-24 p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900 shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-navy-800">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Navigate Module
                </span>
                <button
                  type="button"
                  onClick={() => setPaletteOpen(false)}
                  className="text-slate-400 hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-2 max-h-80 overflow-y-auto space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setPaletteOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm hover:bg-sky-500/10 hover:text-sky-600 dark:hover:text-sky-300 transition-colors"
                    >
                      <span className="flex items-center gap-2.5 font-medium">
                        <Icon className="w-4 h-4" />
                        {item.label}
                      </span>
                      <span className="text-xs text-slate-400">#{item.shortcut}</span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
