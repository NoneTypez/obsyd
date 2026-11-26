import { useCallback, useEffect, useState } from "react";
import type {
  GroupRow,
  ProfilePage,
  ProfileRow,
  ProfilesService,
} from "../../../core/profiles-service";
import { useAlive } from "../../../ui/useAlive";

/** The summary of the page: the profile's row of the list, the name of its group (`null`: no group) and every
 * group, for «Edit profile» (P04). */
export interface ProfileSummaryData {
  row: ProfileRow;
  group: string | null;
  groups: GroupRow[];
}

export type SummaryLoad =
  | { kind: "loading" }
  /** The list could not be read: the head stays without numbers. */
  | { kind: "error" }
  /** No such profile (any more): the page leaves for the list. */
  | { kind: "gone" }
  | { kind: "ready"; data: ProfileSummaryData };

export type PageLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; page: ProfilePage };

async function readSummary(service: ProfilesService, id: string): Promise<SummaryLoad> {
  const [rows, groups] = await Promise.all([service.list(), service.groups()]);
  const row = rows.find((candidate) => candidate.id === id);
  if (!row) return { kind: "gone" };
  const group = groups.groups.find((candidate) => candidate.id === row.groupId)?.name ?? null;
  return { kind: "ready", data: { row, group, groups: groups.groups } };
}

/**
 * One profile from the core in two reads, so the summary stands while the tabs load or fail (as P01, E03): its row
 * of `list` with its group's name, and the tabs of `page`. «Retry» shows the loading state of the tabs again;
 * `saveNotes` saves the notes and keeps them in the page; `reload` reads both again after a change (P04).
 */
export function useProfilePage(service: ProfilesService | undefined, id: string) {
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
    readSummary(service, id)
      .then((load) => alive.current && setSummary(load))
      .catch(() => alive.current && setSummary({ kind: "error" }));
    void readPage();
  }, [service, id, readPage]);

  useEffect(readAll, [readAll]);

  const retry = () => {
    setPage({ kind: "loading" });
    void readPage();
  };
  // A saved note is kept in the page, so the notes tab opens on it again without another read.
  const saveNotes = useCallback(
    async (notes: string) => {
      if (!service) return;
      await service.saveNotes(id, notes);
      if (!alive.current) return;
      setPage((load) =>
        load.kind === "ready" ? { kind: "ready", page: { ...load.page, notes } } : load,
      );
    },
    [service, id],
  );
  // After a change of P04 the summary and the tabs are read again; the old data stays on screen meanwhile.
  return { summary, page, retry, saveNotes, reload: readAll };
}
