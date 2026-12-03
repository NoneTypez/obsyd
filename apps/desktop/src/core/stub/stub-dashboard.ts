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

/**
 * The layout in memory for this run: nothing kept at first, so the screen starts on its default (B02). The overview
 * is the reference's (B03); it never answers while the dashboard loads.
 */
export function createStubDashboard(selection: ScreenSelection): DashboardService {
  let kept: LayoutItem[] | null = null;
  const loading = selection.screen === "dashboard" && selection.state === "loading";
  return {
    layout: async () => (kept ? kept.map((i) => ({ ...i })) : null),
    saveLayout: async (items) => {
      kept = items.map((i) => ({ ...i }));
      return null;
    },
    resetLayout: async () => {
      kept = null;
      return null;
    },
    overview: () =>
      loading ? new Promise(() => undefined) : Promise.resolve(demoOverview(stateOf(selection))),
  };
}
