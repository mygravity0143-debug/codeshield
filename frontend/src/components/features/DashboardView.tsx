import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowUpRight,
  FolderGit2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { apiRequest } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { DashboardStats, NavTab } from "../../types";
import {
  AnimatedCounter,
  SecurityScoreGauge,
  SeverityBadge,
  SkeletonCard,
} from "../ui/Primitives";

export function DashboardView() {
  const { setActiveTab, setSelectedProjectId, pushToast } = useApp();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStats = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<DashboardStats>("/dashboard/stats");
      setStats(data);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load dashboard",
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading && !stats) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <SkeletonCard key={i} lines={2} />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <SkeletonCard lines={6} />
          <SkeletonCard lines={6} />
          <SkeletonCard lines={6} />
        </div>
      </div>
    );
  }

  if (!stats) return null;

  const totalSev =
    stats.severity_distribution.Critical +
    stats.severity_distribution.High +
    stats.severity_distribution.Medium +
    stats.severity_distribution.Low;

  const sevItems: Array<{ key: "Critical" | "High" | "Medium" | "Low"; color: string }> = [
    { key: "Critical", color: "bg-rose-500" },
    { key: "High", color: "bg-orange-500" },
    { key: "Medium", color: "bg-amber-400" },
    { key: "Low", color: "bg-sky-400" },
  ];

  const trend = stats.scan_trend;
  const maxTrendScore = 100;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Security Command Center</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-time telemetry across code analysis, dependency audits, SBOMs, and web scans.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            onClick={loadStats}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-850 text-xs font-semibold hover:border-sky-400 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => setActiveTab("analysis")}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-xs font-semibold shadow-glow-blue"
          >
            Run New Scan
            <ArrowUpRight className="w-4 h-4" />
          </motion.button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          {
            label: "Active Projects",
            value: stats.kpis.total_projects,
            icon: FolderGit2,
            accent: "text-sky-500 bg-sky-500/10",
            tab: "projects" as NavTab,
          },
          {
            label: "Executed Scans",
            value: stats.kpis.total_scans,
            icon: Activity,
            accent: "text-blue-500 bg-blue-500/10",
            tab: "reports" as NavTab,
          },
          {
            label: "Tracked Findings",
            value: stats.kpis.total_findings,
            icon: ShieldAlert,
            accent: "text-amber-500 bg-amber-500/10",
            tab: "analysis" as NavTab,
          },
          {
            label: "CycloneDX SBOMs",
            value: stats.kpis.sbom_count,
            icon: ShieldCheck,
            accent: "text-emerald-500 bg-emerald-500/10",
            tab: "sbom" as NavTab,
          },
        ].map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <motion.button
              key={kpi.label}
              type="button"
              onClick={() => setActiveTab(kpi.tab)}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.06 }}
              whileHover={{ y: -3 }}
              className="text-left rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/80 p-5 shadow-sm hover:border-sky-400/60 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {kpi.label}
                </span>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${kpi.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3 text-3xl font-extrabold tracking-tight">
                <AnimatedCounter value={kpi.value} />
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Main Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Overall Score Gauge + Project Health */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12 }}
          className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/80 p-6 flex flex-col items-center justify-between"
        >
          <div className="w-full flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold">Workspace Posture</h2>
            <span className="text-xs text-slate-400">Live Average</span>
          </div>

          <SecurityScoreGauge score={stats.kpis.overall_security_score} size={168} label="Avg Score" />

          <div className="w-full mt-5 space-y-2.5">
            {stats.project_scores.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedProjectId(p.id);
                  setActiveTab("analysis");
                }}
                className="w-full text-left p-2.5 rounded-xl bg-slate-50 dark:bg-navy-900/70 hover:bg-sky-500/10 transition-colors"
              >
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="truncate">{p.name}</span>
                  <span className="text-sky-500">{p.score}/100</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-navy-700 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${p.score}%` }}
                    transition={{ duration: 0.7, ease: "easeOut" }}
                    className={`h-full rounded-full ${
                      p.score >= 80 ? "bg-emerald-500" : p.score >= 55 ? "bg-sky-500" : "bg-rose-500"
                    }`}
                  />
                </div>
              </button>
            ))}
          </div>
        </motion.div>

        {/* Vulnerability Distribution & Scan Trend */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18 }}
          className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/80 p-6 space-y-6"
        >
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold">Vulnerability Distribution</h2>
              <span className="text-xs text-slate-400">{totalSev} Total Findings</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {sevItems.map((item, idx) => {
                const count = stats.severity_distribution[item.key];
                const pct = totalSev > 0 ? Math.round((count / totalSev) * 100) : 0;
                return (
                  <div
                    key={item.key}
                    className="rounded-xl bg-slate-50 dark:bg-navy-900/70 p-3.5 border border-slate-100 dark:border-navy-800"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {item.key}
                      </span>
                      <span className="text-xs font-bold">{pct}%</span>
                    </div>
                    <div className="text-2xl font-extrabold mb-2">
                      <AnimatedCounter value={count} />
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-navy-700 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.65, delay: 0.1 + idx * 0.08 }}
                        className={`h-full rounded-full ${item.color}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Scan Score Bar / Trend Chart */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold">Recent Scan Score Trajectory</h2>
              <span className="text-xs text-slate-400">Last {trend.length} Scans</span>
            </div>

            <div className="h-44 flex items-end gap-2.5 pt-4 px-2 rounded-xl bg-slate-50 dark:bg-navy-900/60 border border-slate-100 dark:border-navy-800">
              {trend.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                  Run a scan to populate trajectory
                </div>
              ) : (
                trend.map((pt, idx) => {
                  const hPct = Math.max(12, Math.round((pt.score / maxTrendScore) * 100));
                  return (
                    <div key={pt.id} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end pb-2">
                      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300">
                        {Math.round(pt.score)}
                      </span>
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${hPct}%` }}
                        transition={{ duration: 0.6, delay: idx * 0.05, ease: "easeOut" }}
                        className={`w-full max-w-[34px] rounded-t-lg ${
                          pt.score >= 80
                            ? "bg-gradient-to-t from-emerald-600 to-emerald-400"
                            : pt.score >= 55
                            ? "bg-gradient-to-t from-blue-600 to-sky-400"
                            : "bg-gradient-to-t from-rose-600 to-orange-400"
                        }`}
                        title={`${pt.label}: ${pt.score}/100 (${pt.issues} issues)`}
                      />
                      <span className="text-[10px] text-slate-400 truncate max-w-full">
                        {pt.type}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </motion.div>
      </div>

      {/* Bottom Row: Activity Feed & AI Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/80 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Live Scan Activity Feed
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab("reports")}
              className="text-xs font-semibold text-sky-500 hover:underline"
            >
              View All Reports
            </button>
          </div>
          <div className="space-y-2.5">
            {stats.activity_feed.map((act, idx) => (
              <motion.div
                key={act.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.04 }}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-navy-900/60 border border-slate-100 dark:border-navy-800"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-sky-500/15 text-sky-600 dark:text-sky-300">
                      {act.scan_type}
                    </span>
                    <span className="text-sm font-semibold truncate">{act.target}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {act.summary}
                  </p>
                </div>
                <span className="text-xs font-bold shrink-0 text-slate-700 dark:text-slate-200">
                  {act.score}/100
                </span>
              </motion.div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/80 p-6">
          <h2 className="text-sm font-bold flex items-center gap-2 mb-4">
            <Sparkles className="w-4 h-4 text-sky-400" />
            AI Security Recommendations
          </h2>
          <div className="space-y-3">
            {stats.recommendations.map((rec, idx) => (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 + idx * 0.07 }}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-900/70 border border-slate-100 dark:border-navy-800 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">{rec.title}</span>
                  <SeverityBadge severity={rec.priority} />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {rec.action}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
