import { useMemo, useState } from "react";
import type { ProjectsService } from "../../../core/projects-service";
import type { ProgressFilter } from "./progress/progress-view";
import type { ProjectTab } from "./project-route";
import { useTabRead } from "./use-tab-read";

/**
 * The reads of the progress and volume tabs (J03), each made when its tab is shown, and the progress filter (a
 * reference state may open on «Not finished», `owner=incomplete`). The checklist and the notes read the page.
 */
export function useCardTabs(
  service: ProjectsService | undefined,
  id: string,
  tab: ProjectTab,
  startFilter: ProgressFilter,
) {
  const reads = useMemo(
    () =>
      service
        ? { progress: () => service.progress(id), volume: () => service.volume(id) }
        : undefined,
    [service, id],
  );
  const progress = useTabRead(reads?.progress, tab === "progress");
  const volume = useTabRead(reads?.volume, tab === "volume");
  const [filter, setFilter] = useState<ProgressFilter>(startFilter);
  const reload = () => {
    progress.reload();
    volume.reload();
  };
  const loading =
    (tab === "progress" && progress.load.kind === "loading") ||
    (tab === "volume" && volume.load.kind === "loading");
  return { progress, volume, filter, setFilter, reload, loading };
}
