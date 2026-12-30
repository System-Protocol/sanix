/**
 * "Insights": turns raw measurements into plain-language information.
 *
 * This file holds the *interpretation* logic: what counts as normal, high or critical,
 * which sentence to show, and which checks the full diagnostic runs. It is pure logic
 * (no React), so it is easy to read and test.
 */
import type { Fmt, TFn } from "./context";
import type { Key } from "./lang";
import type { Alert, Health, HistoryPoint, Payload, Proc, Snapshot } from "./types";

/** Status of a measurement. "na" means "not available / not assessed". */
export type Level = "good" | "warn" | "crit" | "na";

/** Classifies a value against two thresholds (same defaults as the Rust diagnostics). */
export const levelOf = (value: number, warn: number, crit: number): Level => (value >= crit ? "crit" : value >= warn ? "warn" : "good");

/** The most serious level in a list (critical > warning > good > not available). */
export const worst = (...levels: Level[]): Level =>
  levels.includes("crit") ? "crit" : levels.includes("warn") ? "warn" : levels.every((l) => l === "na") ? "na" : "good";

/** Overall verdict derived from the alerts reported by the Rust core. */
export const verdictOf = (health: Health): "good" | "warn" | "crit" =>
  health.alerts.some((a) => a.severity === "critical") ? "crit" : health.alerts.length ? "warn" : "good";

// ---------------------------------------------------------------------------------
// Processes
// ---------------------------------------------------------------------------------

/** Several processes with the same program name, merged into one row. */
export interface AggProc {
  name: string;
  count: number;
  cpu: number;
  mem: number;
}

/**
 * Browsers and similar programs start many processes with the same name. Users think
 * in terms of programs, not process IDs, so we sum them up by name.
 */
export function aggregateProcesses(processes: Proc[]): AggProc[] {
  const byName = new Map<string, AggProc>();
  for (const p of processes) {
    const key = p.name.toLowerCase();
    const entry = byName.get(key) ?? { name: p.name, count: 0, cpu: 0, mem: 0 };
    entry.count++;
    entry.cpu += p.cpu_percent;
    entry.mem += p.memory_bytes;
    byName.set(key, entry);
  }
  return [...byName.values()];
}

// ---------------------------------------------------------------------------------
// Vital signs (the cards on the Overview screen)
// ---------------------------------------------------------------------------------

export interface Vital {
  id: "cpu" | "mem" | "disk" | "temp" | "net" | "gpu";
  level: Level;
  /** The big number shown on the card. */
  value: string;
  /** One sentence explaining what the value means. */
  headline: string;
  /** Optional extra hint (biggest consumer, free space...). */
  tip?: string;
}

