//! Linux provider: kernel hardware-monitor sensors, `nvidia-smi` and `smartctl`.

use sanix_core::{DiskHealth, Metric};
use serde_json::Value;

use super::{common::*, Fast, SensorProvider};

pub struct LinuxProvider;

impl SensorProvider for LinuxProvider {
    fn fast(&self) -> Fast {
        let nvidia = nvidia_gpus();
        let gpus = if nvidia.is_empty() {
            unavailable("no_nvidia_gpu")
        } else {
            Metric::Available(nvidia)
        };
        Fast {
            cpu_temp: components_temp(),
            gpus,
        }
    }

    /// Reads drive health with `smartctl` (package `smartmontools`), which usually
    /// requires root privileges.
    fn slow(&self) -> Metric<Vec<DiskHealth>> {
        // Step 1: ask smartctl which drives exist (`-j` = JSON output).
        let Some(scan) = run("smartctl", &["--scan", "-j"]) else {
            return unavailable("smartctl_missing");
        };
        let Ok(scan) = serde_json::from_str::<Value>(&scan) else {
            return unavailable("smartctl_unreadable");
        };
        let reason = "root_required";

        // Step 2: query each drive for health (-H), attributes (-A) and identity (-i).
        let disks: Vec<DiskHealth> = items(&scan["devices"])
            .into_iter()
            .filter_map(|device| {
                let path = device["name"].as_str()?;
                let report: Value = serde_json::from_str(&run("smartctl", &["-j", "-H", "-A", "-i", path])?).ok()?;

                let status = match report["smart_status"]["passed"].as_bool() {
                    Some(true) => "healthy",
                    Some(false) => "unhealthy",
                    None => "unknown",
                };
                Some(DiskHealth {
                    name: report["model_name"].as_str().unwrap_or(path).to_string(),
                    media: report["device"]["type"].as_str().unwrap_or("").to_string(),
                    status: status.to_string(),
                    size_bytes: report["user_capacity"]["bytes"].as_u64().unwrap_or(0),
                    temperature_c: metric_opt(report["temperature"]["current"].as_f64().map(|t| t as f32), reason),
                    // NVMe drives report "percentage used" as a wear indicator.
                    wear_percent: metric_opt(
                        report["nvme_smart_health_information_log"]["percentage_used"]
                            .as_f64()
                            .map(|w| w as f32),
                        reason,
                    ),
                    power_on_hours: metric_opt(report["power_on_time"]["hours"].as_u64(), reason),
                })
            })
            .collect();

        if disks.is_empty() {
            unavailable("no_disk_readable")
        } else {
            Metric::Available(disks)
        }
    }
}
