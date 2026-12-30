//! # sanix-collector
//!
//! Reads measurements from the machine and assembles a [`Snapshot`].
//!
//! Not every measurement is equally cheap, so they are refreshed at different paces:
//!
//! | Data                          | Refresh rate | Where                          |
//! |-------------------------------|--------------|--------------------------------|
//! | CPU, memory, network          | every 1 s    | [`Collector::collect`]         |
//! | Process list                  | every 3 s    | [`Collector::collect`]         |
//! | Disk usage                    | every 5 s    | [`Collector::collect`]         |
//! | Temperature, GPU              | every 10 s   | background thread (`sensors`)  |
//! | Drive health (SMART)          | every 5 min  | background thread (`sensors`)  |

use std::time::{Instant, SystemTime, UNIX_EPOCH};

use sanix_core::{CpuInfo, DiskInfo, MemoryInfo, Metric, NetworkInfo, ProcessInfo, Snapshot, SystemInfo};
use sysinfo::{Disks, Networks, System};

mod providers;
mod sensors;

use sensors::SensorHub;

/// Collects system measurements. Create it once and call [`Collector::collect`]
/// about once per second.
pub struct Collector {
    /// The `sysinfo` handle that remembers previous values (needed for CPU usage,
    /// which is computed as the difference between two measurements).
    sys: System,
    /// Counts calls to `collect`, used to refresh slow data less often.
    tick: u64,
    /// Cached results of the slower refreshes, reused between refreshes.
    disks: Vec<DiskInfo>,
    procs: Vec<ProcessInfo>,
    /// Background thread reading slow sensors (temperature, GPU, SMART).
    hub: SensorHub,
    /// Network byte counters from the previous call, to compute a rate.
    prev_net: Option<(u64, u64, Instant)>,
    /// Latest (received, sent) bytes per second.
    rates: (u64, u64),
    ifaces: Vec<String>,
}

impl Default for Collector {
    fn default() -> Self {
        Self::new()
    }
}

impl Collector {
    pub fn new() -> Self {
        let mut sys = System::new();
        // CPU usage needs a first measurement to compare against later.
        sys.refresh_cpu();
        Self {
            sys,
            tick: 0,
            disks: vec![],
            procs: vec![],
            hub: SensorHub::start(),
            prev_net: None,
            rates: (0, 0),
            ifaces: vec![],
        }
    }