export function vitals(s: Snapshot, t: TFn, f: Fmt): Vital[] {
  const out: Vital[] = [];
  const programs = aggregateProcesses(s.processes);
  /** The program using the most CPU or memory. */
  const top = (key: "cpu" | "mem") => [...programs].sort((a, b) => b[key] - a[key])[0];

  // Processor ------------------------------------------------------------------
  const cpu = s.cpu.usage_percent;
  const cpuLevel = levelOf(cpu, 85, 95);
  out.push({
    id: "cpu",
    level: cpuLevel,
    value: `${f.num(cpu)} %`,
    headline: t(cpu < 35 ? "h.cpu.low" : cpu < 85 ? "h.cpu.normal" : cpu < 95 ? "h.cpu.high" : "h.cpu.max"),
    tip: cpuLevel !== "good" && top("cpu") ? t("tip.top", { name: top("cpu").name }) : undefined,
  });

  // Memory ---------------------------------------------------------------------
  const memPct = s.memory.total ? (s.memory.used / s.memory.total) * 100 : 0;
  const memLevel = levelOf(memPct, 85, 95);
  // Heavy swap usage together with high RAM usage means the machine lacks memory.
  const swapHeavy = s.memory.swap_total > 0 && s.memory.swap_used / s.memory.swap_total > 0.6 && memPct > 75;
  out.push({
    id: "mem",
    level: memLevel,
    value: `${f.num(memPct)} %`,
    headline: t(memPct < 60 ? "h.mem.low" : memPct < 85 ? "h.mem.normal" : memPct < 95 ? "h.mem.high" : "h.mem.max"),
    tip: swapHeavy ? t("tip.swap") : memLevel !== "good" && top("mem") ? t("tip.top", { name: top("mem").name }) : undefined,
  });

  // Storage: the fullest volume is the one that matters ------------------------
  const disk = [...s.disks].sort((a, b) => b.used_percent - a.used_percent)[0];
  if (disk) {
    out.push({
      id: "disk",
      level: levelOf(disk.used_percent, 85, 95),
      value: `${f.num(disk.used_percent)} %`,
      headline: t(disk.used_percent < 85 ? "h.disk.ok" : disk.used_percent < 95 ? "h.disk.high" : "h.disk.full"),
      tip: `${disk.mount} · ${t("comp.free", { free: f.bytes(disk.available), total: f.bytes(disk.total) })}`,
    });
  } else {
    out.push({ id: "disk", level: "na", value: "—", headline: t("h.disk.na") });
  }

  // Temperature ----------------------------------------------------------------
  const temp = s.cpu.temperature_c;
  if (temp.status === "available") {
    const v = temp.value;
    out.push({
      id: "temp",
      level: levelOf(v, 80, 90),
      value: `${f.num(v)} °C`,
      headline: t(v < 60 ? "h.temp.cool" : v < 80 ? "h.temp.normal" : v < 90 ? "h.temp.hot" : "h.temp.max"),
    });
  } else {
    out.push({ id: "temp", level: "na", value: "—", headline: t("h.temp.na") });
  }

  // Network (informational: never "bad") ---------------------------------------
  const busy = s.network.rx_bytes_per_s + s.network.tx_bytes_per_s > 100 * 1024;
  out.push({
    id: "net",
    level: "good",
    value: `↓ ${f.rate(s.network.rx_bytes_per_s)}`,
    headline: t(busy ? "h.net.active" : "h.net.idle"),
    tip: `↑ ${f.rate(s.network.tx_bytes_per_s)}`,
  });

  // Graphics -------------------------------------------------------------------
  const gpu = s.gpus.status === "available" ? s.gpus.value[0] : undefined;
  if (gpu) {
    const load = gpu.load_percent.status === "available" ? gpu.load_percent.value : null;
    const gpuTemp = gpu.temperature_c.status === "available" ? gpu.temperature_c.value : null;
    out.push({
      id: "gpu",
      level: gpuTemp !== null ? levelOf(gpuTemp, 85, 95) : "good",
      value: load !== null ? `${f.num(load)} %` : "—",
      headline: t(load !== null && load >= 60 ? "h.gpu.busy" : "h.gpu.low"),
      tip: gpu.name,
    });
  } else {
    out.push({ id: "gpu", level: "na", value: "—", headline: t("h.gpu.na") });
  }
  return out;
}

// ---------------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------------

/** Builds the title, explanation and advice of an alert in the user's language. */
export function alertText(alert: Alert, t: TFn) {
  const params = { value: Math.round(alert.value), subject: alert.subject };
  const prefix = `alert.${alert.code}`;
  // The key is built dynamically, so we tell TypeScript it is a valid `Key`.
  return {
    title: t(`${prefix}.title` as Key, params),
    detail: t(`${prefix}.detail` as Key, params),
    advice: t(`${prefix}.advice` as Key, params),
  };
}

// ---------------------------------------------------------------------------------
// Disk-space trend
// ---------------------------------------------------------------------------------

/**
 * Estimates when the fullest disk will be full, using a straight-line fit
 * (least-squares linear regression) through the recorded history.
 *
 * Returns:
 * - `null`      when there is not enough history yet (fewer than 20 points / 6 hours),
 * - `Infinity`  when the disk usage is stable or decreasing,
 * - a number    of days until the disk reaches 100% otherwise.
 */
export function diskTrendDays(points: HistoryPoint[]): number | null {
  const valid = points.filter((p) => Number.isFinite(p.disk));
  if (valid.length < 20) return null;
  const t0 = valid[0].ts_ms;
  if (valid[valid.length - 1].ts_ms - t0 < 6 * 3_600_000) return null;

  const xs = valid.map((p) => (p.ts_ms - t0) / 86_400_000); // Time in days.
  const ys = valid.map((p) => p.disk); // Disk usage in percent.
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
  const variance = xs.reduce((sum, x) => sum + (x - meanX) ** 2, 0);
  const slope = variance ? xs.reduce((sum, x, i) => sum + (x - meanX) * (ys[i] - meanY), 0) / variance : 0; // % per day

  // Ignore tiny slopes (< 0.02 % per day): they are measurement noise.
  return slope > 0.02 ? (100 - ys[ys.length - 1]) / slope : Infinity;
}

// ---------------------------------------------------------------------------------
// Full diagnostic
// ---------------------------------------------------------------------------------

