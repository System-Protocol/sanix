//! Windows provider: WMI and Storage data, queried through PowerShell.
//!
//! Why PowerShell? It is installed on every supported Windows version, needs no extra
//! dependency, and most queries below work *without administrator rights*.

use sanix_core::{DiskHealth, GpuInfo, Metric};
use serde_json::Value;

use super::{common::*, Fast, SensorProvider};

pub struct WindowsProvider;

/// One PowerShell script returning, as JSON: the ACPI thermal zones (temperature in
/// kelvin), the 3D-engine GPU load, and the list of video controllers.
/// The script is a single line so it can be passed safely as one command argument.
const FAST_SCRIPT: &str = r#"$ErrorActionPreference='SilentlyContinue'; $t=@(Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation | ForEach-Object { $_.Temperature }); $g=(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Where-Object { $_.Name -like '*engtype_3D*' } | Measure-Object -Property UtilizationPercentage -Sum).Sum; $v=@(Get-CimInstance Win32_VideoController | ForEach-Object { [pscustomobject]@{Name=$_.Name;Ram=$_.AdapterRAM} }); ConvertTo-Json -InputObject ([pscustomobject]@{temps=$t;gpu3d=$g;gpus=$v}) -Compress -Depth 4"#;

/// A second script for drive health. Status works for everyone; temperature, wear and
/// power-on hours (the "reliability counters") usually require administrator rights.
const DISK_SCRIPT: &str = r#"$ErrorActionPreference='SilentlyContinue'; $r=@(Get-PhysicalDisk | ForEach-Object { $c=$_ | Get-StorageReliabilityCounter; [pscustomobject]@{Name=$_.FriendlyName;Media=[string]$_.MediaType;Health=[string]$_.HealthStatus;Size=$_.Size;Temp=$c.Temperature;Wear=$c.Wear;Hours=$c.PowerOnHours} }); ConvertTo-Json -InputObject $r -Compress -Depth 3"#;

/// Runs a script and parses its JSON output.
fn powershell(script: &str) -> Option<Value> {
    // Force UTF-8 output so accented device names are decoded correctly.
    let full = format!("[Console]::OutputEncoding=[Text.Encoding]::UTF8; {script}");
    let output = run(
        "powershell",
        &["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &full],
    )?;
    serde_json::from_str(&output).ok()
}

impl SensorProvider for WindowsProvider {
    fn fast(&self) -> Fast {
        let json = powershell(FAST_SCRIPT);

        // --- Processor temperature --------------------------------------------------
        // The ACPI thermal zone is a coarse, laptop-wide reading rather than a per-core
        // value, but it needs no special rights. Values are in kelvin, hence `- 273.15`.
        let acpi = json.as_ref().and_then(|v| {
            nums(&v["temps"])
                .into_iter()
                .filter(|k| *k > 250.0 && *k < 450.0) // Discard obviously invalid readings.
                .map(|k| (k - 273.15) as f32)
                .reduce(f32::max)
        });
        // Prefer a dedicated sensor if the OS exposes one, otherwise use ACPI.
        let cpu_temp = match (components_temp(), acpi) {
            (available @ Metric::Available(_), _) => available,
            (_, Some(t)) => Metric::Available(t),
            (_, None) => unavailable("acpi_not_exposed"),
        };

        // --- Graphics ---------------------------------------------------------------
        let nvidia = nvidia_gpus();
        let gpu_load = json.as_ref().and_then(|v| v["gpu3d"].as_f64());
        let adapters: Vec<&Value> = json.as_ref().map(|v| items(&v["gpus"])).unwrap_or_default();
        // The 3D load counter is global, so it can only be attributed to a GPU when the
        // machine has exactly one adapter.
        let single_adapter = adapters.len() == 1;

        let mut gpus: Vec<GpuInfo> = adapters
            .iter()
            .filter_map(|adapter| {
                let name = adapter["Name"].as_str()?.to_string();
                // If nvidia-smi answered, it gives richer data: skip the generic entry.
                if !nvidia.is_empty() && name.to_lowercase().contains("nvidia") {
                    return None;
                }
                Some(GpuInfo {
                    name,
                    load_percent: match (single_adapter, gpu_load) {
                        (true, Some(load)) => Metric::Available(load.min(100.0) as f32),
                        _ => unavailable("gpu_load_unmeasurable"),
                    },
                    vram_total: match adapter["Ram"].as_u64() {
                        Some(bytes) if bytes > 0 => Metric::Available(bytes),
                        _ => unavailable("vram_not_exposed"),
                    },
                    vram_used: unavailable("vram_usage_not_exposed"),
                    temperature_c: unavailable("gpu_temp_not_exposed"),
                })
            })
            .collect();
        gpus.extend(nvidia);

        let gpus = if gpus.is_empty() {
            unavailable("no_gpu")
        } else {
            Metric::Available(gpus)
        };
        Fast { cpu_temp, gpus }
    }

    fn slow(&self) -> Metric<Vec<DiskHealth>> {
        let Some(json) = powershell(DISK_SCRIPT) else {
            return unavailable("storage_query_failed");
        };
        let reason = "admin_required";

        let disks: Vec<DiskHealth> = items(&json)
            .into_iter()
            .filter_map(|d| {
                Some(DiskHealth {
                    name: d["Name"].as_str()?.to_string(),
                    media: d["Media"].as_str().unwrap_or("").to_string(),
                    status: status_of(d["Health"].as_str().unwrap_or("")),
                    size_bytes: d["Size"].as_u64().unwrap_or(0),
                    // A temperature of 0 means "not reported", not "freezing".
                    temperature_c: metric_opt(d["Temp"].as_f64().filter(|t| *t > 0.0).map(|t| t as f32), reason),
                    wear_percent: metric_opt(d["Wear"].as_f64().map(|w| w as f32), reason),
                    power_on_hours: metric_opt(d["Hours"].as_u64(), reason),
                })
            })
            .collect();

        if disks.is_empty() {
            unavailable("no_disk_found")
        } else {
            Metric::Available(disks)
        }
    }
}
