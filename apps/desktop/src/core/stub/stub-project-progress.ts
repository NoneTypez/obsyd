import type { MarkDone, ProgressMatrix, ProjectVolume, TaskRow } from "../projects-service";
import type { ScreenSelection } from "./dev-params";
import { DEMO_PROJECT_ID } from "./project-page-demo";
import {
  DEMO_NOTES,
  DEMO_NOTES_LONG,
  type DemoSize,
  demoMatrix,
  demoVolume,
} from "./project-progress-demo";

/** The tab of the card a reference state is about (the checklist has no `tab=`). */
export function cardTab(dev: ScreenSelection): string | undefined {
  if (dev.screen !== "project") return undefined;
  return dev.extra.tab ?? "checklist";
}

function sizeOf(dev: ScreenSelection): DemoSize {
  if (dev.state === "many" || dev.state === "long") return dev.state;
  return "normal";
}

/**
 * The progress, volume and notes of the stand-in projects (J03): the reference project starts with the matrix,
 * volume and notes of the prototype; marks and notes live in memory. Every other project has no marks, no
 * transactions and no notes. The profiles are the reference ones, each with one EVM wallet `w-<profile>`.
 */
export class StubProgress {
  private readonly base: ProgressMatrix;
  private readonly marks = new Map<string, Set<string>>();
  private readonly notes = new Map<string, string>();
  private readonly volumes: ProjectVolume;

  constructor(dev: ScreenSelection) {
    const size = sizeOf(dev);
    this.base = demoMatrix(size);
    // The prototype's order of profiles, before the unfinished ones are put first.
    this.base.rows.sort((a, b) => a.name.localeCompare(b.name));
    for (const row of this.base.rows)
      this.marks.set(`${DEMO_PROJECT_ID}/${row.profileId}`, new Set(row.done));
    this.volumes = demoVolume(size);
    const empty = cardTab(dev) === "notes" && dev.state === "empty";
    const long = cardTab(dev) === "notes" && dev.state === "long";
    this.notes.set(DEMO_PROJECT_ID, empty ? "" : long ? DEMO_NOTES_LONG : DEMO_NOTES);
  }

  /** Every profile against the tasks of the checklist, unfinished first. */
  matrix(project: string, tasks: TaskRow[]): ProgressMatrix {
    const ids = tasks.map((task) => task.id);
    const rows = this.base.rows.map((row) => {
      const done = this.marks.get(`${project}/${row.profileId}`) ?? new Set<string>();
      return { ...row, done: ids.filter((id) => done.has(id)) };
    });
    const open = rows.filter((row) => row.done.length < ids.length);
    const finished = rows.filter((row) => row.done.length === ids.length);
    return {
      tasks: tasks.map(({ id, label }) => ({ id, label })),
      rows: [...open, ...finished],
      wallets: this.base.wallets,
    };
  }

  /** Records a mark; `false` when the profile had done the task already. */
  mark(project: string, request: MarkDone): boolean {
    const target = request.target;
    const id = "profile" in target ? target.profile.id : target.wallet.id;
    const profile =
      "profile" in target ? id : this.base.wallets.find((wallet) => wallet.id === id)?.profileId;
    if (!profile || !this.base.rows.some((row) => row.profileId === profile)) throw "NotFound";
    const key = `${project}/${profile}`;
    const done = this.marks.get(key) ?? new Set<string>();
    const added = !done.has(request.taskId);
    done.add(request.taskId);
    this.marks.set(key, done);
    return added;
  }

  volume(project: string): ProjectVolume {
    if (project === DEMO_PROJECT_ID) return this.volumes;
    return { rows: [], transactions: 0, volume: null, fees: null };
  }

  notesOf(project: string): string {
    return this.notes.get(project) ?? "";
  }

  saveNotes(project: string, notes: string): void {
    this.notes.set(project, notes);
  }
}
