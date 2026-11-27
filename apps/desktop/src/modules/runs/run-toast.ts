import type { Translator } from "../../core/i18n/translator";
import type { RunRow, RunState } from "../../core/runs-service";
import type { ToastData } from "../../ui/Toasts";
import { runName, usdShort } from "./runs-view";

/**
 * The toast of a run that ended while the window is open (RN-01): done and failed as the reference draws them;
 * done with errors and stopped at a limit as warnings with the run card's words. A start, a pause, a stop the
 * person made and a run cut short by a restart say nothing (ADR 0086).
 */
export function runToast(status: RunState, row: RunRow, tr: Translator): ToastData | null {
  const { t, plural, lang } = tr;
  const run = runName(row, t("lg.none"));
  const { targets } = row;
  switch (status) {
    case "done":
      return {
        kind: "success",
        title: t("rn.toast.done.title"),
        text: plural("rn.toast.done.text", targets.total, { run }),
      };
    case "failed":
      return {
        kind: "error",
        title: t("rn.toast.failed.title"),
        text: t("rn.toast.failed.text", { run }),
      };
    case "doneErrors":
      return {
        kind: "warning",
        title: t("rn.status.doneErr"),
        text: plural("rn.b.doneErr", targets.failed),
      };
    case "limit": {
      const spent = usdShort(lang, row.spent);
      const limit = row.limit ? usdShort(lang, row.limit) : spent;
      return {
        kind: "warning",
        title: t("rn.status.limit"),
        text: plural("rn.b.limit", targets.stopped, { spent, limit }),
      };
    }
    default:
      return null;
  }
}
