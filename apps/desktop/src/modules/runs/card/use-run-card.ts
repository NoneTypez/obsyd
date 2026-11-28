import { useCallback, useEffect, useRef, useState } from "react";
import type { RunDetail, RunRow, RunsService } from "../../../core/runs-service";
import { useAlive } from "../../../ui/useAlive";

export type RowLoad = { kind: "loading" } | { kind: "gone" } | { kind: "ready"; row: RunRow };
export type DetailLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; detail: RunDetail };

/**
 * One read at a time: a call while a read is in flight asks for one more read after it, so a burst of the core's
 * events gives at most two reads.
 */
function useCoalesced(read: () => Promise<void>) {
  const state = useRef({ busy: false, again: false });
  return useCallback(async () => {
    if (state.current.busy) {
      state.current.again = true;
      return;
    }
    state.current.busy = true;
    try {
      do {
        state.current.again = false;
        await read();
      } while (state.current.again);
    } finally {
      state.current.busy = false;
    }
  }, [read]);
}

/**
 * The card of one run, in two reads (as P03): the run's row of the list holds the head, so it stands while the
 * card loads or fails; the card itself. Either is read again when the core says the run changed or logged a line.
 */
export function useRunCard(service: RunsService | undefined, runId: string) {
  const [row, setRow] = useState<RowLoad>({ kind: "loading" });
  const [detail, setDetail] = useState<DetailLoad>({ kind: "loading" });
  const alive = useAlive();
  const readRow = useCallback(async () => {
    if (!service) return;
    try {
      const found = (await service.list()).find((r) => r.id === runId);
      if (alive.current) setRow(found ? { kind: "ready", row: found } : { kind: "gone" });
    } catch {
      if (alive.current) setRow({ kind: "gone" });
    }
  }, [service, runId]);
  const readDetail = useCallback(async () => {
    if (!service) return;
    try {
      const read = await service.detail(runId);
      if (alive.current) setDetail({ kind: "ready", detail: read });
    } catch {
      if (alive.current) setDetail({ kind: "error" });
    }
  }, [service, runId]);
  const quietly = useCoalesced(readDetail);
  useEffect(() => {
    void readRow();
    void readDetail();
    const mine = (id: string) => id === runId;
    const stopChange = service?.onChange((id) => {
      if (!mine(id)) return;
      void readRow();
      void quietly();
    });
    const stopLog = service?.onLog((id) => {
      if (mine(id)) void quietly();
    });
    return () => {
      stopChange?.();
      stopLog?.();
    };
  }, [service, runId, readRow, readDetail, quietly]);
  const retry = () => {
    setDetail({ kind: "loading" });
    void readDetail();
  };
  const reload = () => {
    void readRow();
    void quietly();
  };
  return { row, detail, retry, reload };
}
