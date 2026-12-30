/**
 * Overview screen: the answer to "is my computer healthy right now?".
 *
 * From top to bottom: a verdict and score, the problems that need attention (with
 * advice), the vital signs, and the programs using the most resources.
 */
import { useMemo } from "react";
import { useApp } from "./context";
import { aggregateProcesses, alertText, verdictOf, vitals, type Vital } from "./insights";
import type { Key } from "./lang";
import { Card, Chip, Icon, Info, Ring, Spark, type IconName } from "./ui";
import type { Hist, Payload } from "./types";

const ICON: Record<Vital["id"], IconName> = { cpu: "cpu", mem: "mem", disk: "disk", temp: "temp", net: "net", gpu: "gpu" };

/** One "vital sign" card: icon, status, big value, sparkline and a plain-language sentence. */
function VitalCard({ vital, hist }: { vital: Vital; hist: Hist }) {
  const { t } = useApp();
  // Only some vitals have a live curve.
  const spark =
    vital.id === "cpu" ? <Spark data={hist.cpu} max={100} /> : vital.id === "mem" ? <Spark data={hist.mem} max={100} /> : vital.id === "net" ? <Spark data={hist.rx} max={0} /> : null;

  return (
    <section className={`card vital ${vital.level}`}>
      <div className="vital-head">
        <span className="vital-ico">
          <Icon name={ICON[vital.id]} size={18} />
        </span>
        <h2>
          {t(`vital.${vital.id}` as Key)}
          <Info>{t(`info.${vital.id}` as Key)}</Info>
        </h2>
        <Chip level={vital.level}>{t(`level.${vital.level}` as Key)}</Chip>
      </div>
      <div className="vital-val">{vital.value}</div>
      <div className="vital-spark">{spark}</div>
      <p className="headline">{vital.headline}</p>
      {vital.tip && <p className="muted small">{vital.tip}</p>}
    </section>
  );
}

export default function Overview({ p, hist }: { p: Payload; hist: Hist }) {
  const { t, f } = useApp();
  const { snapshot: s, health } = p;
  const verdict = verdictOf(health);
  const alertCount = health.alerts.length;

  // `useMemo` recomputes these only when their inputs change, not on every render.
  const vitalList = useMemo(() => vitals(s, t, f), [s, t, f]);
  const programs = useMemo(() => aggregateProcesses(s.processes), [s.processes]);
  const topCpu = [...programs].sort((a, b) => b.cpu - a.cpu).slice(0, 3);
  const topMem = [...programs].sort((a, b) => b.mem - a.mem).slice(0, 3);

  return (
    <>
      {/* Verdict + score ---------------------------------------------------------- */}
      <section className={`card hero ${verdict}`}>
        <Ring value={health.score} level={verdict} label={t("score.label")} />
        <div className="hero-text">
          <h1>
            {t(`verdict.${verdict}` as Key)} <Info title={t("score.info.title")}>{t("score.info")}</Info>
          </h1>
          <p>{alertCount === 0 ? t("verdict.good.sub") : alertCount === 1 ? t("verdict.one") : t("verdict.many", { n: alertCount })}</p>
          <p className="muted small">
            {s.system.host} · {s.system.os} {s.system.os_version} · {s.cpu.model}
          </p>
        </div>
      </section>

      {/* Problems with explanation and advice ------------------------------------- */}
      <h3 className="sec">{t("sec.attention")}</h3>
      {alertCount === 0 ? (
        <div className="notice good">
          <Icon name="check" /> {t("attention.none")}
        </div>
      ) : (
        <ul className="atts">
          {health.alerts.map((alert) => {
            const text = alertText(alert, t);
            const level = alert.severity === "critical" ? "crit" : "warn";
            return (
              <li key={`${alert.code}|${alert.subject}`} className={`att ${level}`}>
                <Icon name="alert" size={22} />
                <div>
                  <b>{text.title}</b>
                  <p>{text.detail}</p>
                  <p className="advice">
                    <Icon name="bulb" size={16} /> {text.advice}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Vital signs -------------------------------------------------------------- */}
      <h3 className="sec">{t("sec.vitals")}</h3>
      <div className="grid">
        {vitalList.map((v) => (
          <VitalCard key={v.id} vital={v} hist={hist} />
        ))}
      </div>

      {/* Biggest consumers -------------------------------------------------------- */}
      <h3 className="sec">
        {t("sec.consumers")} <Info>{t("consumers.info")}</Info>
      </h3>
      <div className="grid two">
        <Card title={t("consumers.cpu")}>
          <ul className="rank">
            {topCpu.map((a) => (
              <li key={a.name}>
                <span className="rank-name">
                  {a.name}
                  {a.count > 1 && <em> ×{a.count}</em>}
                </span>
                <b>{f.num(a.cpu, 1)} %</b>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={t("consumers.mem")}>
          <ul className="rank">
            {topMem.map((a) => (
              <li key={a.name}>
                <span className="rank-name">
                  {a.name}
                  {a.count > 1 && <em> ×{a.count}</em>}
                </span>
                <b>{f.bytes(a.mem)}</b>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
