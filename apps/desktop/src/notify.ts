/**
 * Notifications.
 *
 * A raw alert can flicker (a CPU spike lasting one second is normal). To avoid
 * annoying the user, an alert only triggers a notification when:
 *   1. it has been present for several consecutive seconds ("persistence"), and
 *   2. the same alert has not already been notified in the last 15 minutes ("cooldown"), and
 *   3. it matches the severity the user chose in Settings.
 */
import { useEffect, useRef } from "react";
import { useApp } from "./context";
import { isDemo } from "./datasource";
import { alertText } from "./insights";
import type { Payload } from "./types";

/** A message shown inside the application window. */
export interface Toast {
  id: number;
  level: "good" | "warn" | "crit";
  title: string;
  body: string;
}

/** How many consecutive seconds an alert must last before it is notified (default: 2). */
const MIN_SECONDS: Record<string, number> = { cpu_high: 20, ram_high: 15, temp_high: 10, gpu_temp_high: 10 };
/** Minimum delay between two notifications for the same alert. */
const COOLDOWN_MS = 15 * 60 * 1000;

/**
 * Sends an operating-system notification. Returns `false` if it could not be sent
 * (demo mode, permission refused, or notifications unsupported).
 */
export async function sendSystemNotification(title: string, body: string): Promise<boolean> {
  if (isDemo) return false;
  try {
    // Loaded on demand so the plain web demo never needs the Tauri plugin.
    const plugin = await import("@tauri-apps/plugin-notification");
    let granted = await plugin.isPermissionGranted();
    if (!granted) granted = (await plugin.requestPermission()) === "granted";
    if (granted) plugin.sendNotification({ title, body });
    return granted;
  } catch {
    return false;
  }
}

/** Watches the alerts of each new measurement and notifies when appropriate. */
export function useNotifier(payload: Payload | null, pushToast: (toast: Omit<Toast, "id">) => void) {
  const { s, t } = useApp();

  // Keep the latest settings in a ref so the effect below can read them without
  // re-running every time a setting changes.
  const latest = useRef({ s, t, pushToast });
  latest.current = { s, t, pushToast };

  /** Per alert: how long it has been active and when it was last notified. */
  const tracked = useRef(new Map<string, { seconds: number; lastNotified: number }>());

  useEffect(() => {
    if (!payload) return;
    const { s: settings, t: translate, pushToast: push } = latest.current;
    const now = Date.now();
    const active = new Set<string>();

    for (const alert of payload.health.alerts) {
      const key = `${alert.code}|${alert.subject}`;
      active.add(key);
      const entry = tracked.current.get(key) ?? { seconds: 0, lastNotified: 0 };
      entry.seconds++; // One more second with this alert present.
      tracked.current.set(key, entry);

      if (!settings.notifications) continue;
      if (entry.seconds < (MIN_SECONDS[alert.code] ?? 2)) continue; // Not persistent enough yet.
      if (now - entry.lastNotified < COOLDOWN_MS) continue; // Notified recently.
      if (settings.notifyLevel === "critical" && alert.severity !== "critical") continue;

      entry.lastNotified = now;
      const text = alertText(alert, translate);
      push({ level: alert.severity === "critical" ? "crit" : "warn", title: text.title, body: text.detail });
      void sendSystemNotification(text.title, `${text.detail}\n${text.advice}`);
    }

    // Forget alerts that went away, so they can notify again if they come back.
    for (const key of [...tracked.current.keys()]) if (!active.has(key)) tracked.current.delete(key);
  }, [payload]);
}
