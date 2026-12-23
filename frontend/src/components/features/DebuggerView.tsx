import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bug, CheckCircle2, Play, Save } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { DebugResult, FileTreeNode } from "../../types";
import { SeverityBadge } from "../ui/Primitives";

const SAMPLE_BUGGY_PYTHON = `import subprocess
import hashlib

def authenticate(user_id, raw_expr):
    token = hashlib.md5(user_id.encode()).hexdigest()
    parsed = eval(raw_expr)
    if parsed == None:
        return False
    subprocess.run(f"echo {user_id}", shell=True)
    return token
`;

function flattenFiles(nodes: FileTreeNode[]): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    if (n.type === "file") out.push(n.path);
    if (n.children) out.push(...flattenFiles(n.children));
  }
  return out;
}

export function DebuggerView() {
  const { selectedProjectId, refreshProjects, pushToast } = useApp();
  const [projectFiles, setProjectFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [language, setLanguage] = useState("python");
  const [code, setCode] = useState(SAMPLE_BUGGY_PYTHON);
  const [errorMessage, setErrorMessage] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [fixConfirmed, setFixConfirmed] = useState(false);
  const [result, setResult] = useState<DebugResult | null>(null);

  useEffect(() => {
    if (!selectedProjectId) return;
    apiRequest<{ tree: FileTreeNode[] }>(`/projects/${selectedProjectId}/tree`)
      .then((res) => setProjectFiles(flattenFiles(res.tree)))
      .catch(() => setProjectFiles([]));
  }, [selectedProjectId]);

  const loadProjectFile = async (path: string) => {
    setSelectedFile(path);
    setFixConfirmed(false);
    setResult(null);
    if (!selectedProjectId || !path) return;
    try {
      const res = await apiRequest<{ content: string }>(
        `/projects/${selectedProjectId}/file?path=${encodeURIComponent(path)}`
      );
      setCode(res.content);
      if (path.endsWith(".ts") || path.endsWith(".tsx") || path.endsWith(".js") || path.endsWith(".jsx")) {
        setLanguage("javascript");
      } else {
        setLanguage("python");
      }
    } catch {
      // ignore
    }
  };

  const runDebug = async () => {
    setAnalyzing(true);
    setFixConfirmed(false);
    try {
      const res = await apiRequest<DebugResult>("/debug/analyze", {
        method: "POST",
        body: JSON.stringify({
          code,
          language,
          error_message: errorMessage,
          project_id: selectedProjectId,
          file_path: selectedFile || undefined,
        }),
      });
      setResult(res);
      pushToast({
        type: res.issue_count > 0 ? "info" : "success",
        title: "Debug Analysis Ready",
        description: res.explanation,
      });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Debugger Error",
        description: err instanceof Error ? err.message : "Failed",
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const applyFix = async () => {
    if (!result || !result.has_changes) return;
    if (selectedProjectId && selectedFile) {
      setApplying(true);
      try {
        await apiRequest(`/projects/${selectedProjectId}/file`, {
          method: "PUT",
          body: JSON.stringify({
            file_path: selectedFile,
            content: result.corrected_code,
          }),
        });
        setCode(result.corrected_code);
        setFixConfirmed(true);
        await refreshProjects();
        pushToast({
          type: "success",
          title: "Fix Saved to Project",
          description: `Patched ${selectedFile} on backend.`,
        });
      } catch (err) {
        pushToast({
          type: "error",
          title: "Failed to Save Fix",
          description: err instanceof Error ? err.message : "Error",
        });
      } finally {
        setApplying(false);
      }
    } else {
      // Local editor patch
      setCode(result.corrected_code);
      setFixConfirmed(true);
      pushToast({
        type: "success",
        title: "Patch Applied in Editor",
        description: "Corrected code replaced the original snippet.",
      });
    }
  };

  const errorLines = new Set(result?.issues.map((i) => i.line) || []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Smart Debugging &amp; Patch Studio</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Detect syntax traps, runtime exceptions, and security bugs with side-by-side patch diffs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedFile}
            onChange={(e) => loadProjectFile(e.target.value)}
            aria-label="Load file from active project"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-850 text-xs font-semibold"
          >
            <option value="">Custom Snippet</option>
            {projectFiles.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>

          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Code language"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-850 text-xs font-semibold"
          >
            <option value="python">Python</option>
            <option value="javascript">JavaScript / TS</option>
          </select>

          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            disabled={analyzing}
            onClick={runDebug}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-xs font-semibold shadow-glow-blue"
          >
            <Play className="w-3.5 h-3.5" />
            {analyzing ? "Diagnosing..." : "Analyze & Fix"}
          </motion.button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Input Code + Runtime Trace */}
        <div className="lg:col-span-6 space-y-3">
          <div className="rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-navy-800 flex items-center justify-between bg-slate-50 dark:bg-navy-900/70">
              <span className="text-xs font-bold flex items-center gap-1.5">
                <Bug className="w-3.5 h-3.5 text-rose-400" />
                Source Input
              </span>
              {errorLines.size > 0 && (
                <span className="text-[11px] font-semibold text-rose-400">
                  Flagged lines: {Array.from(errorLines).join(", ")}
                </span>
              )}
            </div>
            <textarea
              rows={13}
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setFixConfirmed(false);
              }}
              className="w-full p-4 font-mono text-xs bg-slate-950 text-slate-100 focus:outline-none leading-relaxed"
            />
          </div>

          <input
            type="text"
            value={errorMessage}
            onChange={(e) => setErrorMessage(e.target.value)}
            placeholder="Optional error / stacktrace (e.g., KeyError: 'user_id' or ZeroDivisionError)"
            className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-850 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        {/* Comparison & Root Cause Diagnostics */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-navy-800 flex items-center justify-between bg-slate-50 dark:bg-navy-900/70">
              <span className="text-xs font-bold">Corrected Output &amp; Diff</span>

              {result?.has_changes && (
                <motion.button
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  disabled={applying}
                  onClick={applyFix}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold text-white transition-colors ${
                    fixConfirmed ? "bg-emerald-600" : "bg-blue-600 hover:bg-blue-500"
                  }`}
                >
                  {fixConfirmed ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Fix Verified &amp; Applied
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      {applying ? "Saving..." : selectedFile ? "Apply Fix to File" : "Apply Patch"}
                    </>
                  )}
                </motion.button>
              )}
            </div>

            <div className="p-3 bg-slate-950 font-mono text-xs max-h-[260px] overflow-auto">
              {!result ? (
                <p className="text-slate-500 py-10 text-center">
                  Click "Analyze &amp; Fix" to inspect root causes and animated code diff.
                </p>
              ) : result.diff.length === 0 ? (
                <p className="text-emerald-400 py-10 text-center">
                  No automated syntax or pattern rewrites required.
                </p>
              ) : (
                <AnimatePresence>
                  {result.diff.map((dline, idx) => {
                    const isAdd = dline.startsWith("+") && !dline.startsWith("+++");
                    const isRem = dline.startsWith("-") && !dline.startsWith("---");
                    return (
                      <motion.div
                        key={idx}
                        initial={{ opacity: 0, x: isAdd ? 14 : isRem ? -14 : 0 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.025 }}
                        className={`px-2 py-0.5 rounded whitespace-pre ${
                          isAdd
                            ? "bg-emerald-500/20 text-emerald-300"
                            : isRem
                            ? "bg-rose-500/20 text-rose-300"
                            : "text-slate-400"
                        }`}
                      >
                        {dline}
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              )}
            </div>
          </div>

          {/* Root Cause List */}
          {result && (
            <div className="space-y-2.5 max-h-[220px] overflow-y-auto">
              {result.issues.map((issue, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.06 }}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-850/90 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">
                      Line {issue.line}: {issue.title}
                    </span>
                    <SeverityBadge severity={issue.severity} />
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{issue.root_cause}</p>
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                    Fix: {issue.fix_summary}
                  </p>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
