/**
 * Builds the exported diagnostic report (Markdown for humans, JSON for tools).
 *
 * The report is generated here, in the interface, so it is written in the language the
 * user selected. The Rust side only writes the resulting text to the chosen file.
 */
import type { Fmt, TFn } from "./context";
import type { Key } from "./lang";
import { aggregateProcesses, verdictOf, type Check } from "./insights";
import type { Payload, ReportFormat } from "./types";
import { APP_VERSION } from "./version";

interface Options {
  t: TFn;
  f: Fmt;
  locale: string;
  /** Whether to list running programs (some users prefer not to share them). */
  procs: boolean;
}

/** Symbols that make the Markdown report scannable. */
const MARK = { good: "✅", warn: "⚠️", crit: "🛑", na: "➖" } as const;

export function buildReport(format: ReportFormat, p: Payload, checks: Check[], o: Options): string {
  const { t, f, locale } = o;
  const s = p.snapshot;
  const verdict = verdictOf(p.health);

  // JSON: complete and machine-readable.
  if (format === "json") {
    return JSON.stringify(
      {
        generator: "SANIX",
        version: APP_VERSION,
        generated_at: new Date().toISOString(),
        verdict,
        health: p.health,
        checks: checks.map(({ id, level, finding, advice }) => ({ id, level, finding, advice })),
        snapshot: { ...s, processes: o.procs ? s.processes : [] },
      },
      null,
      2,
    );
  }

  // Markdown: a readable summary, built line by line.
  const lines: string[] = [];
  lines.push(`# ${t("report.title")}`, "");
  lines.push(`- ${t("report.generated")}: ${new Date().toLocaleString(locale)}`);
  lines.push(`- ${t("report.machine")}: ${s.system.host} · ${s.system.os} ${s.system.os_version}`);
  lines.push(`- ${t("report.score")}: **${p.health.score}/100** — ${t(`verdict.${verdict}` as Key)}`, "");

  lines.push(`## ${t("report.checks")}`, "");
  for (const c of checks) {
    lines.push(`- ${MARK[c.level]} **${c.title}** (${t(`st.${c.level}` as Key)}) — ${c.finding}`);
    if (c.advice) lines.push(`  - ${t("diag.advice")}: ${c.advice}`);
  }

  lines.push("", `## ${t("vital.cpu")} / ${t("vital.mem")}`, "");
  const physical = s.cpu.physical_cores.status === "available" ? s.cpu.physical_cores.value : "?";
  lines.push(`- ${s.cpu.model} — ${t("comp.cores", { p: physical, l: s.cpu.logical_cores })}`);
  lines.push(`- ${t("comp.mem.used")}: ${f.bytes(s.memory.used)} / ${f.bytes(s.memory.total)}`);

  lines.push("", `## ${t("comp.volumes")}`, "");
  for (const d of s.disks) {
    lines.push(`- ${d.mount} (${d.fs}): ${f.num(d.used_percent)} % — ${t("comp.free", { free: f.bytes(d.available), total: f.bytes(d.total) })}`);
  }

  if (o.procs) {
    lines.push("", `## ${t("report.procs")}`, "");
    lines.push(`| ${t("proc.name")} | ${t("proc.inst")} | ${t("proc.cpu")} | ${t("proc.mem")} |`, "|---|---|---|---|");
    const top = aggregateProcesses(s.processes).sort((a, b) => b.cpu - a.cpu).slice(0, 10);
    for (const a of top) lines.push(`| ${a.name} | ${a.count} | ${f.num(a.cpu, 1)} % | ${f.bytes(a.mem)} |`);
  }
  return lines.join("\n") + "\n";
}
