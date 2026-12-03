import type { TodoRow } from "../../../core/dashboard-service";
import { GOING, type RunRow } from "../../../core/runs-service";

export type CurrentWork = { kind: "runs"; runs: RunRow[] } | { kind: "todo"; todo: TodoRow[] };

/** The runs that go on (running or paused); when none does, the unfinished tasks of the projects (DB-06). */
export function currentWork(runs: RunRow[], todo: TodoRow[]): CurrentWork {
  const going = runs.filter((run) => GOING.includes(run.status));
  return going.length > 0 ? { kind: "runs", runs: going } : { kind: "todo", todo };
}
