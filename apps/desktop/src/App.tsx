/**
 * Application shell: top bar, floating navigation dock, the active screen and toasts.
 *
 * It also owns the live data: it subscribes to the data source once and hands each new
 * measurement to the screens.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Components from "./Components";
import Diagnostic from "./Diagnostic";
import History from "./History";
import Overview from "./Overview";
import Settings from "./Settings";
import { useApp } from "./context";
import { isDemo, source } from "./datasource";
import type { Key } from "./lang";
import { useNotifier, type Toast } from "./notify";
import { HIST, Icon, Logo, type IconName } from "./ui";
import type { Hist, Payload, View } from "./types";

/** Navigation entries: [screen, icon]. The label comes from the translations. */
const NAV: [View, IconName][] = [
  ["overview", "home"],
  ["components", "layers"],
  ["history", "history"],
  ["diagnostic", "shield"],
  ["settings", "gear"],
];

export default function App() {
  const { s, set, t } = useApp();
  const [view, setView] = useState<View>("overview");
  const [payload, setPayload] = useState<Payload | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // The last 60 seconds of a few values, for the sparklines. A ref is enough because it
  // is updated together with `payload`, which already triggers a re-render.
  const hist = useRef<Hist>({ cpu: [], mem: [], rx: [], tx: [] });

  /** Shows a message in the corner for 9 seconds (at most 3 at a time). */
  const pushToast = useCallback((toast: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-2), { ...toast, id }]);
    setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), 9000);
  }, []);

  // Subscribe to live measurements for as long as the app is open.
  useEffect(
    () =>
      source.subscribe((next) => {
        const keepLast = (list: number[], value: number) => {
          list.push(value);
          if (list.length > HIST) list.shift(); // Drop the oldest point.
        };
        const snap = next.snapshot;
        const h = hist.current;
        keepLast(h.cpu, snap.cpu.usage_percent);
        keepLast(h.mem, snap.memory.total ? (snap.memory.used / snap.memory.total) * 100 : 0);
        keepLast(h.rx, snap.network.rx_bytes_per_s);
        keepLast(h.tx, snap.network.tx_bytes_per_s);
        setPayload(next);
      }),
    [],
  );

  useNotifier(payload, pushToast);

  const isDark = document.documentElement.dataset.theme === "dark";

  return (
    <>
      {/* Top bar: brand and quick settings ----------------------------------------- */}
      <header className="topbar">
        <div className="brand">
          <Logo size={32} />
          <span className="wordmark">SANIX</span>
          <span className="live">
            <i />
            {t("live")}
          </span>
        </div>
        <div className="top-actions">
          <button className={`icon-btn ${s.notifications ? "" : "off"}`} onClick={() => set({ notifications: !s.notifications })} title={t("set.notif")}>
            <Icon name="bell" />
          </button>
          <button className="icon-btn" onClick={() => set({ theme: isDark ? "light" : "dark" })} title={t("set.theme")}>
            <Icon name={isDark ? "sun" : "moon"} />
          </button>
          <button className="icon-btn lang" onClick={() => set({ lang: s.lang === "fr" ? "en" : "fr" })} title={t("set.language")}>
            {s.lang === "fr" ? "EN" : "FR"}
          </button>
        </div>
      </header>

      {/* Active screen -------------------------------------------------------------- */}
      <main className="main">
        {isDemo && (
          <div className="notice info">
            {t("demo.banner")}{" "}
            <a href="https://github.com/System-Protocol/sanix/releases" target="_blank" rel="noreferrer">
              {t("demo.dl")}
            </a>
          </div>
        )}
        {!payload ? (
          <p className="loading">{t("loading")}</p>
        ) : view === "overview" ? (
          <Overview p={payload} hist={hist.current} />
        ) : view === "components" ? (
          <Components p={payload} />
        ) : view === "history" ? (
          <History />
        ) : view === "diagnostic" ? (
          <Diagnostic p={payload} />
        ) : (
          <Settings pushToast={pushToast} />
        )}
        {/* Settings does not need data, so it stays reachable even before the first measurement. */}
        {!payload && view === "settings" && <Settings pushToast={pushToast} />}
      </main>

      {/* Floating navigation dock (this app deliberately has no sidebar) ------------ */}
      <nav className="dock" aria-label="Navigation">
        {NAV.map(([id, icon]) => (
          <button key={id} className={view === id ? "on" : ""} onClick={() => setView(id)} aria-current={view === id ? "page" : undefined}>
            <Icon name={icon} size={22} />
            <span>{t(`nav.${id}` as Key)}</span>
          </button>
        ))}
      </nav>

      {/* In-app notifications -------------------------------------------------------- */}
      <div className="toasts">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.level}`}>
            <Icon name={toast.level === "good" ? "check" : "alert"} />
            <div>
              <b>{toast.title}</b>
              <p>{toast.body}</p>
            </div>
            <button onClick={() => setToasts((list) => list.filter((x) => x.id !== toast.id))}>
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
