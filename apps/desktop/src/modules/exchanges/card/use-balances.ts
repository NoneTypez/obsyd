import { useCallback, useEffect, useRef, useState } from "react";
import type { BalanceRow, ExchangesService } from "../../../core/exchanges-service";

export type BalancesLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; rows: BalanceRow[] };

/**
 * The stored balances of one account (E04). No account yet (the accounts still load) reads as loading; «Retry»
 * shows the loading state again, a reload after a refresh replaces the rows in place. An answer for an account no
 * longer chosen is dropped.
 */
export function useAccountBalances(
  service: ExchangesService | undefined,
  accountId: string | null,
) {
  const [load, setLoad] = useState<BalancesLoad>({ kind: "loading" });
  const current = useRef(accountId);
  current.current = accountId;

  const read = useCallback(async () => {
    if (!service || accountId === null) return;
    try {
      const balances = await service.balances(accountId);
      if (current.current === accountId) setLoad({ kind: "ready", rows: balances.rows });
    } catch {
      if (current.current === accountId) setLoad({ kind: "error" });
    }
  }, [service, accountId]);

  useEffect(() => {
    setLoad({ kind: "loading" });
    void read();
  }, [read]);

  const retry = () => {
    setLoad({ kind: "loading" });
    void read();
  };
  const reload = useCallback(() => void read(), [read]);
  return { load, retry, reload };
}

/** «Refresh balances» of an exchange (every exchange with `null`): busy while the core reads, then `after`. A refusal
 * (another refresh running, a locked vault) changes nothing on the screen. */
export function useExchangeRefresh(
  service: ExchangesService | undefined,
  exchange: string | null,
  after: () => void,
) {
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const run = () => {
    if (!service || busy) return;
    setBusy(true);
    service
      .refresh(exchange)
      .then(() => {
        if (alive.current) after();
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive.current) setBusy(false);
      });
  };
  return { busy, run };
}
