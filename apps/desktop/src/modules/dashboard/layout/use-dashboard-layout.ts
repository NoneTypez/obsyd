import { useCallback, useEffect, useMemo, useState } from "react";
import type { DashboardService, LayoutItem } from "../../../core/dashboard-service";
import { useAlive } from "../../../ui/useAlive";
import { createLatestQueue } from "./latest-queue";
import { defaultLayout } from "./widget-specs";

// The layout the dashboard draws (B02): the one the core keeps, else the default one. A change shows at once and
// is written in the background, the latest change last; a refused write leaves the layout on screen for this
// run and says so (`saveFailed`), the kept one stays what the core had.

type Job = { kind: "save"; items: LayoutItem[] } | { kind: "reset" };

export interface DashboardLayout {
  /** `null` until the core answered. */
  items: LayoutItem[] | null;
  saveFailed: boolean;
  set: (items: LayoutItem[]) => void;
  /** «Reset»: the default layout, and the kept one forgotten. */
  reset: () => void;
  /** Resolves once every write reached the core (tests and closing the edit mode). */
  settled: () => Promise<void>;
}

export function useDashboardLayout(
  service: DashboardService | undefined,
  futures: boolean,
): DashboardLayout {
  const alive = useAlive();
  const [items, setItems] = useState<LayoutItem[] | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    if (!service) {
      setItems(defaultLayout(futures));
      return;
    }
    service.layout().then(
      (kept) => alive.current && setItems(kept ?? defaultLayout(futures)),
      () => alive.current && setItems(defaultLayout(futures)),
    );
  }, [service, futures]);

  const queue = useMemo(
    () =>
      createLatestQueue<Job>(
        async (job) => {
          if (!service) return;
          await (job.kind === "save" ? service.saveLayout(job.items) : service.resetLayout());
          if (alive.current) setSaveFailed(false);
        },
        () => alive.current && setSaveFailed(true),
      ),
    [service],
  );

  const set = useCallback(
    (next: LayoutItem[]) => {
      setItems(next);
      queue.push({ kind: "save", items: next });
    },
    [queue],
  );
  const reset = useCallback(() => {
    setItems(defaultLayout(futures));
    queue.push({ kind: "reset" });
  }, [queue, futures]);

  return { items, saveFailed, set, reset, settled: queue.idle };
}
