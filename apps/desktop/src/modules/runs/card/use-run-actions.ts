import { useState } from "react";
import { useNavigate } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import type { FollowUpWhich, RunDetail, RunsService } from "../../../core/runs-service";
import { useToasts } from "../../../ui/Toasts";
import { useAlive } from "../../../ui/useAlive";

export type RunDialog = "stop" | "retry" | "again" | "rest";

// A refusal that only says the run moved on meanwhile: the card read again shows where it is.
const MOVED = ["Ended", "Paused", "NotPaused", "UnknownRun", "StillGoing"];

function moved(error: unknown): boolean {
  return MOVED.includes((error as { kind?: string } | null)?.kind ?? "");
}

/**
 * What the head of the card does: pause and resume at once (ADR 0020, the same permit), stop and «Retry failed»
 * of a run that goes on after their dialog, «Retry failed» and «Run the rest» of an ended run as a new run whose
 * permit is typed by the number of its targets; the new run's card opens.
 */
export function useRunActions(
  service: RunsService | undefined,
  detail: RunDetail | undefined,
  options: { reload: () => void; opened?: RunDialog | undefined },
) {
  const { t } = useT();
  const { show } = useToasts();
  const navigate = useNavigate();
  const alive = useAlive();
  const [dialog, setDialog] = useState<RunDialog | null>(options.opened ?? null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { reload } = options;
  // A dialog's action closes its dialog when it is answered; pause and resume have none.
  const act = async (step: () => Promise<unknown>, closes = true) => {
    setBusy(true);
    try {
      await step();
    } catch (error) {
      if (!moved(error) && alive.current) {
        show({ kind: "error", title: t("rn.err.run.title"), text: t("rn.error.text") });
      }
    } finally {
      if (closes && alive.current) setDialog(null);
      if (alive.current) setBusy(false);
      reload();
    }
  };
  const id = detail?.id ?? "";
  const control = () =>
    act(
      () =>
        (detail?.status === "paused" ? service?.resume(id) : service?.pause(id)) ??
        Promise.resolve(null),
      false,
    );
  const stop = () => act(() => service?.stop(id) ?? Promise.resolve(null));
  const retry = () => act(() => service?.retryFailed(id) ?? Promise.resolve(0));
  const followUp = async (which: FollowUpWhich, typed: number) => {
    if (!service) return;
    setBusy(true);
    setFailed(false);
    try {
      const next = await service.followUp(id, which, typed);
      if (alive.current) navigate(`/runs/${next}`);
    } catch {
      if (alive.current) setFailed(true);
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const open = (next: RunDialog | null) => {
    setFailed(false);
    setDialog(next);
  };
  return { dialog, open, busy, failed, control, stop, retry, followUp };
}

export type RunActions = ReturnType<typeof useRunActions>;
