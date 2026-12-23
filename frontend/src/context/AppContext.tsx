import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, getStoredToken, setStoredToken } from "../lib/api";
import { NavTab, ProjectSummary, User } from "../types";

export interface ToastItem {
  id: string;
  type: "success" | "error" | "info";
  title: string;
  description?: string;
}

interface AppContextValue {
  user: User | null;
  authLoading: boolean;
  theme: "dark" | "light";
  toggleTheme: () => void;
  reducedMotion: boolean;
  toggleReducedMotion: () => void;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  projects: ProjectSummary[];
  selectedProjectId: number | null;
  setSelectedProjectId: (id: number | null) => void;
  refreshProjects: () => Promise<void>;
  setSession: (token: string, user: User) => void;
  logout: () => void;
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, "id">) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("codeshield_theme");
    return saved === "light" ? "light" : "dark";
  });
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    return localStorage.getItem("codeshield_reduced_motion") === "true";
  });
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("codeshield_theme", theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const toggleReducedMotion = useCallback(() => {
    setReducedMotion((prev) => {
      const next = !prev;
      localStorage.setItem("codeshield_reduced_motion", String(next));
      return next;
    });
  }, []);

  const pushToast = useCallback((toast: Omit<ToastItem, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshProjects = useCallback(async () => {
    if (!getStoredToken()) return;
    try {
      const res = await apiRequest<{ projects: ProjectSummary[] }>("/projects");
      setProjects(res.projects);
      setSelectedProjectId((prev) => {
        if (prev && res.projects.some((p) => p.id === prev)) return prev;
        return res.projects[0]?.id ?? null;
      });
    } catch {
      // handled silently if logged out
    }
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthLoading(false);
      return;
    }
    apiRequest<User>("/auth/me")
      .then(async (u) => {
        setUser(u);
        await refreshProjects();
      })
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => setAuthLoading(false));
  }, [refreshProjects]);

  const setSession = useCallback(
    (token: string, nextUser: User) => {
      setStoredToken(token);
      setUser(nextUser);
      refreshProjects();
    },
    [refreshProjects]
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setProjects([]);
    setSelectedProjectId(null);
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        theme,
        toggleTheme,
        reducedMotion,
        toggleReducedMotion,
        activeTab,
        setActiveTab,
        projects,
        selectedProjectId,
        setSelectedProjectId,
        refreshProjects,
        setSession,
        logout,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
