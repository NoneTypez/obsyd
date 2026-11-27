import { useEffect } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { useToasts } from "../../ui/Toasts";
import { useAlive } from "../../ui/useAlive";
import { runToast } from "./run-toast";

/**
 * Hears the core's event of every run while the shell is open and shows a toast when one ends (RN-01, RN02): the
 * run's name and counts are read from the list, its new status comes from the event. Renders nothing itself.
 */
export function RunToasts() {
  const service = useService("runs");
  const translator = useT();
  const { show } = useToasts();
  const alive = useAlive();
  useEffect(() => {
    if (!service) return;
    return service.onChange((runId, status) => {
      void service
        .list()
        .then((rows) => {
          const row = rows.find((r) => r.id === runId);
          const toast = row ? runToast(status, row, translator) : null;
          if (toast && alive.current) show(toast);
        })
        .catch(() => undefined);
    });
  }, [service, translator, show]);
  return null;
}