    /// Takes one measurement of the whole machine.
    pub fn collect(&mut self) -> Snapshot {
        // Fast data: refreshed on every call.
        self.sys.refresh_cpu();
        self.sys.refresh_memory();

        // Slower data: refreshed only on some ticks. `is_multiple_of` is true when the
        // tick counter is a multiple of the given number (0, 3, 6, 9, ... for 3).
        if self.tick.is_multiple_of(3) {
            self.sys.refresh_processes();
            self.procs = self.top_processes();
        }
        if self.tick.is_multiple_of(5) {
            self.disks = read_disks();
        }
        self.update_network();
        self.tick += 1;

        // Latest values from the background sensor thread (never blocks).
        let sensors = self.hub.read();
        let cpus = self.sys.cpus();

        Snapshot {
            timestamp_ms: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0),
            cpu: CpuInfo {
                model: cpus.first().map(|c| c.brand().trim().to_string()).unwrap_or_default(),
                physical_cores: match self.sys.physical_core_count() {
                    Some(n) => Metric::Available(n),
                    None => Metric::Unavailable("physical_cores_unknown".into()),
                },
                logical_cores: cpus.len(),
                frequency_mhz: cpus.first().map(|c| c.frequency()).unwrap_or(0),
                usage_percent: self.sys.global_cpu_info().cpu_usage(),
                per_core: cpus.iter().map(|c| c.cpu_usage()).collect(),
                temperature_c: sensors.cpu_temp,
            },
            memory: MemoryInfo {
                total: self.sys.total_memory(),
                used: self.sys.used_memory(),
                available: self.sys.available_memory(),
                swap_total: self.sys.total_swap(),
                swap_used: self.sys.used_swap(),
            },
            disks: self.disks.clone(),
            network: NetworkInfo {
                rx_bytes_per_s: self.rates.0,
                tx_bytes_per_s: self.rates.1,
                interfaces: self.ifaces.clone(),
            },
            processes: self.procs.clone(),
            system: SystemInfo {
                os: System::name().unwrap_or_default(),
                os_version: System::os_version().unwrap_or_default(),
                host: System::host_name().unwrap_or_default(),
                uptime_s: System::uptime(),
            },
            gpus: sensors.gpus,
            disk_health: sensors.disk_health,
        }
    }

    /// Returns a bounded list of the most relevant processes.
    ///
    /// A machine can run hundreds of processes. Sending all of them every second
    /// would be wasteful, so we keep the 40 busiest by CPU plus the 100 largest by
    /// memory among the rest. The UI groups them by program name.
    fn top_processes(&self) -> Vec<ProcessInfo> {
        // `sysinfo` reports CPU per core (so a process can exceed 100%).
        // Dividing by the core count gives a share of the *whole* processor.
        let cores = self.sys.cpus().len().max(1) as f32;
        let mut all: Vec<ProcessInfo> = self
            .sys
            .processes()
            .iter()
            .map(|(pid, p)| ProcessInfo {
                pid: pid.as_u32(),
                name: p.name().to_string(),
                cpu_percent: p.cpu_usage() / cores,
                memory_bytes: p.memory(),
            })
            .collect();

        // Busiest first. `total_cmp` is a safe way to order floating-point numbers.
        all.sort_by(|a, b| b.cpu_percent.total_cmp(&a.cpu_percent));
        // Keep the first 40 in `all`; `rest` receives everything after them.
        let mut rest = all.split_off(all.len().min(40));
        // Among the rest, keep the biggest memory consumers.
        rest.sort_by_key(|p| std::cmp::Reverse(p.memory_bytes));
        rest.truncate(100);
        all.extend(rest);
        all
    }

    /// Computes the network speed from the difference between two byte counters.
    fn update_network(&mut self) {
        let nets = Networks::new_with_refreshed_list();
        let (mut rx, mut tx) = (0u64, 0u64);
        self.ifaces.clear();
        for (name, data) in &nets {
            // `total_*` are lifetime counters, so we subtract the previous reading.
            rx += data.total_received();
            tx += data.total_transmitted();
            self.ifaces.push(name.clone());
        }
        let now = Instant::now();
        if let Some((prev_rx, prev_tx, prev_time)) = self.prev_net {
            // `max(0.001)` avoids dividing by zero if two calls happen instantly.
            let seconds = now.duration_since(prev_time).as_secs_f64().max(0.001);
            // `saturating_sub` yields 0 instead of panicking if a counter was reset.
            self.rates = (
                (rx.saturating_sub(prev_rx) as f64 / seconds) as u64,
                (tx.saturating_sub(prev_tx) as f64 / seconds) as u64,
            );
        }
        self.prev_net = Some((rx, tx, now));
    }
}

/// Lists mounted volumes with their usage.
fn read_disks() -> Vec<DiskInfo> {
    Disks::new_with_refreshed_list()
        .iter()
        // Ignore empty devices such as card readers with no card.
        .filter(|d| d.total_space() > 0)
        .map(|d| {
            let (total, available) = (d.total_space(), d.available_space());
            DiskInfo {
                name: d.name().to_string_lossy().into_owned(),
                mount: d.mount_point().to_string_lossy().into_owned(),
                fs: d.file_system().to_string_lossy().into_owned(),
                total,
                available,
                used_percent: (total.saturating_sub(available) as f64 / total as f64 * 100.0) as f32,
            }
        })
        .collect()
}
