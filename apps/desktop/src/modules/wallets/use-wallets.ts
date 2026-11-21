import { useCallback, useEffect, useRef, useState } from "react";
import type { WalletRow, WalletsService } from "../../core/wallets-service";

export type WalletsLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; rows: WalletRow[] };

/**
 * The wallet list of the core and «Refresh balances». The first read (and «Retry») shows the loading state; the
 * read after a refresh replaces the rows in place, so the table stays on the screen with its last data. A refresh
 * the core runs on its own (every five minutes, D02) keeps the button busy too and is read when it ends.
 */
export function useWallets(service: WalletsService | undefined) {
  const [load, setLoad] = useState<WalletsLoad>({ kind: "loading" });
  const [manual, setManual] = useState(false);
  const [running, setRunning] = useState(false);
  const pressed = useRef(false);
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

  // The button reads the list itself after its own refresh; the core's own refresh is read here.
  useEffect(
    () =>
      service?.onRefresh((now) => {
        setRunning(now);
        if (!now && !pressed.current) void read();
      }),
    [service, read],
  );

  const retry = () => {
    setLoad({ kind: "loading" });
    void read();
  };

  // A refusal of the refresh (locked, busy, a storage error) leaves the stored data; the list is read either way.
  const busy = manual || running;
  const refresh = async () => {
    if (!service || busy) return;
    pressed.current = true;
    setManual(true);
    await service.refresh().catch(() => undefined);
    pressed.current = false;
    if (alive.current) setManual(false);
    await read();
  };

  // After the panel refreshed one wallet: its new value and time, the table stays on the screen.
  const reload = useCallback(() => void read(), [read]);

  return { load, busy, retry, refresh, reload };
}
