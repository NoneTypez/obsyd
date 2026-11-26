import { useCallback, useEffect, useState } from "react";
import type { ProjectRow, ProjectsService } from "../../core/projects-service";
import { useAlive } from "../../ui/useAlive";

export type ProjectsLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; rows: ProjectRow[] };

/** The project list of the core: the first read and «Retry» show the loading state, a change reads it quietly. */
export function useProjects(service: ProjectsService | undefined) {
  const [load, setLoad] = useState<ProjectsLoad>({ kind: "loading" });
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
