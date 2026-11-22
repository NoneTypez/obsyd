import { useCallback, useEffect, useRef, useState } from "react";
import type { AccountRow, ExchangeRow, ExchangesService } from "../../../core/exchanges-service";

export type AccountsLoad =
  | { kind: "loading" }
  | { kind: "error" }
  /** The exchange has no account (any more): the card leaves for the list. */
  | { kind: "gone" }
  | { kind: "ready"; rows: AccountRow[] };

/** The summary of the card: the exchange's row of the list and the number of wallets, once read. */
export interface CardSummary {
  row: ExchangeRow;
  walletCount: number;
}

function useAlive() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}

/**
 * One exchange from the core in two reads, so the summary stands while the accounts load or fail (as P01): the row
 * of `list` and the accounts of `card`. «Retry» shows the loading state again; a reload after a change replaces the
 * rows in place.
 */
export function useExchangeCard(service: ExchangesService | undefined, exchange: string) {
  const [summary, setSummary] = useState<CardSummary | null>(null);
  const [accounts, setAccounts] = useState<AccountsLoad>({ kind: "loading" });
  const alive = useAlive();

  const read = useCallback(async () => {
    if (!service) return;
    void service
      .list()
      .then((list) => {
        const row = list.rows.find((candidate) => candidate.exchange === exchange);
        if (alive.current && row) setSummary({ row, walletCount: list.walletCount });
      })
      .catch(() => undefined);
    try {
      const rows = await service.card(exchange);
      if (alive.current) setAccounts({ kind: "ready", rows });
    } catch (error) {
      if (alive.current) setAccounts({ kind: error === "UnknownAccount" ? "gone" : "error" });
    }
  }, [service, exchange, alive]);

  useEffect(() => {
    void read();
  }, [read]);

  const retry = () => {
    setAccounts({ kind: "loading" });
    void read();
  };
  const reload = useCallback(() => void read(), [read]);
  return { summary, accounts, retry, reload };
}
