/**
 * TypeScript mirror of the data structures defined in Rust (`crates/core`,
 * `crates/storage` and `crates/diagnostics`).
 *
 * The Rust side serialises these structures to JSON; these types tell the compiler what
 * that JSON looks like. They are written by hand for now; if they drift apart from the
 * Rust definitions, the UI will show wrong or missing data.
 */

/** A measurement that may be missing. Mirrors Rust's `Metric<T>`. */
export type Metric<T> = { status: "available"; value: T } | { status: "unavailable"; value: string /* reason code */ };

export interface Cpu { model: string; physical_cores: Metric<number>; logical_cores: number; frequency_mhz: number; usage_percent: number; per_core: number[]; temperature_c: Metric<number> }
export interface Memory { total: number; used: number; available: number; swap_total: number; swap_used: number }
export interface Disk { name: string; mount: string; fs: string; total: number; available: number; used_percent: number }
export interface Network { rx_bytes_per_s: number; tx_bytes_per_s: number; interfaces: string[] }
export interface Proc { pid: number; name: string; cpu_percent: number; memory_bytes: number }
export interface SystemInfo { os: string; os_version: string; host: string; uptime_s: number }
export interface Gpu { name: string; load_percent: Metric<number>; vram_total: Metric<number>; vram_used: Metric<number>; temperature_c: Metric<number> }
export type DiskStatus = "healthy" | "warning" | "unhealthy" | "unknown";
export interface DiskHealth { name: string; media: string; status: DiskStatus; size_bytes: number; temperature_c: Metric<number>; wear_percent: Metric<number>; power_on_hours: Metric<number> }

/** Everything known about the machine at one instant (sent every second). */
export interface Snapshot { timestamp_ms: number; cpu: Cpu; memory: Memory; disks: Disk[]; network: Network; processes: Proc[]; system: SystemInfo; gpus: Metric<Gpu[]>; disk_health: Metric<DiskHealth[]> }

/** One detected problem. `code` + `subject` + `value` let the UI write a message in any language. */
export interface Alert { severity: "warning" | "critical"; code: string; subject: string; value: number; message: string }
export interface Health { score: number; alerts: Alert[] }

/** What the Rust core emits every second. */
export interface Payload { snapshot: Snapshot; health: Health }

/** One point of a history chart. Optional sensors are `null` when absent. */
export interface HistoryPoint { ts_ms: number; cpu: number; mem: number; rx: number; tx: number; disk: number; cpu_temp: number | null; gpu: number | null }

export type ReportFormat = "md" | "json";
export type View = "overview" | "components" | "history" | "diagnostic" | "settings";

/** Rolling values (last 60 seconds) used by the small live sparklines. */
export interface Hist { cpu: number[]; mem: number[]; rx: number[]; tx: number[] }
