import { useCallback, useEffect, useState } from "react";
import type { ProjectPage, ProjectRow, ProjectsService } from "../../../core/projects-service";
import { useAlive } from "../../../ui/useAlive";

export type SummaryLoad =
  | { kind: "loading" }
  /** The list could not be read: the head stays without numbers. */
  | { kind: "error" }
  /** No such project (any more): the card leaves for the list. */
  | { kind: "gone" }
  | { kind: "ready"; row: ProjectRow };

export type PageLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; page: ProjectPage };

/**
 * One project from the core in two reads, so the summary stands while the checklist loads or fails (as P03): its row
 * of `list` and the checklist of `page`. «Retry» shows the loading checklist again; `reload` reads both after a
 * change, keeping the old data on screen meanwhile.
 */
export function useProjectPage(service: ProjectsService | undefined, id: string) {
  const [summary, setSummary] = useState<SummaryLoad>({ kind: "loading" });
  const [page, setPage] = useState<PageLoad>({ kind: "loading" });
  const alive = useAlive();

  const readPage = useCallback(async () => {
    if (!service) return;
    try {
      const data = await service.page(id);
      if (alive.current) setPage({ kind: "ready", page: data });
    } catch (error) {
      if (!alive.current) return;
      if (error === "NotFound") setSummary({ kind: "gone" });
      else setPage({ kind: "error" });
    }
  }, [service, id]);

  const readAll = useCallback(() => {
    if (!service) return;
    service
      .list()
      .then((rows) => {
        if (!alive.current) return;
        const row = rows.find((candidate) => candidate.id === id);
        setSummary(row ? { kind: "ready", row } : { kind: "gone" });
      })
      .catch(() => alive.current && setSummary({ kind: "error" }));
    void readPage();
  }, [service, id, readPage]);

  useEffect(readAll, [readAll]);

  const retry = () => {
    setPage({ kind: "loading" });
    void readPage();
  };
  // The notes the core has just saved (J03): the notes tab shows them when it is opened again.
  const keepNotes = useCallback((notes: string) => {
    setPage((now) =>
      now.kind === "ready" ? { kind: "ready", page: { ...now.page, notes } } : now,
    );
  }, []);
  return { summary, page, retry, reload: readAll, keepNotes };
}
