import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useService } from "../../core/services";
import { useProjectDialogs } from "./dialogs/project-dialogs";
import { projectPath } from "./page/project-route";
import type { ProjectActions } from "./project-menu";
import { filterProjects, type StatusFilter } from "./projects-view";
import { useProjects } from "./use-projects";

/**
 * The state of the projects screen: the core's list, the status filter, the search, the open dialog. After a
 * change the list is read again. A reference state may open the deletion of its project once the list is read.
 */
export function useProjectsScreen() {
  const service = useService("projects");
  const dev = useService("dev");
  const preset = dev?.projects;
  const { load, retry, reload } = useProjects(service);
  const [status, setStatus] = useState<StatusFilter>(preset?.status ?? "all");
  const [query, setQuery] = useState("");
  const dialogs = useProjectDialogs(preset);
  const rows = useMemo(
    () => (load.kind === "ready" ? filterProjects(load.rows, { status, query }) : []),
    [load, status, query],
  );
  const deleting = preset?.overlay === "project-delete" ? preset.target : undefined;
  const { show } = dialogs;
  useEffect(() => {
    const row = load.kind === "ready" ? load.rows.find((r) => r.id === deleting) : undefined;
    if (row) show({ kind: "delete", row }, true);
  }, [load, deleting, show]);
  const navigate = useNavigate();
  const onOpen = useCallback((row: { id: string }) => navigate(projectPath(row.id)), [navigate]);
  const actions: ProjectActions = {
    onOpen,
    onEdit: (row) => show({ kind: "edit", row }),
    onDelete: (row) => show({ kind: "delete", row }),
  };
  const menuOpen = preset?.overlay === "project-menu" ? preset.target : undefined;
  return {
    service,
    dev,
    preset,
    load,
    retry,
    reload,
    status,
    setStatus,
    query,
    setQuery,
    rows,
    dialogs,
    actions,
    menuOpen,
    newProject: () => show({ kind: "new" }),
  };
}
