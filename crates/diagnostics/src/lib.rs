//! # sanix-diagnostics
//!
//! Turns raw measurements into something a human can act on: a list of **alerts**
//! and a **health score** from 0 to 100.
//!
//! The rules are deliberately simple and transparent: compare a value with a
//! "warning" and a "critical" threshold. Each alert removes points from the score.

use sanix_core::Snapshot;
use serde::{Deserialize, Serialize};

/// The limits above which a measurement becomes a warning or a critical problem.
///
/// `#[serde(default)]` means a configuration file may list only the values it wants
/// to change; every missing value falls back to [`Thresholds::default`].
#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct Thresholds {
    pub cpu_warn: f32,
    pub cpu_crit: f32,
    pub mem_warn: f32,
    pub mem_crit: f32,
    pub disk_warn: f32,
    pub disk_crit: f32,
    pub temp_warn: f32,
    pub temp_crit: f32,
    pub gpu_temp_warn: f32,
    pub gpu_temp_crit: f32,
    pub disk_temp_warn: f32,
    pub disk_temp_crit: f32,
    pub wear_warn: f32,
    pub wear_crit: f32,
}

impl Default for Thresholds {
    fn default() -> Self {
        Self {
            cpu_warn: 85.0,
            cpu_crit: 95.0,
            mem_warn: 85.0,
            mem_crit: 95.0,
            disk_warn: 85.0,
            disk_crit: 95.0,
            temp_warn: 80.0,
            temp_crit: 90.0,
            gpu_temp_warn: 85.0,
            gpu_temp_crit: 95.0,
            disk_temp_warn: 55.0,
            disk_temp_crit: 65.0,
            wear_warn: 80.0,
            wear_crit: 95.0,
        }
    }
}

impl Thresholds {
    /// Builds thresholds from TOML text. Missing keys keep their default value.
    pub fn from_toml(text: &str) -> Result<Self, toml::de::Error> {
        toml::from_str(text)
    }
}

/// How serious an alert is.
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Warning,
    Critical,
}

/// One detected problem.
///
/// The user interface builds a readable message in the user's language from the
/// structured fields (`code`, `subject`, `value`). `message` is an English fallback
/// that is also handy in logs and tests.
#[derive(Debug, Clone, Serialize)]
pub struct Alert {
    pub severity: Severity,
    /// Stable identifier of the kind of problem, e.g. `"disk_full"`.
    pub code: String,
    /// What the alert is about (a drive letter, a GPU name...). Empty when global.
    pub subject: String,
    /// The measured value that triggered the alert.
    pub value: f32,
    pub message: String,
}

/// The result of evaluating a snapshot.
#[derive(Debug, Clone, Serialize)]
pub struct Health {
    /// 100 = perfect. Every alert subtracts points.
    pub score: u8,
    pub alerts: Vec<Alert>,
}

/// Collects alerts while tracking how many score points they cost.
#[derive(Default)]
struct Accumulator {
    alerts: Vec<Alert>,
    penalty: u32,
}

impl Accumulator {
    /// Records an alert. Critical problems cost 20 points, warnings 8.
    fn add(&mut self, severity: Severity, code: &str, subject: &str, value: f32, message: String) {
        self.penalty += if severity == Severity::Critical { 20 } else { 8 };
        self.alerts.push(Alert {
            severity,
            code: code.into(),
            subject: subject.into(),
            value,
            message,
        });
    }

    /// Compares `value` with the two thresholds and records an alert if needed.
    fn level(&mut self, value: f32, warn: f32, crit: f32, code: &str, subject: &str, message: String) {
        if value >= crit {
            self.add(Severity::Critical, code, subject, value, message);
        } else if value >= warn {
            self.add(Severity::Warning, code, subject, value, message);
        }
    }
}