/** The outcome of one diagnostic test. */
export interface Check {
  id: string;
  level: Level;
  title: string;
  /** What was found. */
  finding: string;
  /** What to do about it (only set when something needs attention). */
  advice?: string;
}

/** Runs every diagnostic test on the current state and returns the results. */
export function buildChecks(p: Payload, trendDays: number | null, t: TFn, f: Fmt): Check[] {
  const s = p.snapshot;
  const out: Check[] = [];

  /** Adds a result. Advice is only kept for warnings and critical problems. */
  const add = (id: string, level: Level, finding: string, advice?: string) =>
    out.push({ id, level, title: t(`check.${id}` as Key), finding, advice: level === "warn" || level === "crit" ? advice : undefined });

  // 1. Processor
  const cpu = s.cpu.usage_percent;
  add("cpu", levelOf(cpu, 85, 95), t("f.cpu", { value: f.num(cpu) }), t("a.cpu"));

  // 2. Memory
  const memPct = s.memory.total ? (s.memory.used / s.memory.total) * 100 : 0;
  add(
    "mem",
    levelOf(memPct, 85, 95),
    t("f.mem", {
      used: f.bytes(s.memory.used),
      total: f.bytes(s.memory.total),
      value: f.num(memPct),
      swap: `${f.bytes(s.memory.swap_used)} / ${f.bytes(s.memory.swap_total)}`,
    }),
    t("a.mem"),
  );

  // 3. Storage
  const disk = [...s.disks].sort((a, b) => b.used_percent - a.used_percent)[0];
  if (disk) add("disk", levelOf(disk.used_percent, 85, 95), t("f.disk", { name: disk.mount, value: f.num(disk.used_percent), free: f.bytes(disk.available) }), t("a.disk"));
  else add("disk", "na", t("f.disk.na"));

  // 4. Drive health (SMART)
  if (s.disk_health.status === "available") {
    const drives = s.disk_health.value;
    const failing = drives.find((d) => d.status === "unhealthy");
    const warning = drives.find((d) => d.status === "warning");
    // Temperature and wear alerts also influence this check.
    const extra = p.health.alerts
      .filter((a) => a.code === "disk_temp_high" || a.code === "disk_wear")
      .map((a): Level => (a.severity === "critical" ? "crit" : "warn"));
    const level = worst(failing ? "crit" : warning ? "warn" : "good", ...extra);
    const problem = failing ?? warning;
    add("smart", level, problem ? t("f.smart.bad", { name: problem.name }) : t("f.smart.ok", { n: drives.length }), t("a.smart"));
  } else {
    add("smart", "na", t("f.smart.na", { reason: f.reason(s.disk_health.value) }));
  }

  // 5. Temperature
  const temp = s.cpu.temperature_c;
  if (temp.status === "available") add("temp", levelOf(temp.value, 80, 90), t("f.temp", { value: f.num(temp.value) }), t("a.temp"));
  else add("temp", "na", t("f.temp.na"));

  // 6. Graphics
  const gpu = s.gpus.status === "available" ? s.gpus.value[0] : undefined;
  if (gpu) {
    const load = gpu.load_percent.status === "available" ? `${f.num(gpu.load_percent.value)} %` : t("na");
    const gpuTemp = gpu.temperature_c.status === "available" ? gpu.temperature_c.value : null;
    add(
      "gpu",
      gpuTemp !== null ? levelOf(gpuTemp, 85, 95) : "good",
      t("f.gpu", { name: gpu.name, load, temp: gpuTemp !== null ? `${f.num(gpuTemp)} °C` : t("na") }),
      t("a.gpu"),
    );
  } else {
    add("gpu", "na", t("f.gpu.na"));
  }

  // 7. Network (informational)
  add("net", "good", t("f.net", { rx: f.rate(s.network.rx_bytes_per_s), tx: f.rate(s.network.tx_bytes_per_s), n: s.network.interfaces.length }));

  // 8. Uptime: a machine left on for more than two weeks benefits from a restart.
  add("uptime", s.system.uptime_s > 14 * 86400 ? "warn" : "good", t("f.uptime", { value: f.uptime(s.system.uptime_s) }), t("a.uptime"));

  // 9. Disk-space trend
  if (trendDays === null) add("trend", "na", t("f.trend.na"));
  else if (!Number.isFinite(trendDays) || trendDays > 365) add("trend", "good", t("f.trend.stable"));
  else
    add(
      "trend",
      trendDays <= 14 ? "crit" : trendDays <= 60 ? "warn" : "good",
      t("f.trend.days", { value: Math.max(1, Math.round(trendDays)) }),
      t("a.trend"),
    );

  return out;
}
