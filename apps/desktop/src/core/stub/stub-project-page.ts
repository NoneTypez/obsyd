import type { NewTask, ProjectsService, TaskEdit, TaskRow } from "../projects-service";
import type { ScreenSelection } from "./dev-params";
import { DEMO_PROJECT_ID, DEMO_TASK_ID, demoPlugins, demoTasks } from "./project-page-demo";
import { MARK_DEFAULTS } from "./project-progress-demo";
import { cardTab, StubProgress } from "./stub-project-progress";

/** The dialogs and the menu of J02 and J03 the reference opens over a project card from `overlay=`. */
export const PROJECT_PAGE_OVERLAYS = [
  "project-edit",
  "project-delete",
  "task-add",
  "task-add-error",
  "task-edit",
  "task-delete",
  "task-menu",
  "mark-done",
  "mark-done-wallet",
] as const;
export type ProjectPageOverlay = (typeof PROJECT_PAGE_OVERLAYS)[number];

/** How the project card opens in a reference state: a dialog or the menu of a task (`target=`, else `t3`; «Mark
 * done» opens on `t4`, prototype `PJ.tasks[3]`). */
export interface ProjectPagePreset {
  overlay: ProjectPageOverlay;
  task: string;
}

export function projectPagePreset(dev: ScreenSelection): ProjectPagePreset | undefined {
  if (dev.screen !== "project") return undefined;
  const overlay = PROJECT_PAGE_OVERLAYS.find((known) => known === dev.overlay);
  if (!overlay) return undefined;
  const mark = overlay === "mark-done" || overlay === "mark-done-wallet";
  return { overlay, task: dev.extra.target ?? (mark ? MARK_DEFAULTS.task : DEMO_TASK_ID) };
}

type PageParts = Pick<
  ProjectsService,
  | "page"
  | "addTask"
  | "updateTask"
  | "removeTask"
  | "moveTask"
  | "progress"
  | "markDone"
  | "volume"
  | "saveNotes"
>;

/** The checklist the reference card starts with: none in the empty checklist, long labels in the long state. */
function startOf(dev: ScreenSelection): TaskRow[] {
  if (cardTab(dev) === "checklist" && dev.state === "empty") return [];
  return demoTasks(dev.screen === "project" && dev.state === "long" ? "long" : "normal");
}

function labelOf(text: string): string {
  const label = text.trim();
  if (!label) throw "LabelEmpty";
  return label;
}

function pluginOf(id: string | null | undefined) {
  if (id === null || id === undefined) return null;
  const plugin = demoPlugins().find((candidate) => candidate.id === id);
  if (!plugin) throw "NotFound";
  return plugin;
}

/**
 * The checklists of the stand-in, per project, in memory: the reference project starts with the demo tasks of the
 * state, any other with none. The list (`stub-projects.ts`) counts tasks and plugins from here once a checklist
 * is known, so the summary follows a change.
 */
export class StubChecklists {
  private readonly lists = new Map<string, TaskRow[]>();
  private next = 1;

  constructor(dev: ScreenSelection) {
    this.lists.set(DEMO_PROJECT_ID, startOf(dev));
  }

  /** The tasks of a project once known, for the counts of the list. */
  counts(project: string): { tasks: number; plugins: number } | undefined {
    const tasks = this.lists.get(project);
    if (!tasks) return undefined;
    const plugins = new Set(tasks.flatMap((task) => (task.plugin ? [task.plugin.id] : [])));
    return { tasks: tasks.length, plugins: plugins.size };
  }

  tasks(project: string): TaskRow[] {
    return [...(this.lists.get(project) ?? [])];
  }

  add(task: NewTask): string {
    const row = { id: `nt${this.next++}`, label: labelOf(task.label), done: 0 };
    const added = { ...row, plugin: pluginOf(task.pluginId) };
    this.lists.set(task.projectId, [...this.tasks(task.projectId), added]);
    return added.id;
  }

