import type { Lang } from "../../../core/i18n/lang";
import type { LogLine } from "../../../core/log-service";
import { messageOf, runName } from "../runs/events-view";

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** What the details of a line show (prototype log.js `drawer`); the step is drawn in code type, `null` is «—». */
export interface EventView {
  run: string;
  /** The run the line belongs to, for «Open run»; none for a data source. */
  runId: string | null;
  step: string | null;
  item: string;
  attempt: string;
  message: string;
  /** Why a field is empty: no run (`lg.ev.system`), or the whole run and no one target (`lg.ev.noItem`). */
  note: string | null;
}

/** The details of a journal line (LG-03): the same words as its row, the whole message, the target's attempt. */
export function eventView(line: LogLine, t: Translate, lang: Lang): EventView {
  const none = t("lg.none");
  const note = !line.run ? t("lg.ev.system") : line.target ? null : t("lg.ev.noItem");
  return {
    run: runName(line.run, t),
    runId: line.run?.id ?? null,
    step: line.step || null,
    item: line.target || none,
    attempt: line.attempt ? String(line.attempt) : none,
    message: messageOf(line, t, lang),
    note,
  };
}
