import { useCallback, useEffect, useState } from "react";
import type { PluginPage, PluginRow, PluginsService } from "../../../core/plugins-service";
import { useAlive } from "../../../ui/useAlive";

export type RowLoad =
  | { kind: "loading" }
  /** The list could not be read: the head stays without a name. */
  | { kind: "error" }
  /** No such plugin (any more): the card leaves for the list. */
  | { kind: "gone" }
  | { kind: "ready"; row: PluginRow };

export type PageLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; page: PluginPage };

/**
 * One plugin from the core in two reads (as P03, J02): its row of `list` names the head and holds the switch, so
 * the head stands while the rest loads or fails; `page` gives the entry, the projects and the runs. «Retry» shows
 * the loading page again; `reload` reads both after a change, keeping the old data on screen meanwhile.
 */
export function usePluginPage(service: PluginsService | undefined, id: string) {
  const [row, setRow] = useState<RowLoad>({ kind: "loading" });
  const [page, setPage] = useState<PageLoad>({ kind: "loading" });
  const alive = useAlive();

  const readPage = useCallback(async () => {
    if (!service) return;
    try {
      const data = await service.page(id);
      if (alive.current) setPage({ kind: "ready", page: data });
    } catch (error) {
      if (!alive.current) return;
      if (error === "UnknownPlugin") setRow({ kind: "gone" });
      else setPage({ kind: "error" });
    }
  }, [service, id]);

  const readAll = useCallback(() => {
    if (!service) return;
    service
      .list()
      .then((rows) => {
        if (!alive.current) return;
        const found = rows.find((candidate) => candidate.id === id);
        setRow(found ? { kind: "ready", row: found } : { kind: "gone" });
      })
      .catch(() => alive.current && setRow({ kind: "error" }));
    void readPage();
  }, [service, id, readPage]);

  useEffect(readAll, [readAll]);

  const retry = () => {
    setPage({ kind: "loading" });
    void readPage();
  };
  return { row, page, retry, reload: readAll };
}
