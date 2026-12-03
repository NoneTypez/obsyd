import type { DashboardService, LayoutItem } from "../dashboard-service";

/** The layout in memory for this run: nothing kept at first, so the screen starts on its default (B02). */
export function createStubDashboard(): DashboardService {
  let kept: LayoutItem[] | null = null;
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
  };
}
