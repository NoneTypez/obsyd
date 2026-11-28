import { useEffect, useState } from "react";
import { centsPerItem } from "./money";
import type { GoingRun } from "./runs-service";
import { type ActiveRun, type ShellStatus, useService } from "./services";

const NONE: ShellStatus = { runsActive: 0, logErrors: 0 };

/** A run that goes on as the auto-lock screen lists it: whole cents, whole minutes left. */
function activeRun(run: GoingRun, now: number): ActiveRun {
  return {
    id: run.id,
    project: run.project,
    plugin: run.plugin ?? "",
    done: run.actions.done,
    total: run.actions.total ?? run.actions.done,
    spentCents: centsPerItem(run.spent, 1) ?? 0n,
    limitCents: centsPerItem(run.limit, 1) ?? 0n,
    minutesLeft: Math.max(0, Math.floor((Date.parse(run.deadline) - now) / 60_000)),
  };
}

/**
 * The rail counters and the runs behind them (Q99 item 7, RN04). The stub core gives the reference's counters
 * (`shell`); the real core gives the runs of projects that go on from its memory — also while the vault is locked —
 * read again on every change of a run. The journal's counter comes with L01.
 */
export function useShellStatus(now?: number): ShellStatus {
  const shell = useService("shell");
  const runs = useService("runs");
  const [live, setLive] = useState<ShellStatus>(NONE);
  useEffect(() => {
    if (shell || !runs?.going) return;
    let alive = true;
    const read = () =>
      runs.going().then(
        (rows) => {
          if (!alive) return;
          const at = now ?? Date.now();
          setLive({
            runsActive: rows.length,
            logErrors: 0,
            runs: rows.map((r) => activeRun(r, at)),
          });
        },
        () => undefined,
      );
    void read();
    const stop = runs.onChange(() => void read());
    return () => {
      alive = false;
      stop();
    };
  }, [shell, runs, now]);
  return shell ?? live;
}
