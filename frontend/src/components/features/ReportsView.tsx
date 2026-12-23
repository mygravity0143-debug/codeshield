import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Download, Eye, FileText, X } from "lucide-react";
import { apiRequest, downloadReportFile } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { ReportDetail, ReportSummary } from "../../types";
import { SeverityBadge, SkeletonCard } from "../ui/Primitives";

const TYPE_FILTERS = ["all", "code", "dependency", "url", "debug"];

export function ReportsView() {
  const { pushToast } = useApp();
  const [filter, setFilter] = useState("all");
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<ReportDetail | null>(null);

  const loadReports = async (typeFilter: string) => {
    setLoading(true);
    try {
      const q = typeFilter === "all" ? "" : `?scan_type=${typeFilter}`;
      const res = await apiRequest<{ reports: ReportSummary[] }>(`/reports${q}`);
      setReports(res.reports);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Failed to load reports",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports(filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const openPreview = async (id: number) => {
    try {
      const detail = await apiRequest<ReportDetail>(`/reports/${id}`);
      setPreview(detail);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Could not open report",
        description: err instanceof Error ? err.message : "Error",
      });
    }
  };

  const handleDownload = async (id: number, fmt: "json" | "md") => {
    try {
      await downloadReportFile(id, fmt);
      pushToast({
        type: "success",
        title: "Report Downloaded",
        description: `Saved codeshield-report-${id}.${fmt}`,
      });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Export Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Reports &amp; Scan History</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Audit timeline of all executed scans with interactive previews and downloadable reports.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-navy-850 border border-slate-200 dark:border-navy-700">
          {TYPE_FILTERS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilter(t)}
              className={`relative px-3 py-1.5 rounded-lg text-xs font-semibold uppercase transition-colors ${
                filter === t ? "text-white" : "text-slate-600 dark:text-slate-400"
              }`}
            >
              {filter === t && (
                <motion.span
                  layoutId="reportTypePill"
                  className="absolute inset-0 rounded-lg bg-blue-600 -z-10"
                />
              )}
              {t}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <SkeletonCard key={i} lines={2} />
          ))}
        </div>
      ) : reports.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-850 p-10 text-center text-sm text-slate-400">
          No scan reports found for this filter.
        </div>
      ) : (
        <div className="relative pl-6 border-l-2 border-sky-500/30 space-y-4">
          {reports.map((r, idx) => (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: idx * 0.04 }}
              className="relative rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 p-4 shadow-sm"
            >
              <span className="absolute -left-[31px] top-6 w-3 h-3 rounded-full bg-sky-400 ring-4 ring-slate-50 dark:ring-navy-950" />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-sky-500/15 text-sky-600 dark:text-sky-300">
                      {r.scan_type}
                    </span>
                    <h3 className="text-sm font-bold">{r.target}</h3>
                    <span className="text-xs text-slate-400">#{r.id}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{r.summary}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold text-sky-500 mr-2">
                    {r.security_score}/100
                  </span>
                  <button
                    type="button"
                    onClick={() => openPreview(r.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-navy-700 text-xs font-semibold hover:border-sky-400"
                  >
                    <Eye className="w-3.5 h-3.5" /> Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(r.id, "md")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500"
                  >
                    <Download className="w-3.5 h-3.5" /> .MD
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(r.id, "json")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-navy-700 text-white text-xs font-semibold"
                  >
                    <FileText className="w-3.5 h-3.5" /> .JSON
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Slide-over Report Preview Drawer */}
      <AnimatePresence>
        {preview && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPreview(null)}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-end"
          >
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl bg-white dark:bg-navy-900 border-l border-slate-200 dark:border-navy-700 h-full overflow-y-auto p-6 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-navy-800 pb-4">
                <div>
                  <h2 className="text-lg font-extrabold">
                    Report #{preview.id}: {preview.target}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {preview.scan_type.toUpperCase()} • Score {preview.security_score}/100
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="p-2 rounded-lg text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                {(["Critical", "High", "Medium", "Low"] as const).map((sev) => (
                  <div
                    key={sev}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-navy-850 border border-slate-200 dark:border-navy-800"
                  >
                    <p className="text-[10px] uppercase text-slate-400">{sev}</p>
                    <p className="text-lg font-extrabold">{preview.severity_counts[sev]}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Findings ({preview.findings.length})
                </h3>
                {preview.findings.length === 0 ? (
                  <p className="text-xs text-slate-400">No findings recorded for this scan.</p>
                ) : (
                  preview.findings.map((f, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-navy-800 bg-slate-50 dark:bg-navy-850/70 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{f.title}</span>
                        <SeverityBadge severity={f.severity} />
                      </div>
                      <p className="text-[11px] font-mono text-slate-400">
                        {f.file_path}:{f.line_number} {f.cwe_id ? `• ${f.cwe_id}` : ""}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{f.description}</p>
                      <p className="text-xs text-emerald-600 dark:text-emerald-400">
                        <strong>Remediation:</strong> {f.remediation}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
