/**
 * Where the data comes from.
 *
 * The interface never talks to Tauri directly; it talks to a `DataSource`. There are two
 * implementations:
 *   - `tauriSource`: the real application (data from the Rust core over Tauri's IPC),
 *   - `mockSource`:  the web demo in a normal browser (simulated data).
 * The right one is chosen automatically at startup, so the exact same interface code runs
 * in both worlds.
 */
import type { HistoryPoint, Payload, ReportFormat } from "./types";

export interface DataSource {
  /** Calls `cb` with every new measurement. Returns a function that stops the subscription. */
  subscribe(cb: (p: Payload) => void): () => void;
  /** Returns history points for the last `rangeSecs` seconds (about `maxPoints` of them). */
  history(rangeSecs: number, maxPoints: number): Promise<HistoryPoint[]>;
  /** Saves a report. Returns the file path, or "" if the user cancelled. */
  exportReport(format: ReportFormat, content: string): Promise<string>;
}

// ---------------------------------------------------------------------------------
// Real application
// ---------------------------------------------------------------------------------
const tauriSource: DataSource = {
  subscribe(cb) {
    let stopListening: (() => void) | undefined;
    let cancelled = false;

    // An async IIFE: Tauri's API is promise-based but `subscribe` must return synchronously.
    (async () => {
      // Imported lazily so these modules are never loaded in the web demo.
      const { invoke } = await import("@tauri-apps/api/core");
      const { listen } = await import("@tauri-apps/api/event");

      // Show the last known measurement immediately, instead of waiting up to a second.
      const first = await invoke<Payload | null>("latest").catch(() => null);
      if (first && !cancelled) cb(first);

      const unlisten = await listen<Payload>("snapshot", (event) => cb(event.payload));
      if (cancelled) unlisten();
      else stopListening = unlisten;
    })();

    return () => {
      cancelled = true;
      stopListening?.();
    };
  },

  async history(rangeSecs, maxPoints) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<HistoryPoint[]>("history", { rangeSecs, maxPoints });
  },

  async exportReport(format, content) {
    const { invoke } = await import("@tauri-apps/api/core");
    const { save } = await import("@tauri-apps/plugin-dialog");
    // Let the user pick where to save; a null result means they cancelled.
    const path = await save({ defaultPath: `sanix-report.${format}`, filters: [{ name: "SANIX", extensions: [format] }] });
    if (!path) return "";
    await invoke("export_report", { path, content });
    return path;
  },
};

// ---------------------------------------------------------------------------------
// Web demo (simulated data)
// ---------------------------------------------------------------------------------
const GB = 1024 ** 3;

const mockSource: DataSource = {
  subscribe(cb) {
    // Starting values that will drift randomly ("random walk").
    let cpu = 30;
    let ram = 8 * GB;
    let rx = 2e5;
    let tx = 5e4;
    const walk = (v: number, step: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v + (Math.random() - 0.5) * step));
    const ok = <T,>(value: T) => ({ status: "available" as const, value });

    const timer = setInterval(() => {
      cpu = walk(cpu, 25, 3, 99);
      ram = walk(ram, GB / 2, 4 * GB, 15.5 * GB);
      rx = walk(rx, 4e5, 0, 6e6);
      tx = walk(tx, 2e5, 0, 2e6);

      // The demo always shows one warning so the "needs attention" area is visible.
      const alerts: Payload["health"]["alerts"] = [{ severity: "warning", code: "disk_full", subject: "C:\\", value: 88, message: "" }];
      if (cpu > 85) alerts.push({ severity: "warning", code: "cpu_high", subject: "", value: cpu, message: "" });

      cb({
        health: { score: 100 - alerts.length * 8, alerts },
        snapshot: {
          timestamp_ms: Date.now(),
          cpu: {
            model: "Demo CPU @ 3.2GHz",
            physical_cores: ok(4),
            logical_cores: 8,
            frequency_mhz: 3200,
            usage_percent: cpu,
            per_core: Array.from({ length: 8 }, () => walk(cpu, 30, 0, 100)),
            temperature_c: ok(walk(62, 8, 45, 85)),
          },
          memory: { total: 16 * GB, used: ram, available: 16 * GB - ram, swap_total: 4 * GB, swap_used: 0.3 * GB },
          disks: [{ name: "demo", mount: "C:\\", fs: "NTFS", total: 512 * GB, available: 61 * GB, used_percent: 88 }],
          network: { rx_bytes_per_s: rx, tx_bytes_per_s: tx, interfaces: ["eth0"] },
          processes: ["browser", "browser", "editor", "node", "sanix", "player"].map((name, i) => ({
            pid: 100 + i,
            name,
            cpu_percent: walk(10 - i, 6, 0, 40),
            memory_bytes: (1.5 - i * 0.2) * GB,
          })),
          system: { os: "Demo OS", os_version: "1.0", host: "demo-pc", uptime_s: 3 * 86400 + 7200 },
          gpus: ok([{ name: "Demo GPU", load_percent: ok(walk(35, 30, 0, 100)), vram_total: ok(4 * GB), vram_used: ok(1.2 * GB), temperature_c: ok(walk(55, 6, 40, 80)) }]),
          disk_health: ok([{ name: "Demo SSD", media: "SSD", status: "healthy" as const, size_bytes: 512 * GB, temperature_c: ok(38), wear_percent: ok(4), power_on_hours: ok(1820) }]),
        },
      });
    }, 1000);

    return () => clearInterval(timer);
  },

  async history(rangeSecs, maxPoints) {
    const now = Date.now();
    const step = (rangeSecs * 1000) / maxPoints;
    return Array.from({ length: maxPoints }, (_, i) => {
      const ts = now - rangeSecs * 1000 + i * step;
      const wave = Math.sin(ts / (rangeSecs * 80)); // A smooth wave to look realistic.
      return {
        ts_ms: ts,
        cpu: 35 + 25 * wave + Math.random() * 8,
        mem: 60 + 10 * Math.sin(ts / (rangeSecs * 300)),
        rx: 5e5 * (1 + wave) * Math.random(),
        tx: 1e5 * (1 + wave) * Math.random(),
        disk: 80 + (i / maxPoints) * 6,
        cpu_temp: 55 + 12 * wave,
        gpu: 20 + 15 * wave,
      };
    });
  },

  async exportReport(format, content) {
    // In a browser we cannot choose a path: trigger a normal file download instead.
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
    link.download = `sanix-report.${format}`;
    link.click();
    return link.download;
  },
};

/** True when running in a plain browser (the online demo): data is simulated. */
export const isDemo = !("__TAURI_INTERNALS__" in window);
export const source: DataSource = isDemo ? mockSource : tauriSource;
