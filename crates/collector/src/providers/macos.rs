//! macOS provider. Apple restricts low-level hardware access, so only drive status
//! (through `diskutil`) and NVIDIA GPUs are supported.

use sanix_core::{DiskHealth, Metric};

use super::{common::*, Fast, SensorProvider};

pub struct MacProvider;

/// Finds a line starting with `key` inside a block of `diskutil` output and returns
/// the text after it.
fn field<'a>(block: &'a str, key: &str) -> Option<&'a str> {
    block.lines().find_map(|line| line.trim().strip_prefix(key).map(|rest| rest.trim()))
}

impl SensorProvider for MacProvider {
    fn fast(&self) -> Fast {
        let nvidia = nvidia_gpus();
        let gpus = if nvidia.is_empty() {
            unavailable("no_nvidia_gpu")
        } else {
            Metric::Available(nvidia)
        };
        Fast {
            cpu_temp: unavailable("macos_restricted"),
            gpus,
        }
    }

    fn slow(&self) -> Metric<Vec<DiskHealth>> {
        let Some(output) = run("diskutil", &["info", "-all"]) else {
            return unavailable("diskutil_unavailable");
        };
        let mut disks: Vec<DiskHealth> = Vec::new();

        // `diskutil info -all` separates each device with a line of asterisks.
        for block in output.split("**********") {
            let (Some(name), Some(smart)) = (field(block, "Device / Media Name:"), field(block, "SMART Status:")) else {
                continue;
            };
            // Skip devices without SMART and devices we already listed.
            if smart.eq_ignore_ascii_case("Not Supported") || disks.iter().any(|d| d.name == name) {
                continue;
            }
            let status = match smart.to_lowercase().as_str() {
                "verified" => "healthy",
                "failing" => "unhealthy",
                _ => "unknown",
            };
            disks.push(DiskHealth {
                name: name.to_string(),
                status: status.to_string(),
                temperature_c: unavailable("macos_restricted"),
                wear_percent: unavailable("macos_restricted"),
                power_on_hours: unavailable("macos_restricted"),
                // Every remaining field takes its default value.
                ..Default::default()
            });
        }

        if disks.is_empty() {
            unavailable("no_smart_disk")
        } else {
            Metric::Available(disks)
        }
    }
}
