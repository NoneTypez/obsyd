import { useEffect, useState } from "react";
import type { ProxyRow } from "../../../core/proxies-service";
import { useService } from "../../../core/services";
import { proxyLabel } from "../../../ui/proxy/proxy-form";
import { useAlive } from "../../../ui/useAlive";

/** The proxies of the vault for a choice (P05): `undefined` while they load, without the service or after a refusal. */
export function useProxyList(): ProxyRow[] | undefined {
  const service = useService("proxies");
  const alive = useAlive();
  const [rows, setRows] = useState<ProxyRow[]>();
  useEffect(() => {
    service?.list().then(
      (list) => alive.current && setRows(list),
      () => undefined,
    );
  }, [service]);
  return rows;
}

/** The options of a proxy select: the proxies of the list, and the current one while the list loads. */
export function proxyChoices(
  rows: readonly ProxyRow[] | undefined,
  current?: { id: string; scheme: string; host: string; port: number } | null,
): { value: string; label: string }[] {
  const list = rows ?? (current ? [current] : []);
  return list.map((proxy) => ({ value: proxy.id, label: proxyLabel(proxy) }));
}
