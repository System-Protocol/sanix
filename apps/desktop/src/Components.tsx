/**
 * Components screen: the detailed view of every part of the machine
 * (processor, memory, storage, drive health, graphics, network, system, programs).
 */
import { useMemo, useState, type ReactNode } from "react";
import { useApp } from "./context";
import { aggregateProcesses, levelOf, type Level } from "./insights";
import type { Key } from "./lang";
import { Bar, Card, Chip, Info } from "./ui";
import type { DiskStatus, Metric, Payload } from "./types";

/** Maps a drive's SMART status to a display level. */
const SMART_LEVEL: Record<DiskStatus, Level> = { healthy: "good", warning: "warn", unhealthy: "crit", unknown: "na" };

/** Shows a metric's value, or "N/A" (with the reason as a tooltip) when unavailable. */
function Val<T>({ metric, format }: { metric: Metric<T>; format: (v: T) => string }) {
  const { t, f } = useApp();
  return metric.status === "available" ? <>{format(metric.value)}</> : <span className="muted" title={f.reason(metric.value)}>{t("na")}</span>;
}

/** A "label ........ value" row. */
const Stat = ({ k, children }: { k: ReactNode; children: ReactNode }) => (
  <div className="stat">
    <span>{k}</span>
    <b>{children}</b>
  </div>
);

