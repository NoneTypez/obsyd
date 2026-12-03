import type { LogLine } from "../log-service";
import type { PositionsService } from "../positions-service";
import type { ProjectRow } from "../projects-service";
import { demoDashLog, demoDashProjects, demoPositions } from "./dashboard-tiles-demo";
import type { ScreenSelection } from "./dev-params";

// How the tiles of the reference dashboard read (B04): every read waits forever in the loading state; in the
// error state only the balance and the quotes are refused (prototype `errorBox`), the other tiles answer. The
// `todo` and `long` states have no run that goes on, so the current work is the To Do list.

/** The reference state when the dashboard is on the screen. */
export function dashboardState(dev: ScreenSelection): string | undefined {
  return dev.screen === "dashboard" ? (dev.state ?? "normal") : undefined;
}

/** A read of a tile: never while the dashboard loads, else the answer (the error state included). */
export function tileRead<T>(state: string, answer: () => T): Promise<T> {
  if (state === "loading") return new Promise<T>(() => undefined);
  return Promise.resolve().then(answer);
}

/** Whether runs go on in a reference state of the dashboard. */
export function runsGoOn(state: string): boolean {
  return !["todo", "long", "empty"].includes(state);
}

export function dashboardProjects(state: string): ProjectRow[] {
  if (state === "empty") return [];
  return demoDashProjects(state === "long" || state === "many" ? state : "normal");
}

export function dashboardLog(state: string): LogLine[] {
  if (state === "empty") return [];
  return demoDashLog(state === "many" ? "many" : "normal");
}

/** The futures positions: only the reference's `futures` state has any. */
export function createStubPositions(dev: ScreenSelection): PositionsService {
  const state = dashboardState(dev) ?? "normal";
  return { list: () => tileRead(state, () => (state === "futures" ? demoPositions() : [])) };
}
