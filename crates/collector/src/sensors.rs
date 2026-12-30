//! Slow sensors (PowerShell, smartctl, nvidia-smi, ...) read on a background thread.
//!
//! Asking Windows for SMART data can take a second or more. If the main collection
//! loop waited for it, the whole interface would stutter. Instead, a dedicated thread
//! refreshes these values on its own schedule and stores them in shared memory; the
//! main loop only *reads the latest stored value*, which is instantaneous.

use std::{
    panic::{catch_unwind, AssertUnwindSafe},
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};

use sanix_core::{DiskHealth, GpuInfo, Metric};

use crate::providers::default_provider;

/// The latest values produced by the sensor thread.
#[derive(Clone)]
pub struct SensorData {
    pub cpu_temp: Metric<f32>,
    pub gpus: Metric<Vec<GpuInfo>>,
    pub disk_health: Metric<Vec<DiskHealth>>,
}

impl Default for SensorData {
    /// Until the first real measurement arrives, everything is "pending".
    fn default() -> Self {
        // A tiny generic helper: the compiler infers `T` from where it is used.
        // (A closure would not work here, because a closure has one fixed type.)
        fn pending<T>() -> Metric<T> {
            Metric::Unavailable("pending".to_string())
        }
        Self {
            cpu_temp: pending(),
            gpus: pending(),
            disk_health: pending(),
        }
    }
}

/// Owns the shared storage written by the background thread.
pub struct SensorHub {
    /// `Arc` = shared ownership between threads; `Mutex` = only one thread touches the
    /// data at a time. Together they are the standard way to share mutable data in Rust.
    data: Arc<Mutex<SensorData>>,
}

impl SensorHub {
    /// Starts the background thread and returns immediately.
    pub fn start() -> Self {
        let data = Arc::new(Mutex::new(SensorData::default()));
        let shared = Arc::clone(&data); // A second handle moved into the thread.

        thread::spawn(move || {
            // The provider is created inside the thread so it never has to cross threads.
            let provider = default_provider();
            let mut tick = 0u64;
            loop {
                // Temperature and GPU: every 10 seconds.
                // `catch_unwind` converts a panic into an `Err`, so one misbehaving
                // sensor cannot take the whole application down.
                let fast = catch_unwind(AssertUnwindSafe(|| provider.fast()));

                // Drive health is slow and changes rarely: every 30th loop = 5 minutes.
                let slow = if tick.is_multiple_of(30) {
                    Some(catch_unwind(AssertUnwindSafe(|| provider.slow())))
                } else {
                    None
                };

                // Publish the new values. Keep the lock as short as possible.
                if let Ok(mut guard) = shared.lock() {
                    if let Ok(f) = fast {
                        guard.cpu_temp = f.cpu_temp;
                        guard.gpus = f.gpus;
                    }
                    if let Some(Ok(disks)) = slow {
                        guard.disk_health = disks;
                    }
                }
                tick += 1;
                thread::sleep(Duration::from_secs(10));
            }
        });

        Self { data }
    }

    /// Returns a copy of the latest values.
    pub fn read(&self) -> SensorData {
        self.data.lock().map(|g| g.clone()).unwrap_or_default()
    }
}
