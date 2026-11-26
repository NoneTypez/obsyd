import type {
  ChainKey,
  MarkDone,
  MarkResult,
  MarkTarget,
  MarkWallet,
  NewTask_Deserialize,
  PluginChoice,
  ProgressMatrix,
  ProgressRow,
  ProgressTask,
  ProjectInput,
  ProjectPage_Serialize,
  ProjectRow,
  ProjectStatus,
  ProjectVolume_Serialize,
  TaskDirection,
  TaskEdit_Deserialize,
  TaskRow_Serialize,
  VolumeRow_Serialize,
} from "./bindings";

export type {
  ChainKey,
  MarkDone,
  MarkResult,
  MarkTarget,
  MarkWallet,
  PluginChoice,
  ProgressMatrix,
  ProgressRow,
  ProgressTask,
  ProjectInput,
  ProjectRow,
  ProjectStatus,
  TaskDirection,
};
/** Volume and fees of every profile of a project (J03): exact dollars, the screen rounds them. */
export type ProjectVolume = ProjectVolume_Serialize;
export type VolumeRow = VolumeRow_Serialize;
/** The checklist of a project page and the plugins a task can be attached to (J02). */
export type ProjectPage = ProjectPage_Serialize;
export type TaskRow = TaskRow_Serialize;
/** «New task»: the label (trimmed by the core) and the plugin, `null` for a task marked by hand. */
export type NewTask = NewTask_Deserialize;
/** «Edit task»: the label and the plugin at once. */
export type TaskEdit = TaskEdit_Deserialize;

/** The statuses of a project in the order of the reference (the status filter and the form list them so). */
export const PROJECT_STATUSES: readonly ProjectStatus[] = ["active", "claim", "new", "ended"];

/**
 * The projects of the vault (PJ-01, PJ-03, J01, ADR 0074). The list comes whole; the window filters by status,
 * searches the names and sorts. «Profiles finished» counts every profile (no participation table yet). A refused
 * call rejects with a `ProjectError` (`NameEmpty`, `NotFound`, `HasRuns`…). The card's tabs: J02, J03.
 */
export interface ProjectsService {
  list: () => Promise<ProjectRow[]>;
  /** Returns the id of the new project; the name is trimmed by the core. */
  create: (project: ProjectInput) => Promise<string>;
  /** Every field and the networks at once. */
  update: (id: string, project: ProjectInput) => Promise<null>;
  /** Its tasks, networks and marks go with it; a project with runs is refused (`HasRuns`). */
  remove: (id: string) => Promise<null>;
  /** The checklist of the project page (J02); the summary is the project's row of `list`. */
  page: (id: string) => Promise<ProjectPage>;
  /** A task at the end of the checklist; an empty label is `LabelEmpty`. Returns its id. */
  addTask: (task: NewTask) => Promise<string>;
  updateTask: (task: TaskEdit) => Promise<null>;
  /** Its marks go with it; the tasks after it move up one place. */
  removeTask: (taskId: string) => Promise<null>;
  /** Swaps the task with its neighbour; at the edge `Edge`. */
  moveTask: (taskId: string, direction: TaskDirection) => Promise<null>;
  /** Every profile against every task, unfinished first, and the wallets a mark can name (J03). */
  progress: (id: string) => Promise<ProgressMatrix>;
  /** A task done by hand for a profile or one of its wallets; a pool wallet is `WalletWithoutProfile`. */
  markDone: (request: MarkDone) => Promise<MarkResult>;
  /** Transactions, volume and fees of every profile from its wallets in the project's networks (J03). */
  volume: (id: string) => Promise<ProjectVolume>;
  /** Replaces the notes; they are read with `page`. */
  saveNotes: (id: string, notes: string) => Promise<null>;
}
