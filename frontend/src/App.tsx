import React from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { AppProvider, useApp } from "./context/AppContext";
import { AuthScreen } from "./components/auth/AuthScreen";
import { AppShell } from "./components/layout/AppShell";
import { DashboardView } from "./components/features/DashboardView";
import { AssistantView } from "./components/features/AssistantView";
import { ProjectsView } from "./components/features/ProjectsView";
import { CodeAnalysisView } from "./components/features/CodeAnalysisView";
import { DebuggerView } from "./components/features/DebuggerView";
import { DependencyScannerView } from "./components/features/DependencyScannerView";
import { UrlScannerView } from "./components/features/UrlScannerView";
import { SbomGeneratorView } from "./components/features/SbomGeneratorView";
import { ReportsView } from "./components/features/ReportsView";
import { ToastContainer } from "./components/ui/Primitives";

function CodeShieldWorkspace() {
  const { user, authLoading, activeTab, reducedMotion, toasts, dismissToast } = useApp();

  const renderActiveView = () => {
    switch (activeTab) {
      case "dashboard":
        return <DashboardView />;
      case "assistant":
        return <AssistantView />;
      case "projects":
        return <ProjectsView />;
      case "analysis":
        return <CodeAnalysisView />;
      case "debugger":
        return <DebuggerView />;
      case "dependencies":
        return <DependencyScannerView />;
      case "url-scanner":
        return <UrlScannerView />;
      case "sbom":
        return <SbomGeneratorView />;
      case "reports":
        return <ReportsView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <MotionConfig reducedMotion={reducedMotion ? "always" : "user"}>
      {authLoading ? (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-navy-950">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 rounded-full border-4 border-sky-500/30 border-t-sky-500 animate-spin" />
            <p className="text-xs font-semibold tracking-wider uppercase text-slate-400">
              Initializing CodeShield...
            </p>
          </div>
        </div>
      ) : !user ? (
        <AuthScreen />
      ) : (
        <AppShell>
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              {renderActiveView()}
            </motion.div>
          </AnimatePresence>
        </AppShell>
      )}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </MotionConfig>
  );
}

export default function App() {
  return (
    <AppProvider>
      <CodeShieldWorkspace />
    </AppProvider>
  );
}
