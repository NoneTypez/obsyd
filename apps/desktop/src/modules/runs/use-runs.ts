import { useCallback, useEffect, useState } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import type { RunControlError, RunRow, RunsService } from "../../core/runs-service";
import { useToasts } from "../../ui/Toasts";
import { useAlive } from "../../ui/useAlive";

export type RunsLoad = { kind: "loading" } | { kind: "error" } | { kind: "ready"; rows: RunRow[] };

// A refusal that only says the run moved on meanwhile: the list read again shows where it is.
const MOVED: readonly RunControlError["kind"][] = ["Ended", "Paused", "NotPaused", "UnknownRun"];

function moved(error: unknown): boolean {
  const kind = (error as { kind?: string } | null)?.kind;
  return MOVED.some((known) => known === kind);
}

/**
 * The runs of the core: the first read and «Retry» show the loading state; the core's event of any run reads the
 * list again quietly. Pause and resume read it again too; a refusal other than «the run moved on» is a toast.
 */
export function useRuns(service: RunsService | undefined) {
  const { t } = useT();
  const { show } = useToasts();
  const [load, setLoad] = useState<RunsLoad>({ kind: "loading" });
  const alive = useAlive();
  const read = useCallback(async () => {
    if (!service) return;
    try {
      const rows = await service.list();
      if (alive.current) setLoad({ kind: "ready", rows });
    } catch {
      if (alive.current) setLoad({ kind: "error" });
    }
  }, [service]);
  useEffect(() => {
    void read();
    return service?.onChange(() => void read());
  }, [service, read]);
  const retry = () => {
    setLoad({ kind: "loading" });
    void read();
  };
  const control = async (row: RunRow) => {
    if (!service) return;
    try {
      await (row.status === "paused" ? service.resume(row.id) : service.pause(row.id));
    } catch (error) {
      if (!moved(error) && alive.current) {
        show({ kind: "error", title: t("rn.err.run.title"), text: t("rn.error.text") });
      }
    }
    await read();
  };
  return { load, retry, control };
}