export default function Components({ p }: { p: Payload }) {
  const { t, f } = useApp();
  const s = p.snapshot;

  // State of the program table: search text and sort column.
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"cpu" | "mem">("cpu");

  const programs = useMemo(
    () =>
      aggregateProcesses(s.processes)
        .filter((a) => a.name.toLowerCase().includes(query.toLowerCase()))
        .sort((a, b) => (sort === "cpu" ? b.cpu - a.cpu : b.mem - a.mem))
        .slice(0, 25),
    [s.processes, query, sort],
  );

  const memPct = s.memory.total ? (s.memory.used / s.memory.total) * 100 : 0;
  const swapPct = s.memory.swap_total ? (s.memory.swap_used / s.memory.swap_total) * 100 : 0;
  const physical = s.cpu.physical_cores.status === "available" ? s.cpu.physical_cores.value : "?";

  return (
    <>
      <div className="grid two">
        {/* Processor */}
        <Card title={t("vital.cpu")} info={t("info.cpu")}>
          <p className="headline">{s.cpu.model}</p>
          <p className="muted small">
            {t("comp.cores", { p: physical, l: s.cpu.logical_cores })} · {t("comp.freq", { v: s.cpu.frequency_mhz })}
          </p>
          <Stat k={t("vital.temp")}>
            <Val metric={s.cpu.temperature_c} format={(v) => `${f.num(v)} °C`} />
          </Stat>
          <Stat k={t("vital.cpu")}>{f.num(s.cpu.usage_percent)} %</Stat>
          <h4>
            {t("comp.percore")} <Info>{t("comp.percore.info")}</Info>
          </h4>
          <div className="cores">
            {s.cpu.per_core.map((load, i) => (
              <div key={i} title={`#${i} · ${f.num(load)} %`}>
                <Bar pct={load} level={levelOf(load, 85, 95)} />
              </div>
            ))}
          </div>
        </Card>

        {/* Memory */}
        <Card title={t("vital.mem")} info={t("info.mem")}>
          <Bar pct={memPct} level={levelOf(memPct, 85, 95)} />
          <Stat k={t("comp.mem.used")}>
            {f.bytes(s.memory.used)} / {f.bytes(s.memory.total)} ({f.num(memPct)} %)
          </Stat>
          <Stat k={t("comp.mem.avail")}>{f.bytes(s.memory.available)}</Stat>
          <h4>
            {t("comp.swap")} <Info>{t("comp.swap.info")}</Info>
          </h4>
          <Bar pct={swapPct} level={levelOf(swapPct, 70, 90)} />
          <Stat k={t("comp.mem.used")}>
            {f.bytes(s.memory.swap_used)} / {f.bytes(s.memory.swap_total)}
          </Stat>
        </Card>

        {/* Storage volumes */}
        <Card title={t("comp.volumes")} info={t("info.disk")}>
          {s.disks.map((d) => (
            <div key={d.mount} className="disk">
              <div className="row">
                <span>
                  {d.mount} <em className="muted">{d.fs}</em>
                </span>
                <b>{f.num(d.used_percent)} %</b>
              </div>
              <Bar pct={d.used_percent} level={levelOf(d.used_percent, 85, 95)} />
              <p className="muted small">{t("comp.free", { free: f.bytes(d.available), total: f.bytes(d.total) })}</p>
            </div>
          ))}
        </Card>

        {/* Drive health (SMART) */}
        <Card title={t("comp.smart")} info={t("comp.smart.info")}>
          {s.disk_health.status === "unavailable" ? (
            <p className="muted">{t("smart.na", { reason: f.reason(s.disk_health.value) })}</p>
          ) : (
            s.disk_health.value.map((d) => {
              // When every detail is missing, one sentence is clearer than three "N/A".
              const noDetails = [d.temperature_c, d.wear_percent, d.power_on_hours].every((m) => m.status === "unavailable");
              return (
                <div key={d.name} className="disk">
                  <div className="row">
                    <span>
                      {d.name} <em className="muted">{d.media}</em>
                    </span>
                    <Chip level={SMART_LEVEL[d.status] ?? "na"}>{t(`smart.${d.status}` as Key)}</Chip>
                  </div>
                  {noDetails ? (
                    <p className="muted small">{t("smart.na", { reason: d.temperature_c.status === "unavailable" ? f.reason(d.temperature_c.value) : "" })}</p>
                  ) : (
                    <>
                      <Stat k={t("smart.temp")}>
                        <Val metric={d.temperature_c} format={(v) => `${f.num(v)} °C`} />
                      </Stat>
                      <Stat
                        k={
                          <>
                            {t("smart.wear")} <Info>{t("smart.wear.info")}</Info>
                          </>
                        }
                      >
                        <Val metric={d.wear_percent} format={(v) => `${f.num(v)} %`} />
                      </Stat>
                      <Stat k={t("smart.hours")}>
                        <Val metric={d.power_on_hours} format={(v) => `${f.num(v)} h`} />
                      </Stat>
                    </>
                  )}
                </div>
              );
            })
          )}
        </Card>

        {/* Graphics */}
        <Card title={t("comp.gpu")} info={t("info.gpu")}>
          {s.gpus.status === "unavailable" ? (
            <p className="muted">
              {t("h.gpu.na")} ({f.reason(s.gpus.value)})
            </p>
          ) : (
            s.gpus.value.map((g) => (
              <div key={g.name} className="disk">
                <p className="headline">{g.name}</p>
                <Stat k={t("gpu.load")}>
                  <Val metric={g.load_percent} format={(v) => `${f.num(v)} %`} />
                </Stat>
                <Stat k={t("gpu.temp")}>
                  <Val metric={g.temperature_c} format={(v) => `${f.num(v)} °C`} />
                </Stat>
                <p className="muted small">
                  {g.vram_total.status !== "available"
                    ? ""
                    : g.vram_used.status === "available"
                      ? t("gpu.vram", { used: f.bytes(g.vram_used.value), total: f.bytes(g.vram_total.value) })
                      : /intel|uhd|iris|vega|radeon\(tm\) graphics/i.test(g.name) // Integrated GPUs share the RAM.
                        ? t("gpu.shared", { size: f.bytes(g.vram_total.value) })
                        : t("gpu.vramtotal", { total: f.bytes(g.vram_total.value) })}
                </p>
              </div>
            ))
          )}
        </Card>

        {/* Network and system */}
        <Card title={t("comp.net")} info={t("info.net")}>
          <Stat k={t("comp.net.down")}>↓ {f.rate(s.network.rx_bytes_per_s)}</Stat>
          <Stat k={t("comp.net.up")}>↑ {f.rate(s.network.tx_bytes_per_s)}</Stat>
          <Stat k={t("comp.net.if")}>{s.network.interfaces.length}</Stat>
          <h4>{t("comp.system")}</h4>
          <Stat k={t("comp.host")}>{s.system.host}</Stat>
          <Stat k={t("comp.os")}>
            {s.system.os} {s.system.os_version}
          </Stat>
          <Stat k={t("comp.uptime")}>{f.uptime(s.system.uptime_s)}</Stat>
          {s.system.uptime_s > 14 * 86400 && <p className="muted small">{t("comp.uptime.advice")}</p>}
        </Card>
      </div>

      {/* Programs */}
      <Card title={t("proc.title")} info={t("proc.info")} className="mt">
        <input className="search" placeholder={t("proc.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        <table>
          <thead>
            <tr>
              <th>{t("proc.name")}</th>
              <th className="num">{t("proc.inst")}</th>
              <th className="num sortable" onClick={() => setSort("cpu")}>
                {t("proc.cpu")} {sort === "cpu" && "▼"}
              </th>
              <th className="num sortable" onClick={() => setSort("mem")}>
                {t("proc.mem")} {sort === "mem" && "▼"}
              </th>
            </tr>
          </thead>
          <tbody>
            {programs.map((a) => (
              <tr key={a.name}>
                <td>{a.name}</td>
                <td className="num">{a.count}</td>
                <td className="num">{f.num(a.cpu, 1)} %</td>
                <td className="num">{f.bytes(a.mem)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
