import { useCallback, useEffect, useRef, useState } from "react";
import type { ExchangeList, ExchangesService } from "../../core/exchanges-service";

export type ExchangesLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; list: ExchangeList };

/** The exchange list of the core. The first read and «Retry» show the loading state; a reload after a change
 * replaces the rows in place. */
export function useExchanges(service: ExchangesService | undefined) {
  const [load, setLoad] = useState<ExchangesLoad>({ kind: "loading" });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const read = useCallback(async () => {
    if (!service) return;
    try {
      const list = await service.list();
      if (alive.current) setLoad({ kind: "ready", list });
    } catch {
      if (alive.current) setLoad({ kind: "error" });
    }
  }, [service]);

  useEffect(() => {
    void read();
  }, [read]);

  const retry = () => {
    setLoad({ kind: "loading" });
    void read();
  };
  const reload = useCallback(() => void read(), [read]);
  return { load, retry, reload };
}
