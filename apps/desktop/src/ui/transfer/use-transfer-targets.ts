import { useCallback, useRef, useState } from "react";
import { useService } from "../../core/services";
import type { TransferTargets } from "../../core/transfers-service";
import { useReadyHold } from "../ReadySignal";

/** One name for a set of wallets, whatever their order: the answer of the core is kept under it. */
export function targetsKey(walletIds: readonly string[]): string {
  return [...walletIds].sort().join("\n");
}

/**
 * What the exchange submenus of a row menu show (W09): the page asks when a menu opens, for the wallets that
 * menu acts on, and the last answer is kept under the key of those wallets. A menu of other wallets has nothing
 * to show until it is asked for, and an answer that comes after a later question is dropped. A refusal (a locked
 * vault) leaves the submenus without rows.
 */
export function useTransferTargets() {
  const service = useService("transfers");
  const [found, setFound] = useState<{ key: string; targets: TransferTargets } | null>(null);
  const [asking, setAsking] = useState(false);
  const last = useRef("");
  const ask = useCallback(
    (walletIds: readonly string[]) => {
      if (!service) return;
      const key = targetsKey(walletIds);
      last.current = key;
      setAsking(true);
      service.targets([...walletIds]).then(
        (targets) => {
          if (last.current !== key) return;
          setFound({ key, targets });
          setAsking(false);
        },
        () => last.current === key && setAsking(false),
      );
    },
    [service],
  );
  useReadyHold(asking);
  const of = useCallback(
    (key: string) => (found?.key === key ? found.targets : undefined),
    [found],
  );
  return { ask, of };
}
