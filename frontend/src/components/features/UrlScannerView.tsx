import React, { useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Globe, Lock, Radar, XCircle } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { UrlScanResult } from "../../types";
import { SecurityScoreGauge, SeverityBadge } from "../ui/Primitives";

export function UrlScannerView() {
  const { selectedProjectId, pushToast } = useApp();
  const [url, setUrl] = useState("https://example.com");
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<UrlScanResult | null>(null);

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || scanning) return;
    setScanning(true);
    try {
      const res = await apiRequest<UrlScanResult>("/url-scan", {
        method: "POST",
        body: JSON.stringify({ url, project_id: selectedProjectId }),
      });
      setResult(res);
      pushToast({
        type: res.reachable ? "success" : "error",
        title: res.reachable ? "Website Audit Complete" : "Target Unreachable",
        description: res.reachable
          ? `Security score: ${res.security_score}/100`
          : res.error || "Could not reach URL",
      });
    } catch (err) {
      pushToast({
        type: "error",
        title: "URL Scan Error",
        description: err instanceof Error ? err.message : "Failed",
      });
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Website Security Scanner</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Inspect authorized URLs for DNS resolution, SSL/TLS certificates, HTTP security headers, and misconfigurations.
        </p>
      </div>

      {/* URL Input Bar */}
      <form
        onSubmit={handleScan}
        className="rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 p-4 flex flex-wrap gap-3 items-center"
      >
        <div className="relative flex-1 min-w-[240px]">
          <Globe className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://your-authorized-domain.com"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-900 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          disabled={scanning}
          type="submit"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-xs font-semibold shadow-glow-blue disabled:opacity-50"
        >
          <Radar className="w-4 h-4" />
          {scanning ? "Scanning Target..." : "Start Radar Scan"}
        </motion.button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Radar Sweep & Animated Score */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 p-6 flex flex-col items-center justify-center gap-5">
          <div className="relative w-48 h-48 flex items-center justify-center">
            {/* Concentric Radar Rings */}
            <div className="absolute inset-0 rounded-full border border-sky-500/20" />
            <div className="absolute inset-6 rounded-full border border-sky-500/25" />
            <div className="absolute inset-12 rounded-full border border-sky-500/30" />

            {/* Rotating Sweep ONLY while actively scanning */}
            {scanning && (
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-full animate-radar-spin"
                style={{
                  background:
                    "conic-gradient(from 0deg, rgba(56,189,248,0.45) 0deg, rgba(56,189,248,0.0) 65deg, transparent 360deg)",
                }}
              />
            )}

            <div className="relative z-10 bg-white dark:bg-navy-900 rounded-full p-2 shadow-inner">
              <SecurityScoreGauge
                score={result ? result.security_score : 0}
                size={132}
                label={scanning ? "Scanning" : result?.reachable ? "Web Score" : result ? "Failed" : "Ready"}
              />
            </div>
          </div>

          {result && !result.reachable && (
            <div className="w-full p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-500 dark:text-rose-300 text-center">
              {result.error}
            </div>
          )}
        </div>

        {/* Sequential Check Pipeline & Header Matrix */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 p-5 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Lock className="w-4 h-4 text-sky-400" />
              Security Probe Checks
            </h2>

            {!result ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                Enter an authorized URL and run a scan to inspect DNS, TLS certificates, and headers.
              </p>
            ) : (
              <div className="space-y-2.5">
                {result.checks.map((chk, idx) => {
                  const Icon =
                    chk.status === "pass"
                      ? CheckCircle2
                      : chk.status === "warn"
                      ? AlertTriangle
                      : XCircle;
                  const tone =
                    chk.status === "pass"
                      ? "text-emerald-500"
                      : chk.status === "warn"
                      ? "text-amber-500"
                      : "text-rose-500";
                  return (
                    <motion.div
                      key={chk.name}
                      initial={{ opacity: 0, x: 14 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.08 }}
                      className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-navy-900/70 border border-slate-100 dark:border-navy-800"
                    >
                      <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${tone}`} />
                      <div>
                        <p className="text-xs font-bold">{chk.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{chk.detail}</p>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>

          {result?.headers && result.headers.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/85 p-5 space-y-3">
              <h2 className="text-sm font-bold">HTTP Security Header Matrix</h2>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {result.headers.map((h) => (
                  <div
                    key={h.header}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-navy-800 bg-slate-50 dark:bg-navy-900/60 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-mono truncate">{h.header}</span>
                    {h.present ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-500">
                        Present
                      </span>
                    ) : (
                      <SeverityBadge severity={h.severity} />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
