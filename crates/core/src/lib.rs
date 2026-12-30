//! # sanix-core
//!
//! The **shared data model** of SANIX.
//!
//! Every other crate speaks this "language": the collector produces a [`Snapshot`],
//! the diagnostics engine reads it, the storage crate records it, and the user
//! interface receives it as JSON. Nothing in this crate depends on the operating
//! system, which keeps it trivial to test.

use serde::{Deserialize, Serialize};

/// A measurement that may not exist on every computer.
///
/// Hardware is wildly different from one machine to another: a desktop may have no
/// temperature sensor, a laptop may hide its SMART data unless the program runs as
/// administrator, and so on. Instead of crashing (or silently returning `0`) we make
/// the *absence* of a value an explicit, first-class state.
///
/// In JSON this looks like `{"status":"available","value":42}` or
/// `{"status":"unavailable","value":"admin_required"}`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "status", content = "value", rename_all = "lowercase")]
pub enum Metric<T> {
    /// The value was measured successfully.
    Available(T),
    /// The value could not be measured. The string is a short machine-readable
    /// *reason code* (for example `"admin_required"`) that the UI translates into
    /// the user's language.
    Unavailable(String),
}

impl<T> Metric<T> {
    /// Borrows the value if it is available, or returns `None`.
    ///
    /// This is handy to write `if let Some(temp) = metric.available() { ... }`
    /// without matching on both variants every time.
    pub fn available(&self) -> Option<&T> {
        match self {
            Metric::Available(value) => Some(value),
            Metric::Unavailable(_) => None,
        }
    }
}

impl<T> Default for Metric<T> {
    /// Before the first measurement, every metric is "pending".
    fn default() -> Self {
        Metric::Unavailable("pending".into())
    }
}

/// Processor information.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CpuInfo {
    /// Marketing name, e.g. "Intel(R) Core(TM) i5-8250U".
    pub model: String,
    /// Physical cores (not counting hyper-threading). Some systems cannot tell.
    pub physical_cores: Metric<usize>,
    /// Logical cores (what the operating system schedules work on).
    pub logical_cores: usize,
    /// Current frequency in megahertz.
    pub frequency_mhz: u64,
    /// Overall load, 0 to 100.
    pub usage_percent: f32,
    /// Load of each logical core, 0 to 100.
    pub per_core: Vec<f32>,
    /// Hottest relevant temperature sensor, in degrees Celsius.
    pub temperature_c: Metric<f32>,
}

/// Memory (RAM) and swap, all values in bytes.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MemoryInfo {
    pub total: u64,
    pub used: u64,
    pub available: u64,
    /// Swap (page file): disk space used as emergency memory.
    pub swap_total: u64,
    pub swap_used: u64,
}

/// One mounted volume (for example `C:\` on Windows or `/` on Linux).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DiskInfo {
    pub name: String,
    /// Where the volume is mounted (drive letter or path).
    pub mount: String,
    /// File system type, e.g. "NTFS".
    pub fs: String,
    /// Capacity in bytes.
    pub total: u64,
    /// Free space in bytes.
    pub available: u64,
    /// Percentage of the capacity that is in use, 0 to 100.
    pub used_percent: f32,
}

/// Network throughput summed over all interfaces.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct NetworkInfo {
    /// Bytes received per second.
    pub rx_bytes_per_s: u64,
    /// Bytes sent per second.
    pub tx_bytes_per_s: u64,
    /// Names of the network interfaces.
    pub interfaces: Vec<String>,
}

/// A running program instance.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    /// Share of the whole processor used by this process, 0 to 100.
    pub cpu_percent: f32,
    /// Resident memory in bytes.
    pub memory_bytes: u64,
}

/// General facts about the machine.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SystemInfo {
    pub os: String,
    pub os_version: String,
    pub host: String,
    /// Seconds since the machine was powered on.
    pub uptime_s: u64,
}

/// A graphics processor.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct GpuInfo {
    pub name: String,
    pub load_percent: Metric<f32>,
    /// Dedicated video memory, in bytes.
    pub vram_total: Metric<u64>,
    pub vram_used: Metric<u64>,
    pub temperature_c: Metric<f32>,
}

/// SMART health information for one physical drive.
///
/// SMART is the self-diagnosis built into drives: it can warn about wear or an
/// imminent failure before data is lost.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DiskHealth {
    pub name: String,
    /// "SSD", "HDD", ...
    pub media: String,
    /// One of `"healthy"`, `"warning"`, `"unhealthy"` or `"unknown"`.
    pub status: String,
    pub size_bytes: u64,
    pub temperature_c: Metric<f32>,
    /// Percentage of the drive's rated lifetime already consumed.
    pub wear_percent: Metric<f32>,
    pub power_on_hours: Metric<u64>,
}

/// Everything SANIX knows about the machine at one instant.
///
/// A new snapshot is produced every second and sent to the user interface.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Snapshot {
    /// Unix time in milliseconds.
    pub timestamp_ms: u64,
    pub cpu: CpuInfo,
    pub memory: MemoryInfo,
    pub disks: Vec<DiskInfo>,
    pub network: NetworkInfo,
    pub processes: Vec<ProcessInfo>,
    pub system: SystemInfo,
    pub gpus: Metric<Vec<GpuInfo>>,
    pub disk_health: Metric<Vec<DiskHealth>>,
}
