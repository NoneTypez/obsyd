import type { Lang } from "../../../core/i18n/lang";
import type { LogEventsPage, LogLine, LogRunRef } from "../../../core/log-service";
import { errorKey, logText } from "../../../core/run-words";

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** The lines the tile shows at most; the body scrolls. */
export const RECENT_LINES = 20;

/** The newest lines first (the core pages them oldest first). */
export function recentLines(page: LogEventsPage): LogLine[] {
  return page.lines.slice(-RECENT_LINES).reverse();
}

/** «Run» for a line of a run, «Data» for a data source (prototype `dash.log.src.*`). */
export function lineSource(line: LogLine): "run" | "data" {
  return line.run ? "run" : "data";
}

const runName = (run: LogRunRef) => (run.plugin ? `${run.project} · ${run.plugin}` : run.project);

// The run events the tile has words of its own for (prototype `tileText`): they name the run in the sentence.
const TILE_WORDS: Record<string, string> = { retry: "retry", limitReached: "limit" };

function tileVars(line: LogLine, t: Translate): Record<string, string> {
  const vars: Record<string, string> = { run: line.run ? runName(line.run) : "" };
  for (const { name, value } of line.vars) {
    const key = name === "err" ? errorKey(value) : null;
    vars[name] = key ? t(key) : value;
  }
  if (line.target !== null) vars.profile = line.target;
  return vars;
}

/**
 * What a line says on the tile: a data source in the tile's words (`dash.log.evt.*`), as the journal says it; a
 * run event in the tile's words where it has them, else «run: » and the journal's words (`rn.ev.*`).
 */
export function tileText(line: LogLine, t: Translate, lang: Lang): string {
  if (line.source !== "run") {
    const { profile: _, ...vars } = tileVars(line, t);
    return t(`dash.log.evt.${line.event}`, vars);
  }
  const own = TILE_WORDS[line.event];
  if (own && line.run) return t(`dash.log.evt.${own}`, tileVars(line, t));
  const text = logText(line, t, lang);
  return line.run ? `${runName(line.run)}: ${text}` : text;
}
