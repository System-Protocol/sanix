/** History screen: charts of the recorded measurements over a chosen period. */
import { useEffect, useState } from "react";
import { TimeChart } from "./charts";
import { useApp } from "./context";
import { source } from "./datasource";
import { Info } from "./ui";
import type { HistoryPoint } from "./types";

/** Selectable periods: [label, duration in seconds]. */
const RANGES: [string, number][] = [["15 min", 900], ["1 h", 3600], ["6 h", 21600], ["24 h", 86400], ["7 d", 604800], ["30 d", 2592000]];

/** Calm, desaturated chart colours that stay readable on light and dark themes. */
const COLORS = { cpu: "#4f7ca8", gpu: "#8a80b0", ram: "#5e8b8f", rx: "#b08d57", tx: "#a8666b", temp: "#b0605a", disk: "#8f8b5a" };

export default function History() {
  const { t, f, s } = useApp();
  const [range, setRange] = useState(3600);
  const [points, setPoints] = useState<HistoryPoint[]>([]);
  const [error, setError] = useState("");

  // Reload when the period changes, then refresh every 10 seconds (new data arrives
  // in the database at that pace).
  useEffect(() => {
    let alive = true; // Prevents updating state after the screen was closed.
    const load = () =>
      source
        .history(range, 300)
        .then((p) => {
          if (alive) {
            setPoints(p);
            setError("");
          }
        })
        .catch((e) => alive && setError(String(e)));
    load();
    const timer = setInterval(load, 10_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [range]);

  const times = points.map((p) => p.ts_ms);
  const percent = (n: number) => `${f.num(n)} %`;
  const hasTemp = points.some((p) => p.cpu_temp !== null);
  const hasGpu = points.some((p) => p.gpu !== null);
  // The period labels use "d" for days; French uses "j".
  const rangeLabel = (label: string) => (s.lang === "fr" ? label.replace(" d", " j") : label);

  return (
    <>
      <div className="toolbar">
        <div className="seg">
          {RANGES.map(([label, seconds]) => (
            <button key={seconds} className={range === seconds ? "on" : ""} onClick={() => setRange(seconds)}>
              {rangeLabel(label)}
            </button>
          ))}
        </div>
        <Info>{t("hist.info")}</Info>
      </div>

      {error && <div className="notice warn">{t("hist.err", { err: error })}</div>}
      {!error && points.length === 0 && <p className="muted">{t("hist.empty")}</p>}

      {points.length > 0 && (
        <div className="grid two">
          <TimeChart
            title={t("hist.cpu")}
            times={times}
            unit={percent}
            max={100}
            series={[{ label: "CPU", color: COLORS.cpu, data: points.map((p) => p.cpu) }, ...(hasGpu ? [{ label: "GPU", color: COLORS.gpu, data: points.map((p) => p.gpu) }] : [])]}
          />
          <TimeChart title={t("hist.mem")} times={times} unit={percent} max={100} series={[{ label: "RAM", color: COLORS.ram, data: points.map((p) => p.mem) }]} />
          <TimeChart
            title={t("hist.net")}
            times={times}
            unit={f.rate}
            series={[{ label: "↓", color: COLORS.rx, data: points.map((p) => p.rx) }, { label: "↑", color: COLORS.tx, data: points.map((p) => p.tx) }]}
          />
          {hasTemp && <TimeChart title={t("hist.temp")} times={times} unit={(n) => `${f.num(n)} °C`} series={[{ label: "CPU", color: COLORS.temp, data: points.map((p) => p.cpu_temp) }]} />}
          <TimeChart title={t("hist.disk")} times={times} unit={percent} max={100} series={[{ label: "%", color: COLORS.disk, data: points.map((p) => p.disk) }]} />
        </div>
      )}
    </>
  );
}
