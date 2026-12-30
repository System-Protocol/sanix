/**
 * Application-wide state: the user's settings and the translation / formatting helpers.
 *
 * React "context" lets any component read this data with `useApp()` without passing it
 * down through every level of the component tree ("prop drilling").
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { en, fr, type Key } from "./lang";

export type Lang = "fr" | "en";
export type Theme = "system" | "light" | "dark";

/** Preferences saved on the device (in the browser's localStorage). */
export interface Settings {
  lang: Lang;
  theme: Theme;
  notifications: boolean;
  /** "all" = warnings and critical alerts; "critical" = critical alerts only. */
  notifyLevel: "all" | "critical";
}

/** Translation function: `t("key", { placeholder: value })`. */
export type TFn = (key: Key, params?: Record<string, string | number>) => string;

/** Number / unit formatting that respects the chosen language. */
export interface Fmt {
  bytes: (n: number) => string;
  /** Bytes per second, e.g. "1.2 MB/s". */
  rate: (n: number) => string;
  /** Human duration such as "3 d 2 h". */
  uptime: (seconds: number) => string;
  /** Locale-aware number formatting with an optional number of decimals. */
  num: (n: number, decimals?: number) => string;
  /** Translates a reason code sent by the Rust core ("admin_required" -> readable text). */
  reason: (code: string) => string;
}

interface AppContext {
  s: Settings;
  set: (patch: Partial<Settings>) => void;
  t: TFn;
  f: Fmt;
  /** BCP-47 locale used for dates, e.g. "fr-FR". */
  locale: string;
}

const STORAGE_KEY = "sanix.settings";

/** Defaults: follow the browser language (French if it starts with "fr", else English). */
const defaults = (): Settings => ({
  lang: navigator.language.toLowerCase().startsWith("fr") ? "fr" : "en",
  theme: "system",
  notifications: true,
  notifyLevel: "all",
});

/** Loads saved settings, falling back to defaults if nothing (or garbage) is stored. */
const load = (): Settings => {
  try {
    return { ...defaults(), ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") };
  } catch {
    return defaults();
  }
};

const Ctx = createContext<AppContext>(null as unknown as AppContext);

/** Hook giving access to settings, translation and formatting. */
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Settings>(load);

  /** Merges a partial change into the settings and persists it. */
  const set = useCallback((patch: Partial<Settings>) => {
    setS((previous) => {
      const next = { ...previous, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* Storage may be unavailable (private mode): the setting just won't persist. */
      }
      return next;
    });
  }, []);

  // Apply the theme to the <html> element; CSS reads it through `[data-theme="..."]`.
  // In "system" mode we follow the operating system and react when it changes.
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme = s.theme === "system" ? (media.matches ? "dark" : "light") : s.theme;
    };
    apply();
    document.documentElement.lang = s.lang;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply); // Cleanup when settings change.
  }, [s.theme, s.lang]);

  // Rebuild the translation and formatting helpers only when the settings change.
  const value = useMemo<AppContext>(() => {
    const dict: Record<Key, string> = s.lang === "fr" ? fr : en;
    const locale = s.lang === "fr" ? "fr-FR" : "en-GB";

    // Replace every "{name}" in the text with the matching parameter.
    const t: TFn = (key, params) => (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(params?.[name] ?? ""));

    const units = s.lang === "fr" ? ["o", "Ko", "Mo", "Go", "To"] : ["B", "KB", "MB", "GB", "TB"];
    const num = (n: number, decimals = 0) => n.toLocaleString(locale, { maximumFractionDigits: decimals });
    const bytes = (n: number) => {
      let i = 0;
      while (n >= 1024 && i < units.length - 1) {
        n /= 1024;
        i++;
      }
      return `${num(n, i ? 1 : 0)} ${units[i]}`;
    };
    const uptime = (seconds: number) => {
      const d = Math.floor(seconds / 86400);
      const h = Math.floor((seconds % 86400) / 3600);
      const m = Math.floor((seconds % 3600) / 60);
      if (d > 0) return `${d} ${t("unit.day")} ${h} ${t("unit.hour")}`;
      if (h > 0) return `${h} ${t("unit.hour")} ${m} ${t("unit.min")}`;
      return `${m} ${t("unit.min")}`;
    };
    // Reason codes are looked up dynamically, so we cast the dictionary to a plain record.
    const reason = (code: string) => (dict as Record<string, string>)[`reason.${code}`] ?? code;

    return { s, set, t, locale, f: { bytes, rate: (n) => `${bytes(n)}/s`, uptime, num, reason } };
  }, [s, set]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
