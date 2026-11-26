import { useCallback, useEffect, useState } from "react";
import { useAlive } from "../../../ui/useAlive";

export type TabLoad<T> = { kind: "loading" } | { kind: "error" } | { kind: "ready"; data: T };

/**
 * The read of one tab of the card (J03): made when the tab is shown, again each time it is shown and after a
 * change (`reload`, keeping the old data on screen meanwhile); «Retry» shows the loading state again.
 */
export function useTabRead<T>(read: (() => Promise<T>) | undefined, active: boolean) {
  const [load, setLoad] = useState<TabLoad<T>>({ kind: "loading" });
  const alive = useAlive();
  const fetch = useCallback(async () => {
    if (!read) return;
    try {
      const data = await read();
      if (alive.current) setLoad({ kind: "ready", data });
    } catch {
      if (alive.current) setLoad({ kind: "error" });
    }
  }, [read]);
  useEffect(() => {
    if (active) void fetch();
  }, [active, fetch]);
  const retry = () => {
    setLoad({ kind: "loading" });
    void fetch();
  };
  const reload = () => {
    if (active) void fetch();
  };
  return { load, retry, reload };
}
