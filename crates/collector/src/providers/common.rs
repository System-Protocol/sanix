//! Helpers shared by every platform provider.
#![allow(dead_code)] // Some helpers are only used on certain operating systems.

use std::process::Command;

use sanix_core::{GpuInfo, Metric};
use serde_json::Value;
use sysinfo::Components;

/// Runs an external program (without opening a console window) and returns its output.
///
/// Returns `None` if the program is missing or printed nothing. Programs such as
/// `smartctl` may exit with a non-zero code while still printing valid output, so the
/// exit code is deliberately ignored.
///
/// Security note: callers always pass *fixed* arguments, never text typed by a user,
/// so there is no command-injection risk.
pub fn run(program: &str, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new(program);
    cmd.args(args);

    // On Windows, a console program launched from a GUI app would flash a black
    // window. `CREATE_NO_WINDOW` (0x08000000) prevents that.
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }

    let output = cmd.output().ok()?; // `?` returns `None` early if launching failed.
    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

/// Shorthand for building an "unavailable" metric from a reason code.
pub fn unavailable<T>(reason: &str) -> Metric<T> {
    Metric::Unavailable(reason.to_string())
}

/// Converts an `Option` into a `Metric`, using `reason` when the value is missing.
pub fn metric_opt<T>(value: Option<T>, reason: &str) -> Metric<T> {
    match value {
        Some(v) => Metric::Available(v),
        None => unavailable(reason),
    }
}

/// Extracts every number from a JSON value that may be a number, an array or `null`.
/// PowerShell prints a single-element array as a bare number, so we must accept both.
pub fn nums(v: &Value) -> Vec<f64> {
    match v {
        Value::Number(n) => n.as_f64().into_iter().collect(),
        Value::Array(items) => items.iter().flat_map(nums).collect(),
        _ => vec![],
    }
}

/// Lists the items of a JSON value that may be an array, a single object or `null`.
pub fn items(v: &Value) -> Vec<&Value> {
    match v {
        Value::Array(items) => items.iter().collect(),
        Value::Null => vec![],
        single => vec![single],
    }
}

/// Normalises the health words used by different tools into our four states.
pub fn status_of(raw: &str) -> String {
    match raw.to_lowercase().as_str() {
        "healthy" | "ok" => "healthy",
        "warning" => "warning",
        "unhealthy" => "unhealthy",
        _ => "unknown",
    }
    .to_string()
}

/// Hottest processor temperature exposed by the operating system's sensors
/// (hardware-monitor chips on Linux).
pub fn components_temp() -> Metric<f32> {
    let components = Components::new_with_refreshed_list();
    let hottest = components
        .iter()
        // Keep only sensors that describe the processor.
        .filter(|c| {
            let label = c.label().to_lowercase();
            label.contains("cpu") || label.contains("core") || label.contains("package") || label.contains("tctl")
        })
        .map(|c| c.temperature())
        .filter(|t| t.is_finite())
        // Keep the maximum. `fold` carries an `Option` that starts empty.
        .fold(None, |max: Option<f32>, t| Some(max.map_or(t, |m| m.max(t))));
    metric_opt(hottest, "sensor_not_exposed")
}

fn metric_f32(text: &str) -> Metric<f32> {
    metric_opt(text.parse::<f32>().ok(), "driver_not_provided")
}

/// Parses a value expressed in mebibytes and converts it to bytes.
fn metric_mib(text: &str) -> Metric<u64> {
    metric_opt(text.parse::<f64>().ok().map(|m| (m * 1_048_576.0) as u64), "driver_not_provided")
}

/// Reads NVIDIA GPUs through `nvidia-smi`, a tool installed with the NVIDIA driver
/// on every platform. Returns an empty list if it is not installed.
pub fn nvidia_gpus() -> Vec<GpuInfo> {
    let Some(output) = run(
        "nvidia-smi",
        &[
            "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu",
            "--format=csv,noheader,nounits",
        ],
    ) else {
        return vec![];
    };

    // One line per GPU, comma separated: "NVIDIA GeForce MX150, 3, 120, 2048, 45".
    output
        .lines()
        .filter_map(|line| {
            let fields: Vec<&str> = line.split(',').map(str::trim).collect();
            if fields.len() < 5 {
                return None; // Unexpected format: skip the line.
            }
            Some(GpuInfo {
                name: fields[0].to_string(),
                load_percent: metric_f32(fields[1]),
                vram_used: metric_mib(fields[2]),
                vram_total: metric_mib(fields[3]),
                temperature_c: metric_f32(fields[4]),
            })
        })
        .collect()
}
