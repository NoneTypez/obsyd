import { useCallback, useEffect, useState } from "react";
import type { ProfileGroups, ProfileRow, ProfilesService } from "../../core/profiles-service";
import { useAlive } from "../../ui/useAlive";

export type ProfilesLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; rows: ProfileRow[] };

/**
 * The profile list and the group panel of the core, read apart: the panel stands while the list loads or fails.
 * The first read and «Retry» show the loading state of the list; a panel that cannot be read stays empty.
 */
export function useProfiles(service: ProfilesService | undefined) {
  const [load, setLoad] = useState<ProfilesLoad>({ kind: "loading" });
  const [groups, setGroups] = useState<ProfileGroups | undefined>(undefined);
  const alive = useAlive();

  const read = useCallback(async () => {
    if (!service) return;
    void service.groups().then(
      (counts) => alive.current && setGroups(counts),
      () => undefined,
    );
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

  /** After a change (P02): the list and the panel are read again; the shown list stays until the new one comes. */
  const reload = () => void read();

  return { load, groups, retry, reload };
}
