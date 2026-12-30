//! Platform "providers".
//!
//! Each operating system exposes hardware information in a different way. A
//! *provider* hides that difference behind one small interface ([`SensorProvider`]).
//! The right implementation is chosen at compile time with `#[cfg(target_os = ...)]`,
//! so only the code for the current platform is built.

use sanix_core::{DiskHealth, GpuInfo, Metric};

mod common;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

/// The quick-to-read sensors.
pub struct Fast {
    pub cpu_temp: Metric<f32>,
    pub gpus: Metric<Vec<GpuInfo>>,
}

/// What a platform provider must be able to do.
///
/// A *trait* is Rust's version of an interface: a list of methods that different
/// types promise to implement.
pub trait SensorProvider {
    /// Processor temperature and GPU information (cheap, about every 10 s).
    fn fast(&self) -> Fast;
    /// Drive health / SMART (expensive, about every 5 min).
    fn slow(&self) -> Metric<Vec<DiskHealth>>;
}

/// Returns the provider for the operating system this program was compiled for.
#[cfg(target_os = "windows")]
pub fn default_provider() -> Box<dyn SensorProvider> {
    Box::new(windows::WindowsProvider)
}
#[cfg(target_os = "linux")]
pub fn default_provider() -> Box<dyn SensorProvider> {
    Box::new(linux::LinuxProvider)
}
#[cfg(target_os = "macos")]
pub fn default_provider() -> Box<dyn SensorProvider> {
    Box::new(macos::MacProvider)
}
