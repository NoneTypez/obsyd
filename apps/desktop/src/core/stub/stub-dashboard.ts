import type { DashboardService, LayoutItem } from "../dashboard-service";
import { demoOverview, type OverviewState } from "./dashboard-demo";
import type { ScreenSelection } from "./dev-params";

const STATES = new Set<string>(["long", "many", "empty"]);

function stateOf(selection: ScreenSelection): OverviewState {
  const state = selection.state ?? "";
  return selection.screen === "dashboard" && STATES.has(state)
    ? (state as OverviewState)
    : "normal";
}

/** Where the stub keeps the layout across a reload of the page (the browser's `sessionStorage`). */
export type LayoutStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const KEY = "obsyd.stub.dashboard.layout";

function read(storage: LayoutStorage | null): LayoutItem[] | null {
  const text = storage?.getItem(KEY);
  return text ? (JSON.parse(text) as LayoutItem[]) : null;
}

/**
 * The layout of this run: nothing kept at first, so the screen starts on its default (B02); with a storage (the
 * stub window passes `sessionStorage`) it outlives a reload, as the core's outlives a restart (B05). The reference
 * state `edit-empty` starts on an empty layout (prototype `layout.get`). The overview is the reference's (B03); it
 * never answers while the dashboard loads.
 */
export function createStubDashboard(
  selection: ScreenSelection,
  storage: LayoutStorage | null = null,
): DashboardService {
  const empty = selection.screen === "dashboard" && selection.state === "edit-empty";
  let kept: LayoutItem[] | null = empty ? [] : read(storage);
  const loading = selection.screen === "dashboard" && selection.state === "loading";
  return {
    layout: async () => (kept ? kept.map((i) => ({ ...i })) : null),
    saveLayout: async (items) => {
      kept = items.map((i) => ({ ...i }));
      storage?.setItem(KEY, JSON.stringify(kept));
      return null;
    },
    resetLayout: async () => {
      kept = null;
      storage?.removeItem(KEY);
      return null;
    },
    overview: () =>
      loading ? new Promise(() => undefined) : Promise.resolve(demoOverview(stateOf(selection))),
  };
}
