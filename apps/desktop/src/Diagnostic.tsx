/**
 * Diagnostic screen: runs the full set of checks and presents a clear report with
 * advice, which can be exported or copied.
 */
import { useRef, useState } from "react";
import { useApp } from "./context";
import { source } from "./datasource";
import { buildChecks, diskTrendDays, verdictOf, worst, type Check } from "./insights";
import type { Key } from "./lang";
import { buildReport } from "./report";
import { Card, Chip, Icon, Ring, type IconName } from "./ui";
import type { Payload, ReportFormat } from "./types";

/** Icon of each check. */
const ICON: Record<string, IconName> = { cpu: "cpu", mem: "mem", disk: "disk", smart: "shield", temp: "temp", gpu: "gpu", net: "net", uptime: "clock", trend: "history" };

export default function Diagnostic({ p }: { p: Payload }) {
  const { t, f, locale } = useApp();

  // The measurement keeps changing every second; a ref always gives the newest one
  // when the user presses "Run" or "Export" without re-creating the callbacks.
  const latest = useRef(p);
  latest.current = p;

  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [checks, setChecks] = useState<Check[]>([]);
  const [shown, setShown] = useState(0); // How many results are currently revealed.
  const [format, setFormat] = useState<ReportFormat>("md");
  const [includeProcs, setIncludeProcs] = useState(true);
  const [message, setMessage] = useState("");

  /** Runs the diagnostic: reads the history for the trend, then reveals results one by one. */
  const run = async () => {
    setPhase("running");
    setShown(0);
    setMessage("");

    let trend: number | null = null;
    try {
      trend = diskTrendDays(await source.history(7 * 86400, 300));
    } catch {
      /* History unavailable: the trend check will report "not enough data". */
    }

    const results = buildChecks(latest.current, trend, t, f);
    setChecks(results);
    // Revealing results progressively makes the analysis easier to follow.
    for (let i = 1; i <= results.length; i++) {
      await new Promise((resolve) => setTimeout(resolve, 220));
      setShown(i);
    }
    setPhase("done");
  };

  const makeReport = (fmt: ReportFormat) => buildReport(fmt, latest.current, checks, { t, f, locale, procs: includeProcs });

  const exportReport = async () => {
    try {
      const path = await source.exportReport(format, makeReport(format));
      setMessage(path ? t("export.saved", { path }) : "");
    } catch (e) {
      setMessage(t("export.fail", { err: String(e) }));
    }
  };

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(makeReport("md"));
      setMessage(t("copied"));
    } catch {
      /* The clipboard may be blocked by the system; nothing else to do. */
    }
  };

  // Overall level: after a run, the worst result; before, the live verdict.
  const overall = worst(...checks.map((c) => c.level));
  const verdict = phase === "done" ? (overall === "na" ? "good" : overall) : verdictOf(p.health);

  return (
    <>
      <section className={`card hero ${verdict}`}>
        <Ring value={p.health.score} level={verdict} label={t("score.label")} />
        <div className="hero-text">
          <h1>{t("diag.title")}</h1>
          <p>{t("diag.intro")}</p>
          <button className="btn primary" onClick={run} disabled={phase === "running"}>
            <Icon name="shield" size={18} /> {phase === "running" ? t("diag.running") : phase === "done" ? t("diag.rerun") : t("diag.run")}
          </button>
        </div>
      </section>

      {phase !== "idle" && (
        <ul className="checks">
          {checks.slice(0, shown).map((c) => (
            <li key={c.id} className={`check ${c.level}`}>
              <span className="check-ico">
                <Icon name={ICON[c.id] ?? "check"} size={20} />
              </span>
              <div className="check-body">
                <div className="row">
                  <b>{c.title}</b>
                  <Chip level={c.level}>{t(`st.${c.level}` as Key)}</Chip>
                </div>
                <p>{c.finding}</p>
                {c.advice && (
                  <p className="advice">
                    <Icon name="bulb" size={16} /> <b>{t("diag.advice")}:</b> {c.advice}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {phase === "done" && (
        <Card className="mt">
          <div className="toolbar">
            <div className="seg">
              <button className={format === "md" ? "on" : ""} onClick={() => setFormat("md")}>
                {t("export.md")}
              </button>
              <button className={format === "json" ? "on" : ""} onClick={() => setFormat("json")}>
                {t("export.json")}
              </button>
            </div>
            <label className="check-opt">
              <input type="checkbox" checked={includeProcs} onChange={(e) => setIncludeProcs(e.target.checked)} /> {t("export.procs")}
            </label>
            <span className="spacer" />
            <button className="btn" onClick={copySummary}>
              <Icon name="copy" size={16} /> {t("copy")}
            </button>
            <button className="btn primary" onClick={exportReport}>
              <Icon name="download" size={16} /> {t("export.btn")}
            </button>
          </div>
          {message && <p className="muted small">{message}</p>}
        </Card>
      )}
    </>
  );
}
