import { useCallback, useEffect, useRef, useState } from "react";
import type { WalletRow, WalletsService } from "../../core/wallets-service";

export type WalletsLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; rows: WalletRow[] };

/**
 * The wallet list of the core and «Refresh balances». The first read (and «Retry») shows the loading state; the
 * read after a refresh replaces the rows in place, so the table stays on the screen with its last data.
 */
export function useWallets(service: WalletsService | undefined) {
  const [load, setLoad] = useState<WalletsLoad>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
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
      const rows = await service.list();
      if (alive.current) setLoad({ kind: "ready", rows });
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

  // A refusal of the refresh (locked, busy, a storage error) leaves the stored data; the list is read either way.
  const refresh = async () => {
    if (!service || busy) return;
    setBusy(true);
    await service.refresh().catch(() => undefined);
    if (alive.current) setBusy(false);
    await read();
  };

  // After the panel refreshed one wallet: its new value and time, the table stays on the screen.
  const reload = useCallback(() => void read(), [read]);

  return { load, busy, retry, refresh, reload };
}
