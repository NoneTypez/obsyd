import { useCallback, useEffect, useRef, useState } from "react";
import type { ProfilesOverview, ProfilesService } from "../../core/profiles-service";

export type ProfilesLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; overview: ProfilesOverview };

/** The profile list of the core; the first read and «Retry» show the loading state. */
export function useProfiles(service: ProfilesService | undefined) {
  const [load, setLoad] = useState<ProfilesLoad>({ kind: "loading" });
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
      const overview = await service.list();
      if (alive.current) setLoad({ kind: "ready", overview });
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

  return { load, retry };
}
