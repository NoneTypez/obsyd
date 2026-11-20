import { useCallback, useEffect, useRef, useState } from "react";
import type { WalletPanel, WalletsService } from "../../../core/wallets-service";

export type PanelLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; panel: WalletPanel };

/**
 * The tokens and the history of one wallet. Opening (and «Retry») shows the loading state; the read after the
 * refresh button replaces the data in place, and `onRefreshed` lets the list read its new value.
 */
export function useWalletPanel(
  service: WalletsService | undefined,
  walletId: string,
  onRefreshed: () => void,
) {
  const [load, setLoad] = useState<PanelLoad>({ kind: "loading" });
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
      const panel = await service.panel(walletId);
      if (alive.current) setLoad({ kind: "ready", panel });
    } catch {
      if (alive.current) setLoad({ kind: "error" });
    }
  }, [service, walletId]);

  useEffect(() => {
    setLoad({ kind: "loading" });
    void read();
  }, [read]);

  const retry = () => {
    setLoad({ kind: "loading" });
    void read();
  };

  // A refused refresh (locked, busy, a silent source) leaves the stored data; both are read either way.
  const refresh = async () => {
    if (!service || busy) return;
    setBusy(true);
    await service.refreshWallet(walletId).catch(() => undefined);
    if (alive.current) setBusy(false);
    await read();
    onRefreshed();
  };

  return { load, busy, retry, refresh };
}
