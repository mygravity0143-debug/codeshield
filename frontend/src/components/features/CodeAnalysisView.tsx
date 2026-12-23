import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Play, ShieldAlert, Wrench } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { Finding, ScannedFileSummary } from "../../types";
import { ExpandableCard, SecurityScoreGauge, SeverityBadge } from "../ui/Primitives";

export function CodeAnalysisView() {
  const { selectedProjectId, projects, refreshProjects, setActiveTab, pushToast } = useApp();
  const [scanning, setScanning] = useState(false);
  const [score, setScore] = useState<number>(100);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [scannedFiles, setScannedFiles] = useState<ScannedFileSummary[]>([]);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [fileCode, setFileCode] = useState<string>("");

  const activeProject = projects.find((p) => p.id === selectedProjectId);

  const loadFindings = async (projectId: number) => {
    try {
      const res = await apiRequest<{
        security_score?: number;
        findings: Finding[];
        scanned_files: ScannedFileSummary[];
      }>(`/projects/${projectId}/findings`);
      setFindings(res.findings || []);
      setScannedFiles(res.scanned_files || []);
      if (typeof res.security_score === "number") setScore(res.security_score);
      const firstFile = res.findings?.[0]?.file_path || res.scanned_files?.[0]?.file_path || null;
      if (firstFile) loadFile(projectId, firstFile);
    } catch {
      setFindings([]);
    }
  };

  const loadFile = async (projectId: number, path: string) => {
    setActiveFile(path);
    try {
      const f = await apiRequest<{ content: string }>(
        `/projects/${projectId}/file?path=${encodeURIComponent(path)}`
      );
      setFileCode(f.content);
    } catch {
      setFileCode("");
    }
  };

  useEffect(() => {
    if (selectedProjectId) {
      loadFindings(selectedProjectId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId]);

  const runAnalysis = async () => {
    if (!selectedProjectId || scanning) return;
    setScanning(true);
    try {
      const res = await apiRequest<{
        security_score: number;
        findings: Finding[];
        scanned_files: ScannedFileSummary[];
        files_scanned: number;
      }>(`/projects/${selectedProjectId}/analyze`, { method: "POST" });

      setFindings(res.findings);
      setScannedFiles(res.scanned_files);
      setScore(res.security_score);
      await refreshProjects();

      if (res.findings[0]?.file_path) {
        await loadFile(selectedProjectId, res.findings[0].file_path);
      }
      pushToast({
        type: "success",
        title: "SAST Code Analysis Complete",
        description: `Scanned ${res.files_scanned} files — found ${res.findings.length} issue(s).`,
      });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Analysis Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setScanning(false);
    }
  };

  const flaggedLines = new Set(
    findings.filter((f) => f.file_path === activeFile).map((f) => f.line_number)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Intelligent Code Analysis (SAST)</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            AST-driven static analysis for {activeProject?.name || "your project"} — detects injections, secrets, and unsafe calls.
          </p>
        </div>

        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          disabled={!selectedProjectId || scanning}
          onClick={runAnalysis}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-xs font-semibold shadow-glow-blue disabled:opacity-50"
        >
          <Play className={`w-4 h-4 ${scanning ? "animate-pulse" : ""}`} />
          {scanning ? "Scanning AST & Rules..." : "Run Code Analysis"}
        </motion.button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Source Code Viewer with Active Laser Scanline & Line Highlighting */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-navy-800 flex items-center justify-between gap-2 bg-slate-50 dark:bg-navy-900/70">
            <div className="flex items-center gap-2 overflow-x-auto">
              {scannedFiles.map((sf) => (
                <button
                  key={sf.file_path}
                  type="button"
                  onClick={() => selectedProjectId && loadFile(selectedProjectId, sf.file_path)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono whitespace-nowrap transition-colors ${
                    activeFile === sf.file_path
                      ? "bg-sky-500 text-white font-semibold"
                      : "bg-slate-200/70 dark:bg-navy-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {sf.file_path}
                  {sf.issues > 0 && (
                    <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px]">
                      {sf.issues}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="relative flex-1 max-h-[480px] overflow-auto font-mono text-xs bg-slate-950 text-slate-200 p-3">
            {/* Laser scanline ONLY runs while SAST request is actively executing */}
            {scanning && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 right-0 h-1 bg-gradient-to-r from-transparent via-sky-400 to-transparent shadow-[0_0_16px_4px_rgba(56,189,248,0.65)] animate-scanline z-10"
              />
            )}

            {fileCode ? (
              fileCode.split("\n").map((line, i) => {
                const ln = i + 1;
                const flagged = flaggedLines.has(ln);
                return (
                  <motion.div
                    key={ln}
                    initial={flagged ? { backgroundColor: "rgba(244,63,94,0.35)" } : false}
                    animate={
                      flagged
                        ? { backgroundColor: "rgba(244,63,94,0.16)" }
                        : { backgroundColor: "transparent" }
                    }
                    transition={{ duration: 0.6 }}
                    className={`flex gap-4 px-2 py-0.5 rounded ${
                      flagged ? "border-l-2 border-rose-500" : ""
                    }`}
                  >
                    <span className="w-8 text-right select-none text-slate-500 shrink-0">{ln}</span>
                    <span className="whitespace-pre">{line || " "}</span>
                  </motion.div>
                );
              })
            ) : (
              <div className="py-12 text-center text-slate-500">
                Select or scan a project to inspect source code lines.
              </div>
            )}
          </div>
        </div>

        {/* Score + Staggered Findings Reveal */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 p-5 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-sky-400" />
                SAST Security Score
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {findings.length} finding(s) across {scannedFiles.length} scanned file(s)
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("debugger")}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-500 hover:underline"
              >
                <Wrench className="w-3.5 h-3.5" />
                Open Smart Debugger to Fix →
              </button>
            </div>
            <SecurityScoreGauge score={score} size={116} label="SAST" />
          </div>

          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            <AnimatePresence>
              {findings.map((f, idx) => (
                <motion.div
                  key={`${f.file_path}-${f.line_number}-${f.title}-${idx}`}
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.05 }}
                >
                  <ExpandableCard
                    header={
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{f.title}</p>
                          <p className="text-[11px] font-mono text-slate-400">
                            {f.file_path}:{f.line_number} • {f.cwe_id}
                          </p>
                        </div>
                        <SeverityBadge severity={f.severity} />
                      </div>
                    }
                  >
                    <p className="text-xs text-slate-600 dark:text-slate-300 mb-2">
                      {f.description}
                    </p>
                    <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300">
                      <strong>Remediation:</strong> {f.remediation}
                    </div>
                  </ExpandableCard>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