/// Evaluates a snapshot against the thresholds.
pub fn evaluate(snapshot: &Snapshot, t: &Thresholds) -> Health {
    let mut acc = Accumulator::default();

    // Processor load.
    let cpu = snapshot.cpu.usage_percent;
    acc.level(
        cpu,
        t.cpu_warn,
        t.cpu_crit,
        "cpu_high",
        "",
        format!("Processor under heavy load: {cpu:.0}%"),
    );

    // Memory usage (guarded against a zero total, which would divide by zero).
    if snapshot.memory.total > 0 {
        let used = snapshot.memory.used as f32 / snapshot.memory.total as f32 * 100.0;
        acc.level(
            used,
            t.mem_warn,
            t.mem_crit,
            "ram_high",
            "",
            format!("Memory almost full: {used:.0}%"),
        );
    }

    // Each volume is checked separately.
    for disk in &snapshot.disks {
        acc.level(
            disk.used_percent,
            t.disk_warn,
            t.disk_crit,
            "disk_full",
            &disk.mount,
            format!("Disk almost full ({}): {:.0}%", disk.mount, disk.used_percent),
        );
    }

    // Processor temperature, only when a sensor exists.
    if let Some(temp) = snapshot.cpu.temperature_c.available() {
        acc.level(
            *temp,
            t.temp_warn,
            t.temp_crit,
            "temp_high",
            "",
            format!("Processor too hot: {temp:.0} °C"),
        );
    }

    // Graphics card temperature.
    if let Some(gpus) = snapshot.gpus.available() {
        for gpu in gpus {
            if let Some(temp) = gpu.temperature_c.available() {
                acc.level(
                    *temp,
                    t.gpu_temp_warn,
                    t.gpu_temp_crit,
                    "gpu_temp_high",
                    &gpu.name,
                    format!("Graphics card too hot ({}): {temp:.0} °C", gpu.name),
                );
            }
        }
    }

    // Drive health: SMART status, temperature and wear.
    if let Some(disks) = snapshot.disk_health.available() {
        for disk in disks {
            match disk.status.as_str() {
                "unhealthy" => acc.add(
                    Severity::Critical,
                    "smart_failing",
                    &disk.name,
                    0.0,
                    format!("Failing drive: {} (back up your data)", disk.name),
                ),
                "warning" => acc.add(
                    Severity::Warning,
                    "smart_warning",
                    &disk.name,
                    0.0,
                    format!("Drive to watch: {}", disk.name),
                ),
                _ => {}
            }
            if let Some(temp) = disk.temperature_c.available() {
                acc.level(
                    *temp,
                    t.disk_temp_warn,
                    t.disk_temp_crit,
                    "disk_temp_high",
                    &disk.name,
                    format!("Drive too hot ({}): {temp:.0} °C", disk.name),
                );
            }
            if let Some(wear) = disk.wear_percent.available() {
                acc.level(
                    *wear,
                    t.wear_warn,
                    t.wear_crit,
                    "disk_wear",
                    &disk.name,
                    format!("High drive wear ({}): {wear:.0}%", disk.name),
                );
            }
        }
    }

    Health {
        // `saturating_sub` never goes below zero, even with many alerts.
        score: 100u32.saturating_sub(acc.penalty) as u8,
        alerts: acc.alerts,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sanix_core::{DiskHealth, Metric};

    #[test]
    fn healthy_machine_scores_100() {
        let health = evaluate(&Snapshot::default(), &Thresholds::default());
        assert_eq!(health.score, 100);
        assert!(health.alerts.is_empty());
    }

    #[test]
    fn saturated_ram_is_critical() {
        let mut snapshot = Snapshot::default();
        snapshot.memory.total = 100;
        snapshot.memory.used = 97;
        let health = evaluate(&snapshot, &Thresholds::default());
        // One critical alert costs 20 points.
        assert_eq!(health.score, 80);
        assert_eq!(health.alerts[0].severity, Severity::Critical);
        assert_eq!(health.alerts[0].code, "ram_high");
    }

    #[test]
    fn failing_drive_raises_a_smart_alert() {
        let snapshot = Snapshot {
            disk_health: Metric::Available(vec![DiskHealth {
                name: "X".into(),
                status: "unhealthy".into(),
                ..Default::default()
            }]),
            ..Default::default()
        };
        let health = evaluate(&snapshot, &Thresholds::default());
        assert_eq!(health.alerts[0].code, "smart_failing");
        assert_eq!(health.alerts[0].subject, "X");
    }

    #[test]
    fn toml_overrides_only_the_given_keys() {
        let t = Thresholds::from_toml("cpu_warn = 50.0").unwrap();
        assert_eq!(t.cpu_warn, 50.0);
        assert_eq!(t.cpu_crit, 95.0); // Untouched default.
    }
}
