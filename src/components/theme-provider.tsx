"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

export type ThemePreference = "auto" | "day" | "night";
export type ResolvedTheme = "day" | "night";

export const THEME_STORAGE_KEY = "recap-ai-theme-mode";
export const DAY_START_HOUR = 6; // 6:00 AM local time
export const NIGHT_START_HOUR = 19; // 7:00 PM local time

export function resolveThemeByLocalTime(date = new Date()): ResolvedTheme {
  const hour = date.getHours();
  return hour >= DAY_START_HOUR && hour < NIGHT_START_HOUR ? "day" : "night";
}

function resolveTheme(
  preference: ThemePreference,
  date = new Date()
): ResolvedTheme {
  if (preference === "day" || preference === "night") {
    return preference;
  }
  return resolveThemeByLocalTime(date);
}

function applyThemeToDocument(resolved: ResolvedTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (resolved === "night") {
    root.classList.add("dark");
    root.style.colorScheme = "dark";
  } else {
    root.classList.remove("dark");
    root.style.colorScheme = "light";
  }
}

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>("auto");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("day");

  useEffect(() => {
    let initialPref: ThemePreference = "auto";
    try {
      const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "auto" || stored === "day" || stored === "night") {
        initialPref = stored;
      }
    } catch {
      initialPref = "auto";
    }

    const nextResolved = resolveTheme(initialPref);
    setPreferenceState(initialPref);
    setResolvedTheme(nextResolved);
    applyThemeToDocument(nextResolved);
  }, []);

  useEffect(() => {
    const sync = () => {
      const nextResolved = resolveTheme(preference);
      setResolvedTheme(nextResolved);
      applyThemeToDocument(nextResolved);
    };

    sync();

    if (preference !== "auto") {
      return;
    }

    const interval = window.setInterval(sync, 30_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        sync();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures in restricted contexts
    }
    const nextResolved = resolveTheme(next);
    setResolvedTheme(nextResolved);
    applyThemeToDocument(nextResolved);
  }, []);

  return (
    <ThemeContext.Provider
      value={{ preference, resolvedTheme, setPreference }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useThemeMode(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useThemeMode must be used inside ThemeProvider");
  }
  return ctx;
}
