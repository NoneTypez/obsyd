import { useCallback, useEffect, useRef, useState } from "react";
import type { DepositAddressList, DepositsService } from "../../../../core/deposits-service";

export type AddressesLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; list: DepositAddressList };

/**
 * The deposit addresses of one exchange (E05). «Retry» shows the loading state again; a reload after a change
 * (an address set, cleared, imported or pulled) replaces the rows in place.
 */
export function useAddresses(service: DepositsService | undefined, exchange: string) {
  const [load, setLoad] = useState<AddressesLoad>({ kind: "loading" });
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  const read = useCallback(async () => {
    if (!service) return;
    try {
      const list = await service.list(exchange);
      if (alive.current) setLoad({ kind: "ready", list });
    } catch {
      if (alive.current) setLoad({ kind: "error" });
    }
  }, [service, exchange]);

  useEffect(() => {
    void read();
  }, [read]);

  const retry = () => {
    setLoad({ kind: "loading" });
    void read();
  };
  return { load, retry, reload: () => void read() };
}
