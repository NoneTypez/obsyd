import { useCallback, useEffect, useState } from "react";
import type { PluginRow, PluginsService } from "../../core/plugins-service";
import { useAlive } from "../../ui/useAlive";

export type PluginsLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; rows: PluginRow[] };

/** The plugins of the core: the first read and «Retry» show the loading state, a change reads it quietly. */
export function usePlugins(service: PluginsService | undefined) {
  const [load, setLoad] = useState<PluginsLoad>({ kind: "loading" });
  const alive = useAlive();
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
  return { load, retry, reload: () => void read() };
}
