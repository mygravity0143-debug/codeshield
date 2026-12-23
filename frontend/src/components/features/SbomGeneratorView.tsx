import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Download, Layers, Sparkles } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { SbomResult } from "../../types";

export function SbomGeneratorView() {
  const { selectedProjectId, projects, pushToast } = useApp();
  const [sbom, setSbom] = useState<SbomResult | null>(null);
  const [generating, setGenerating] = useState(false);
  const [exported, setExported] = useState(false);

  const activeProject = projects.find((p) => p.id === selectedProjectId);

  useEffect(() => {
    setExported(false);
    if (!selectedProjectId) return;
    apiRequest<SbomResult>(`/projects/${selectedProjectId}/sbom/latest`)
      .then((res) => setSbom(res))
      .catch(() => setSbom(null));
  }, [selectedProjectId]);

  const generateSbom = async () => {
    if (!selectedProjectId || generating) return;
    setGenerating(true);
    setExported(false);
    try {
      const res = await apiRequest<SbomResult>(`/projects/${selectedProjectId}/sbom`, {
        method: "POST",
      });
      setSbom(res);
      pushToast({
        type: "success",
        title: "CycloneDX 1.5 SBOM Generated",
        description: `Cataloged ${res.component_count ?? 0} software component(s).`,
      });
    } catch (err) {
      pushToast({
        type: "error",
        title: "SBOM Generation Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setGenerating(false);
    }
  };

  const downloadSbom = () => {
    if (!sbom?.document) return;
    const blob = new Blob([JSON.stringify(sbom.document, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(activeProject?.name || "project").toLowerCase().replace(/\s+/g, "-")}-sbom-cyclonedx.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setExported(true);
  };

  const components = sbom?.document?.components || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">SBOM Generator (CycloneDX 1.5)</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Generate supply-chain Software Bill of Materials with Package URLs (PURL) and dependency trees.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            disabled={!selectedProjectId || generating}
            onClick={generateSbom}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-xs font-semibold shadow-glow-blue disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {generating ? "Constructing Tree..." : "Generate SBOM"}
          </motion.button>

          {sbom?.document && (
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={downloadSbom}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white transition-colors ${
                exported ? "bg-emerald-600" : "bg-slate-800 dark:bg-navy-700 hover:bg-slate-700"
              }`}
            >
              {exported ? (
                <>
                  <CheckCircle2 className="w-4 h-4" /> Exported JSON
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" /> Export CycloneDX
                </>
              )}
            </motion.button>
          )}
        </div>
      </div>

      {/* Progress Banner during active build */}
      {generating && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-4 space-y-2">
          <div className="flex justify-between text-xs font-semibold text-sky-400">
            <span>Parsing manifests &amp; assembling CycloneDX 1.5 metadata...</span>
          </div>
          <div className="h-2 rounded-full bg-navy-800 overflow-hidden">
            <motion.div
              initial={{ width: "10%" }}
              animate={{ width: "92%" }}
              transition={{ duration: 0.8 }}
              className="h-full bg-gradient-to-r from-blue-600 to-sky-400"
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Animated Hierarchical Component Tree */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              Component Hierarchy
            </h2>
            <span className="text-xs text-slate-400">{components.length} component(s)</span>
          </div>

          {!sbom?.document ? (
            <p className="text-xs text-slate-400 py-10 text-center">
              Click "Generate SBOM" to build the CycloneDX component tree.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="p-3 rounded-xl bg-blue-600/15 border border-blue-500/30 text-xs font-bold text-blue-600 dark:text-sky-300">
                Application Root: {sbom.document.metadata.component.name} (v
                {sbom.document.metadata.component.version})
              </div>

              <div className="pl-5 border-l-2 border-sky-500/30 space-y-2">
                {components.map((comp, idx) => (
                  <motion.div
                    key={comp["bom-ref"]}
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.06 }}
                    className="relative p-3 rounded-xl border border-slate-200 dark:border-navy-800 bg-slate-50 dark:bg-navy-900/60"
                  >
                    <span className="absolute -left-5 top-1/2 w-5 h-0.5 bg-sky-500/30" />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold font-mono">{comp.name}</span>
                      <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-500 text-[10px] font-bold">
                        v{comp.version}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-slate-400 truncate mt-1">{comp.purl}</p>
                  </motion.div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* CycloneDX JSON Preview */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-navy-800 bg-slate-50 dark:bg-navy-900/70 flex items-center justify-between">
            <span className="text-xs font-bold font-mono">cyclonedx-1.5.json</span>
            {sbom?.document && (
              <span className="text-[11px] text-emerald-500 font-semibold">
                {sbom.document.bomFormat} v{sbom.document.specVersion}
              </span>
            )}
          </div>
          <pre className="p-4 bg-slate-950 text-sky-200 font-mono text-xs overflow-auto max-h-[440px] flex-1">
            {sbom?.document
              ? JSON.stringify(sbom.document, null, 2)
              : "// CycloneDX JSON output will appear here."}
          </pre>
        </div>
      </div>
    </div>
  );
}
