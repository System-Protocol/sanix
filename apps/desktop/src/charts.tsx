/**
 * Time-series chart used by the History screen. Hand-written SVG (no chart library),
 * which keeps the application small and the look fully consistent.
 */
import { useApp } from "./context";
import { Card } from "./ui";

/** One curve. `null` values create a gap (sensor not available at that time). */
export interface Series {
  label: string;
  color: string;
  data: (number | null)[];
}

export function TimeChart({ title, series, times, unit, max }: { title: string; series: Series[]; times: number[]; unit: (n: number) => string; max?: number }) {
  const { t, locale } = useApp();

  // Drawing area in SVG units. The SVG stretches to the card width (preserveAspectRatio="none").
  const W = 600;
  const H = 150;
  const PAD = 6;

  // Vertical scale: fixed (e.g. 100 for percentages) or "fit the data plus 10%".
  const values = series.flatMap((s) => s.data).filter((v): v is number => v !== null);
  const top = max ?? Math.max(1, ...values) * 1.1;
  const n = times.length;

  const x = (i: number) => (n < 2 ? 0 : (i / (n - 1)) * W);
  const y = (v: number) => H - PAD - (Math.min(v, top) / top) * (H - 2 * PAD);

  /** Builds an SVG path; "M" starts a line, "L" continues it, a null value lifts the pen. */
  const pathOf = (data: (number | null)[]) => {
    let d = "";
    let penDown = false;
    data.forEach((v, i) => {
      if (v === null) {
        penDown = false;
        return;
      }
      d += `${penDown ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      penDown = true;
    });
    return d;
  };

  // Short ranges show the time only; ranges over 36 hours also show the date.
  const span = n > 1 ? times[n - 1] - times[0] : 0;
  const label = (ms: number) => {
    const date = new Date(ms);
    const time = date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
    return span > 36 * 3_600_000 ? `${date.toLocaleDateString(locale, { day: "2-digit", month: "2-digit" })} ${time}` : time;
  };

  return (
    <Card title={title}>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" preserveAspectRatio="none">
        {[0, 0.5, 1].map((f) => (
          <line key={f} x1="0" x2={W} y1={y(top * f)} y2={y(top * f)} className="grid-line" />
        ))}
        {series.map((s) => (
          <path key={s.label} d={pathOf(s.data)} fill="none" stroke={s.color} strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <div className="row muted">
        <span>{n ? label(times[0]) : ""}</span>
        <span>
          {t("hist.max")} {unit(top)}
        </span>
        <span>{n ? label(times[n - 1]) : ""}</span>
      </div>
      <div className="legend">
        {series.map((s) => {
          const v = s.data.filter((d): d is number => d !== null);
          const average = v.reduce((a, b) => a + b, 0) / (v.length || 1);
          return (
            <span key={s.label}>
              <i style={{ background: s.color }} />
              {s.label} : {v.length ? `${t("hist.avg")} ${unit(average)} · ${t("hist.peak")} ${unit(Math.max(...v))}` : t("na")}
            </span>
          );
        })}
      </div>
    </Card>
  );
}
