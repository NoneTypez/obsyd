import type { ProjectInput, ProjectRow, ProjectStatus, ProjectsService } from "../projects-service";
import { PROJECT_STATUSES } from "../projects-service";
import type { ScreenSelection } from "./dev-params";
import { demoProjects } from "./projects-demo";
import { dashboardProjects, dashboardState, tileRead } from "./stub-dashboard-tiles";
import { createStubProjectPage, StubChecklists } from "./stub-project-page";

/** The dialogs and the menu of J01 the reference opens over the projects screen from `overlay=`. */
export const PROJECT_OVERLAYS = [
  "project-new",
  "project-new-error",
  "project-menu",
  "project-delete",
] as const;
export type ProjectsOverlay = (typeof PROJECT_OVERLAYS)[number];

export type StatusFilter = "all" | ProjectStatus;

/** How the projects screen opens in a reference state: the status filter, the sort and a dialog or menu. */
export interface ProjectsPreset {
  status: StatusFilter;
  /** A column the reference sorts by, instead of the default (updated, descending). */
  sort?: { id: string; desc: boolean };
  overlay?: ProjectsOverlay;
  /** The project of the menu or of the deletion. */
  target?: string;
}

// The reference names its sort columns `name`, `progress`, `tasks` and `upd`; the table calls them so.
const COLUMN: Record<string, string> = {
  name: "name",
  progress: "progress",
  tasks: "tasks",
  upd: "updated",
};

// The prototype deletes its reference project whatever row was asked (`D.pjDetail`).
const DELETE_TARGET = "nebula";

export function projectsPreset(dev: ScreenSelection): ProjectsPreset | undefined {
  if (dev.screen !== "projects") return undefined;
  const group = dev.extra.group;
  const status = PROJECT_STATUSES.find((known) => known === group) ?? "all";
  const preset: ProjectsPreset = { status };
  const column = COLUMN[dev.extra.by ?? ""];
  if (column && (dev.extra.sort === "asc" || dev.extra.sort === "desc")) {
    preset.sort = { id: column, desc: dev.extra.sort === "desc" };
  }
  const overlay = PROJECT_OVERLAYS.find((known) => known === dev.overlay);
  if (overlay) preset.overlay = overlay;
  if (overlay === "project-menu") preset.target = dev.extra.target ?? DELETE_TARGET;
  if (overlay === "project-delete") preset.target = DELETE_TARGET;
  return preset;
}

function listOf(dev: ScreenSelection): ProjectRow[] {
  const { state } = dev;
  // The card's summary stands in every state of its tab: the list of the long state names the long project.
  if (dev.screen === "project") return demoProjects(state === "long" ? "long" : "normal");
  if (state === "empty") return [];
  if (state === "long" || state === "many") return demoProjects(state);
  return demoProjects("normal");
}

// The demo vault has 52 profiles (prototype `stats.profiles`), every one counted by a project.
const PROFILES = 52;

function stored(input: ProjectInput): Omit<ProjectRow, "id" | "tasks" | "plugins" | "profiles"> {
  const name = input.name.trim();
  if (!name) throw "NameEmpty";
  const chains = [...new Set(input.chains)];
  return {
    name,
    description: input.description,
    chains,
    status: input.status,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * The stand-in projects: the demo list of the state; its read never answers in the loading state and is refused in
 * the error state (on the project card the state is the checklist's, J02). Changes live in memory; a known
 * checklist gives its project's tasks and plugins.
 */
export function createStubProjects(dev: ScreenSelection): ProjectsService {
  let rows = listOf(dev);
  let next = 1;
  const checklists = new StubChecklists(dev);
  const exists = (id: string) => rows.some((row) => row.id === id);
  const find = (id: string) => {
    if (!exists(id)) throw "NotFound";
  };
  const counted = (row: ProjectRow) => ({ ...row, ...checklists.counts(row.id) });
  const listed = dev.screen === "project" ? undefined : dev.state;
  const dash = dashboardState(dev);
  return {
    list: () => {
      if (dash !== undefined) return tileRead(dash, () => dashboardProjects(dash));
      if (listed === "loading") return new Promise<ProjectRow[]>(() => undefined);
      if (listed === "error") return Promise.reject("Storage");
      return Promise.resolve(rows.map(counted));
    },
    create: async (input) => {
      const id = `new${next++}`;
      rows = [
        ...rows,
        { id, tasks: 0, plugins: 0, profiles: { done: 0, total: PROFILES }, ...stored(input) },
      ];
      return id;
    },
    update: async (id, input) => {
      find(id);
      const change = stored(input);
      rows = rows.map((row) => (row.id === id ? { ...row, ...change } : row));
      return null;
    },
    remove: async (id) => {
      find(id);
      rows = rows.filter((row) => row.id !== id);
      return null;
    },
    ...createStubProjectPage(dev, checklists, exists),
  };
}
