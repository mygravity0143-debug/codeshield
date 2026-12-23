import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  User as UserIcon,
} from "lucide-react";
import { apiRequest } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { User } from "../../types";

interface AuthResponse {
  access_token: string;
  user: User;
}

export function AuthScreen() {
  const { setSession, theme, toggleTheme, pushToast } = useApp();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("alex@codeshield.dev");
  const [password, setPassword] = useState("CodeShield!2026");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("Lead Security Engineer");
  const [loading, setLoading] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.includes("@") || password.length < 6) {
      setError("Please enter a valid email and a password of at least 6 characters.");
      setShakeKey((k) => k + 1);
      return;
    }
    if (mode === "register" && fullName.trim().length < 2) {
      setError("Please provide your full name to register.");
      setShakeKey((k) => k + 1);
      return;
    }

    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/auth/login" : "/auth/register";
      const payload =
        mode === "login"
          ? { email, password }
          : { email, password, full_name: fullName, role };

      const res = await apiRequest<AuthResponse>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      // Only show success verification after real backend authentication succeeds
      setVerified(true);
      pushToast({
        type: "success",
        title: mode === "login" ? "Authenticated" : "Workspace Created",
        description: `Welcome back, ${res.user.full_name}`,
      });
      setTimeout(() => {
        setSession(res.access_token, res.user);
      }, 480);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
      setShakeKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4 overflow-hidden bg-slate-50 dark:bg-navy-950 cyber-grid-light dark:cyber-grid-dark">
      {/* Ambient gradient glow */}
      <div className="pointer-events-none absolute -top-40 -left-40 w-96 h-96 rounded-full bg-sky-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-40 w-96 h-96 rounded-full bg-blue-600/20 blur-3xl" />

      <button
        type="button"
        onClick={toggleTheme}
        aria-label="Toggle color theme"
        className="absolute top-5 right-5 p-2.5 rounded-xl border border-slate-200 dark:border-navy-700 bg-white/80 dark:bg-navy-850/80 backdrop-blur hover:border-sky-400 transition-colors"
      >
        {theme === "dark" ? <Sun className="w-5 h-5 text-sky-400" /> : <Moon className="w-5 h-5 text-slate-700" />}
      </button>

      <div className="w-full max-w-5xl grid lg:grid-cols-2 gap-8 items-center relative z-10">
        {/* Left Hero Brand Panel */}
        <motion.div
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5 }}
          className="space-y-6 px-2"
        >
          <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-300 text-xs font-semibold tracking-wide">
            <Sparkles className="w-3.5 h-3.5" />
            BUILD SMARTER. CODE BETTER. STAY SECURE.
          </div>

          <div className="flex items-center gap-3.5">
            <motion.div
              animate={{ boxShadow: ["0 0 0px rgba(56,189,248,0.2)", "0 0 28px rgba(56,189,248,0.5)", "0 0 0px rgba(56,189,248,0.2)"] }}
              transition={{ duration: 3, repeat: Infinity }}
              className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-sky-400 flex items-center justify-center text-white shadow-lg"
            >
              <ShieldCheck className="w-8 h-8" />
            </motion.div>
            <div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                CodeShield
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                AI-Powered Development &amp; Cybersecurity Platform
              </p>
            </div>
          </div>

          <p className="text-slate-600 dark:text-slate-300 leading-relaxed max-w-md">
            Unify intelligent AI code assistance, AST-based static analysis, smart debugging,
            OSV dependency scanning, CycloneDX SBOMs, and live website security telemetry in one workspace.
          </p>

          <div className="grid grid-cols-3 gap-3 max-w-md">
            {[
              { label: "AI-Powered", sub: "RAG + Ollama" },
              { label: "Developer-First", sub: "Smart Diff Fix" },
              { label: "Security-First", sub: "SAST & SBOM" },
            ].map((item, idx) => (
              <motion.div
                key={item.label}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 + idx * 0.08 }}
                className="rounded-xl border border-slate-200 dark:border-navy-700/80 bg-white/80 dark:bg-navy-850/70 p-3 backdrop-blur"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-sky-300">{item.label}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.sub}</p>
              </motion.div>
            ))}
          </div>
        </motion.div>

        {/* Right Auth Card */}
        <motion.div
          key={shakeKey}
          initial={{ opacity: 0, y: 18 }}
          animate={
            error
              ? { opacity: 1, y: 0, x: [0, -8, 8, -5, 5, 0] }
              : { opacity: 1, y: 0, x: 0 }
          }
          transition={{ duration: error ? 0.36 : 0.45 }}
          className="rounded-3xl border border-slate-200 dark:border-navy-700/80 bg-white/95 dark:bg-navy-900/90 backdrop-blur-xl p-7 shadow-2xl"
        >
          {/* Mode Switcher */}
          <div className="relative grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-navy-800 mb-6">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setError(null);
                }}
                className={`relative z-10 py-2 text-sm font-semibold rounded-lg transition-colors ${
                  mode === m
                    ? "text-slate-900 dark:text-white"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                {mode === m && (
                  <motion.div
                    layoutId="authModePill"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-navy-700 shadow-sm -z-10"
                  />
                )}
                {m === "login" ? "Sign In" : "Create Account"}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <AnimatePresence mode="popLayout">
              {mode === "register" && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-4 overflow-hidden"
                >
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Full Name
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Alex Mercer"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-850 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Role
                    </label>
                    <input
                      type="text"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-850 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-850 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-850 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300"
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.985 }}
              disabled={loading || verified}
              type="submit"
              className={`w-full py-3 rounded-xl font-semibold text-sm text-white flex items-center justify-center gap-2 transition-all shadow-lg ${
                verified
                  ? "bg-emerald-600 shadow-emerald-600/30"
                  : "bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 shadow-blue-600/25"
              }`}
            >
              {verified ? (
                <>
                  <CheckCircle2 className="w-5 h-5" />
                  Access Verified — Launching Workspace
                </>
              ) : loading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Verifying Credentials...
                </>
              ) : (
                <>
                  {mode === "login" ? "Enter Security Workspace" : "Create CodeShield Account"}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </motion.button>
          </form>

          {mode === "login" && (
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-navy-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Demo credentials pre-filled</span>
              <button
                type="button"
                onClick={() => {
                  setEmail("alex@codeshield.dev");
                  setPassword("CodeShield!2026");
                }}
                className="text-sky-600 dark:text-sky-400 font-semibold hover:underline"
              >
                Reset Demo Account
              </button>
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}
