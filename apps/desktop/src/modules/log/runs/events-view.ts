import { formatNumber } from "../../../core/format";
import type { Lang } from "../../../core/i18n/lang";
import type { LogLevel, LogLine, LogRunRef } from "../../../core/log-service";
import { errorKey, logText } from "../../../core/run-words";
import type { IconName } from "../../../ui/Icon";
import type { PillKind } from "../../../ui/Pill";

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** The level filter of the «Runs» tab (prototype log.js `LEVELS`). */
export type LevelFilter = "all" | LogLevel;
export const LEVEL_FILTERS: readonly LevelFilter[] = ["all", "info", "warn", "error"];

/** A run by «project · plugin» (the project alone once its plugin was deleted); a line of no run is «System». */
export function runName(run: LogRunRef | null, t: Translate): string {
  if (!run) return t("lg.system");
  return run.plugin ? `${run.project} · ${run.plugin}` : run.project;
}

/**
 * What a line says: a run event in the run card's words (`rn.ev.*`, RN04); a data source in the words of the
 * dashboard's log tile (`dash.log.evt.*`, prototype `tileText`), the run's name as `{run}`.
 */
export function messageOf(line: LogLine, t: Translate, lang: Lang): string {
  if (line.source === "run") return logText(line, t, lang);
  const vars: Record<string, string> = { run: line.run ? runName(line.run, t) : "" };
  for (const { name, value } of line.vars) {
    const key = name === "err" ? errorKey(value) : null;
    vars[name] = key ? t(key) : value;
  }
  return t(`dash.log.evt.${line.event}`, vars);
}

/** A level is always a word and an icon, never a colour alone (prototype log.js `LVL`). */
export function levelPill(level: LogLevel): { kind?: PillKind; icon: IconName } {
  if (level === "error") return { kind: "failed", icon: "alert" };
  if (level === "warn") return { kind: "stopped", icon: "alert" };
  return { icon: "info" };
}

/** The lines whose message, run, step or target holds the query, in any case; all for an empty query. */
export function findLines(lines: LogLine[], query: string, t: Translate, lang: Lang): LogLine[] {
  const wanted = query.trim().toLocaleLowerCase(lang);
  if (!wanted) return lines;
  return lines.filter((line) =>
    [messageOf(line, t, lang), runName(line.run, t), line.step, line.target ?? ""].some((text) =>
      text.toLocaleLowerCase(lang).includes(wanted),
    ),
  );
}

/** «Showing 400 of 10,482 events» while lines are left to load; nothing once all show. */
export function shownOf(
  shown: number,
  total: number,
  more: boolean,
  t: Translate,
  lang: Lang,
): string | null {
  if (!more) return null;
  return t("lg.shown", { shown: formatNumber(lang, shown), total: formatNumber(lang, total) });
}
