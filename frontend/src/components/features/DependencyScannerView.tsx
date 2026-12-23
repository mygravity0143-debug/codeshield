import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { PackageSearch, Play } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { DependencyPackage, DependencyScanResult, Severity } from "../../types";
import { SeverityBadge } from "../ui/Primitives";

const SEVERITY_FILTERS: Array<"All" | Severity> = ["All", "Critical", "High", "Medium", "Low", "Safe"];

const NODE_COLORS: Record<Severity, string> = {
  Critical: "#F43F5E",
  High: "#F97316",
  Medium: "#F59E0B",
  Low: "#38BDF8",
  Safe: "#10B981",
};

export function DependencyScannerView() {
  const { selectedProjectId, projects, refreshProjects, pushToast } = useApp();
  const [data, setData] = useState<DependencyScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [filter, setFilter] = useState<"All" | Severity>("All");
  const [selectedPkg, setSelectedPkg] = useState<DependencyPackage | null>(null);

  const activeProject = projects.find((p) => p.id === selectedProjectId);

  useEffect(() => {
    if (!selectedProjectId) return;
    apiRequest<DependencyScanResult>(`/projects/${selectedProjectId}/dependencies/latest`)
      .then((res) => {
        setData(res);
        setSelectedPkg(res.packages[0] || null);
      })
      .catch(() => setData(null));
  }, [selectedProjectId]);

  const runScan = async () => {
    if (!selectedProjectId || scanning) return;
    setScanning(true);
    try {
      const res = await apiRequest<DependencyScanResult>(
        `/projects/${selectedProjectId}/dependencies`,
        { method: "POST" }
      );
      setData(res);
      setSelectedPkg(res.packages[0] || null);
      await refreshProjects();
      pushToast({
        type: "success",
        title: "Dependency Scan Complete",
        description: `Checked ${res.packages.length} packages (${res.data_source}).`,
      });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Dependency Scan Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setScanning(false);
    }
  };

  const packages = data?.packages || [];
  const filteredPackages =
    filter === "All" ? packages : packages.filter((p) => p.highest_severity === filter);

  // Compute radial SVG positions for the dependency graph
  const pkgNodes = (data?.graph.nodes || []).filter((n) => n.type === "package");
  const cx = 220;
  const cy = 155;
  const radius = 108;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Dependency Vulnerability Scanner</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            OSV CVE lookup &amp; outdated package graph for {activeProject?.name || "selected project"}.
          </p>
        </div>
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          disabled={!selectedProjectId || scanning}
          onClick={runScan}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-xs font-semibold shadow-glow-blue disabled:opacity-50"
        >
          <Play className="w-4 h-4" />
          {scanning ? "Querying OSV & Advisories..." : "Scan Dependencies"}
        </motion.button>
      </div>

      {/* Active scanning conveyor indicator */}
      <AnimatePresence>
        {scanning && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 flex items-center justify-between"
          >
            <span className="text-xs font-semibold text-sky-500 flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400 animate-ping" />
              Resolving manifests and querying OSV vulnerability database...
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Interactive Dependency Graph */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <PackageSearch className="w-4 h-4 text-sky-400" />
              Dependency Graph
            </h2>
            <span className="text-[11px] text-slate-400">{data?.data_source || "Ready"}</span>
          </div>

          <div className="rounded-xl bg-slate-950/95 border border-navy-800 p-2 flex items-center justify-center overflow-hidden">
            <svg viewBox="0 0 440 310" className="w-full max-w-[440px] h-auto">
              {/* Edges */}
              {pkgNodes.map((node, idx) => {
                const angle = (idx / Math.max(1, pkgNodes.length)) * Math.PI * 2 - Math.PI / 2;
                const nx = cx + Math.cos(angle) * radius;
                const ny = cy + Math.sin(angle) * radius;
                const color = NODE_COLORS[node.severity] || "#38BDF8";
                return (
                  <motion.line
                    key={`edge-${node.id}`}
                    x1={cx}
                    y1={cy}
                    x2={nx}
                    y2={ny}
                    stroke={color}
                    strokeOpacity={0.5}
                    strokeWidth={2}
                    strokeDasharray={140}
                    initial={{ strokeDashoffset: 140, opacity: 0 }}
                    animate={{ strokeDashoffset: 0, opacity: 1 }}
                    transition={{ duration: 0.5, delay: idx * 0.07 }}
                  />
                );
              })}

              {/* Root Node */}
              <circle cx={cx} cy={cy} r={28} fill="#1D4ED8" stroke="#38BDF8" strokeWidth={2.5} />
              <text x={cx} y={cy + 4} textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="700">
                ROOT
              </text>

              {/* Package Nodes */}
              {pkgNodes.map((node, idx) => {
                const angle = (idx / Math.max(1, pkgNodes.length)) * Math.PI * 2 - Math.PI / 2;
                const nx = cx + Math.cos(angle) * radius;
                const ny = cy + Math.sin(angle) * radius;
                const color = NODE_COLORS[node.severity] || "#38BDF8";
                const isSelected = selectedPkg?.name === node.name;
                return (
                  <g
                    key={node.id}
                    className="cursor-pointer"
                    onClick={() => {
                      const match = packages.find((p) => p.name === node.name);
                      if (match) setSelectedPkg(match);
                    }}
                  >
                    <motion.circle
                      cx={nx}
                      cy={ny}
                      r={isSelected ? 22 : 18}
                      fill="#0F172A"
                      stroke={color}
                      strokeWidth={isSelected ? 3 : 2}
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ type: "spring", delay: idx * 0.07 }}
                    />
                    <text
                      x={nx}
                      y={ny + 3}
                      textAnchor="middle"
                      fill="#E2E8F0"
                      fontSize="8.5"
                      fontWeight="600"
                    >
                      {(node.name || "").slice(0, 9)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {selectedPkg && (
            <motion.div
              key={selectedPkg.name}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-4 p-3.5 rounded-xl bg-slate-50 dark:bg-navy-900/70 border border-slate-200 dark:border-navy-800 space-y-1.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold font-mono">
                  {selectedPkg.name}@{selectedPkg.version}
                </span>
                <SeverityBadge severity={selectedPkg.highest_severity} />
              </div>
              <p className="text-[11px] text-slate-500">
                Ecosystem: {selectedPkg.ecosystem} • Latest known: {selectedPkg.latest_known}
              </p>
              {selectedPkg.vulnerabilities.map((v) => (
                <div key={v.id} className="text-xs text-rose-500 dark:text-rose-300 pt-1">
                  <strong>{v.id}:</strong> {v.summary} (Fix: {v.fixed_in})
                </div>
              ))}
            </motion.div>
          )}
        </div>

        {/* Filterable Package Table */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {SEVERITY_FILTERS.map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setFilter(sev)}
                className={`relative px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  filter === sev ? "text-white" : "text-slate-500 dark:text-slate-400"
                }`}
              >
                {filter === sev && (
                  <motion.span
                    layoutId="depFilterPill"
                    className="absolute inset-0 rounded-lg bg-blue-600 -z-10"
                  />
                )}
                {sev}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 max-h-[390px] overflow-y-auto pr-1">
            {filteredPackages.length === 0 ? (
              <p className="text-xs text-slate-400 py-10 text-center">
                No dependencies match the selected severity filter.
              </p>
            ) : (
              filteredPackages.map((pkg, idx) => (
                <motion.div
                  key={`${pkg.ecosystem}-${pkg.name}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.04 }}
                  onClick={() => setSelectedPkg(pkg)}
                  className="cursor-pointer p-3.5 rounded-xl border border-slate-200 dark:border-navy-800 hover:border-sky-400/60 bg-slate-50 dark:bg-navy-900/60 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-sm font-bold font-mono">{pkg.name}</span>
                      <span className="ml-2 text-xs text-slate-400">
                        v{pkg.version} ({pkg.ecosystem})
                      </span>
                      {pkg.outdated && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[10px] font-bold">
                          Outdated → {pkg.latest_known}
                        </span>
                      )}
                    </div>
                    <SeverityBadge severity={pkg.highest_severity} />
                  </div>
                  {pkg.vulnerabilities.length > 0 && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                      {pkg.vulnerabilities[0].id}: {pkg.vulnerabilities[0].summary}
                    </p>
                  )}
                </motion.div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
