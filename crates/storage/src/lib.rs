//! # sanix-storage
//!
//! Keeps a **history** of measurements in a local SQLite database.
//!
//! Recording one row per second forever would make the database huge, so older data
//! is *down-sampled* (replaced by averages):
//!
//! | Resolution | Kept for | Column `res` |
//! |------------|----------|--------------|
//! | 1 second   | 1 hour   | 0            |
//! | 1 minute   | 7 days   | 1            |
//! | 1 hour     | 1 year   | 2            |

use std::path::Path;

use rusqlite::{params, Connection, Result};
use sanix_core::Snapshot;
use serde::Serialize;

const HOUR: i64 = 3_600_000; // Milliseconds in one hour.
const DAY: i64 = 24 * HOUR;

/// The handful of numbers we record for each second.
#[derive(Debug, Clone)]
pub struct Sample {
    pub ts_ms: i64,
    pub cpu: f64,
    pub mem: f64,
    pub rx: f64,
    pub tx: f64,
    /// Usage of the fullest disk.
    pub disk: f64,
    /// `None` when the machine has no temperature sensor (stored as SQL NULL).
    pub cpu_temp: Option<f64>,
    pub gpu: Option<f64>,
}

impl Sample {
    /// Extracts the recorded numbers from a full snapshot.
    pub fn from_snapshot(s: &Snapshot) -> Self {
        let mem = if s.memory.total > 0 {
            s.memory.used as f64 / s.memory.total as f64 * 100.0
        } else {
            0.0
        };
        // Highest GPU load among all GPUs that report one.
        let gpu = s.gpus.available().and_then(|list| {
            list.iter()
                .filter_map(|g| g.load_percent.available().map(|v| *v as f64))
                .reduce(f64::max)
        });
        Self {
            ts_ms: s.timestamp_ms as i64,
            cpu: s.cpu.usage_percent as f64,
            mem,
            rx: s.network.rx_bytes_per_s as f64,
            tx: s.network.tx_bytes_per_s as f64,
            disk: s.disks.iter().map(|d| d.used_percent as f64).fold(0.0, f64::max),
            cpu_temp: s.cpu.temperature_c.available().map(|t| *t as f64),
            gpu,
        }
    }
}

/// One point of a history chart, as sent to the user interface.
#[derive(Debug, Clone, Serialize)]
pub struct HistoryPoint {
    pub ts_ms: i64,
    pub cpu: f64,
    pub mem: f64,
    pub rx: f64,
    pub tx: f64,
    pub disk: f64,
    pub cpu_temp: Option<f64>,
    pub gpu: Option<f64>,
}

/// A handle on the history database.
pub struct Storage {
    conn: Connection,
    /// When down-sampling last ran (maintenance is throttled to every 5 minutes).
    last_maintenance_ms: i64,
}

impl Storage {
    /// Opens (or creates) the database file.
    pub fn open(path: &Path) -> Result<Self> {
        Self::init(Connection::open(path)?)
    }

    /// An in-memory database, used by the tests.
    pub fn open_in_memory() -> Result<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(conn: Connection) -> Result<Self> {
        conn.execute_batch(
            // WAL mode lets us read the history while new rows are being written.
            "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
             CREATE TABLE IF NOT EXISTS metrics (
               ts_ms INTEGER NOT NULL,   -- time, milliseconds since 1970
               res   INTEGER NOT NULL,   -- resolution level (0 = 1 s, 1 = 1 min, 2 = 1 h)
               cpu REAL NOT NULL, mem REAL NOT NULL, rx REAL NOT NULL, tx REAL NOT NULL, disk REAL NOT NULL,
               cpu_temp REAL, gpu REAL,
               PRIMARY KEY (res, ts_ms)
             ) WITHOUT ROWID;",
        )?;
        Ok(Self {
            conn,
            last_maintenance_ms: 0,
        })
    }

    /// Writes several samples in one transaction (much faster than one by one),
    /// then runs maintenance if it is due.
    pub fn insert_batch(&mut self, samples: &[Sample]) -> Result<()> {
        let Some(last) = samples.last() else {
            return Ok(());
        };
        let now = last.ts_ms;

        let tx = self.conn.transaction()?;
        {
            // Preparing the statement once and reusing it is cheaper than re-parsing it.
            let mut stmt = tx.prepare_cached("INSERT OR REPLACE INTO metrics VALUES (?1, 0, ?2, ?3, ?4, ?5, ?6, ?7, ?8)")?;
            for s in samples {
                stmt.execute(params![s.ts_ms, s.cpu, s.mem, s.rx, s.tx, s.disk, s.cpu_temp, s.gpu])?;
            }
        } // `stmt` is dropped here, releasing its borrow of `tx` so we can commit.
        tx.commit()?;

        if now - self.last_maintenance_ms > 300_000 {
            self.maintain(now)?;
            self.last_maintenance_ms = now;
        }
        Ok(())
    }