  /** The project holding a task, or `NotFound`. */
  owner(taskId: string): string {
    for (const [project, tasks] of this.lists) {
      if (tasks.some((task) => task.id === taskId)) return project;
    }
    throw "NotFound";
  }

  update(edit: TaskEdit): void {
    const project = this.owner(edit.taskId);
    const change = { label: labelOf(edit.label), plugin: pluginOf(edit.pluginId) };
    const tasks = this.tasks(project).map((t) => (t.id === edit.taskId ? { ...t, ...change } : t));
    this.lists.set(project, tasks);
  }

  remove(taskId: string): void {
    const project = this.owner(taskId);
    this.lists.set(
      project,
      this.tasks(project).filter((task) => task.id !== taskId),
    );
  }

  /** One more profile has done the task (J03). */
  count(taskId: string): void {
    const project = this.owner(taskId);
    const tasks = this.tasks(project).map((t) =>
      t.id === taskId ? { ...t, done: t.done + 1 } : t,
    );
    this.lists.set(project, tasks);
  }

  move(taskId: string, direction: "up" | "down"): void {
    const project = this.owner(taskId);
    const tasks = this.tasks(project);
    const at = tasks.findIndex((task) => task.id === taskId);
    const to = direction === "up" ? at - 1 : at + 1;
    const [moving, other] = [tasks[at], tasks[to]];
    if (!moving || !other) throw "Edge";
    tasks[at] = other;
    tasks[to] = moving;
    this.lists.set(project, tasks);
  }
}

/** The read of a reference state's tab: it never answers while loading and is refused in the error state. */
function gate<T>(dev: ScreenSelection, tab: string, read: () => T): Promise<T> {
  if (cardTab(dev) === tab && dev.state === "loading") return new Promise(() => undefined);
  if (cardTab(dev) === tab && dev.state === "error") return Promise.reject("Storage");
  try {
    return Promise.resolve(read());
  } catch (error) {
    return Promise.reject(error);
  }
}

/**
 * The card part of the stand-in projects: the read of the state's tab (the page for the checklist and the notes)
 * never answers in the loading state and is refused in the error state; changes live in `StubChecklists` and
 * `StubProgress`.
 */
export function createStubProjectPage(
  dev: ScreenSelection,
  checklists: StubChecklists,
  exists: (id: string) => boolean,
): PageParts {
  const progress = new StubProgress(dev);
  const known = (id: string) => {
    if (!exists(id)) throw "NotFound";
  };
  const pageTab = cardTab(dev) === "notes" ? "notes" : "checklist";
  const emptyOn = (tab: string) => cardTab(dev) === tab && dev.state === "empty";
  return {
    page: (id) =>
      gate(dev, pageTab, () => {
        known(id);
        return { tasks: checklists.tasks(id), plugins: demoPlugins(), notes: progress.notesOf(id) };
      }),
    addTask: async (task) => {
      known(task.projectId);
      return checklists.add(task);
    },
    updateTask: async (edit) => {
      checklists.update(edit);
      return null;
    },
    removeTask: async (taskId) => {
      checklists.remove(taskId);
      return null;
    },
    moveTask: async (taskId, direction) => {
      checklists.move(taskId, direction);
      return null;
    },
    progress: (id) =>
      gate(dev, "progress", () => {
        known(id);
        if (emptyOn("progress")) return { tasks: [], rows: [], wallets: [] };
        return progress.matrix(id, checklists.tasks(id));
      }),
    markDone: async (request) => {
      const project = checklists.owner(request.taskId);
      const added = progress.mark(project, request);
      if (added) checklists.count(request.taskId);
      return { added };
    },
    volume: (id) =>
      gate(dev, "volume", () => {
        known(id);
        if (emptyOn("volume")) return { rows: [], transactions: 0, volume: null, fees: null };
        return progress.volume(id);
      }),
    saveNotes: async (id, notes) => {
      known(id);
      progress.saveNotes(id, notes);
      return null;
    },
  };
}