    /// Down-sampling: averages old rows into coarser rows, then deletes the originals.
    ///
    /// The cut-off times are rounded down to a whole minute / hour so a time bucket is
    /// never aggregated twice from partial data.
    pub fn maintain(&self, now: i64) -> Result<()> {
        // 1-second rows older than one hour become 1-minute rows.
        let cutoff_minutes = (now - HOUR) / 60_000 * 60_000;
        self.conn.execute(
            "INSERT OR REPLACE INTO metrics
             SELECT ts_ms/60000*60000, 1, AVG(cpu), AVG(mem), AVG(rx), AVG(tx), MAX(disk), AVG(cpu_temp), AVG(gpu)
             FROM metrics WHERE res = 0 AND ts_ms < ?1 GROUP BY ts_ms/60000",
            params![cutoff_minutes],
        )?;
        self.conn
            .execute("DELETE FROM metrics WHERE res = 0 AND ts_ms < ?1", params![cutoff_minutes])?;

        // 1-minute rows older than seven days become 1-hour rows.
        let cutoff_hours = (now - 7 * DAY) / HOUR * HOUR;
        self.conn.execute(
            "INSERT OR REPLACE INTO metrics
             SELECT ts_ms/3600000*3600000, 2, AVG(cpu), AVG(mem), AVG(rx), AVG(tx), MAX(disk), AVG(cpu_temp), AVG(gpu)
             FROM metrics WHERE res = 1 AND ts_ms < ?1 GROUP BY ts_ms/3600000",
            params![cutoff_hours],
        )?;
        self.conn
            .execute("DELETE FROM metrics WHERE res = 1 AND ts_ms < ?1", params![cutoff_hours])?;

        // Hourly rows are kept for one year.
        self.conn
            .execute("DELETE FROM metrics WHERE res = 2 AND ts_ms < ?1", params![now - 365 * DAY])?;
        Ok(())
    }

    /// Returns at most about `max_points` points between two instants.
    ///
    /// The database groups rows into fixed time buckets and averages each bucket, so
    /// the chart never receives more data than it can display.
    pub fn history(&self, from_ms: i64, to_ms: i64, max_points: usize) -> Result<Vec<HistoryPoint>> {
        let bucket = ((to_ms - from_ms) / max_points.max(1) as i64).max(1000);
        let mut stmt = self.conn.prepare(
            "SELECT ts_ms/?1*?1, AVG(cpu), AVG(mem), AVG(rx), AVG(tx), MAX(disk), AVG(cpu_temp), AVG(gpu)
             FROM metrics WHERE ts_ms BETWEEN ?2 AND ?3 GROUP BY ts_ms/?1 ORDER BY 1",
        )?;
        let rows = stmt.query_map(params![bucket, from_ms, to_ms], |r| {
            Ok(HistoryPoint {
                ts_ms: r.get(0)?,
                cpu: r.get(1)?,
                mem: r.get(2)?,
                rx: r.get(3)?,
                tx: r.get(4)?,
                disk: r.get(5)?,
                cpu_temp: r.get(6)?,
                gpu: r.get(7)?,
            })
        })?;
        rows.collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(ts_ms: i64, cpu: f64) -> Sample {
        Sample {
            ts_ms,
            cpu,
            mem: 50.0,
            rx: 0.0,
            tx: 0.0,
            disk: 40.0,
            cpu_temp: None,
            gpu: None,
        }
    }

    // The base timestamp below is an exact multiple of one minute, so the time buckets
    // in the tests line up with whole minutes.
    const BASE: i64 = 1_700_000_040_000;

    #[test]
    fn stores_and_buckets() {
        let mut storage = Storage::open_in_memory().unwrap();
        let batch: Vec<Sample> = (0..60).map(|i| sample(BASE + i * 1000, if i < 30 { 10.0 } else { 30.0 })).collect();
        storage.insert_batch(&batch).unwrap();
        // 60 seconds split into 2 buckets of 30 seconds.
        let points = storage.history(BASE, BASE + 60_000, 2).unwrap();
        assert_eq!(points.len(), 2);
        assert!(points.iter().all(|p| p.cpu_temp.is_none()));
    }

    #[test]
    fn old_raw_rows_are_rolled_up() {
        let mut storage = Storage::open_in_memory().unwrap();
        storage.insert_batch(&[sample(BASE, 20.0), sample(BASE + 1000, 40.0)]).unwrap();
        // Two hours later, the two 1-second rows must have been merged into one minute row.
        storage.maintain(BASE + 2 * HOUR).unwrap();
        let points = storage.history(BASE - 1000, BASE + 5000, 10).unwrap();
        assert_eq!(points.len(), 1);
        assert_eq!(points[0].cpu, 30.0); // Average of 20 and 40.
    }
}
