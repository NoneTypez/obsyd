import { commands } from "../bindings";
import type { DashboardService } from "../dashboard-service";

/** The dashboard layout kept by the Rust core (B02) and its overview read (B03). */
export function dashboardCore(): DashboardService {
  return {
    layout: () => commands.dashboardLayout(),
    saveLayout: (items) => commands.saveDashboardLayout(items),
    resetLayout: () => commands.resetDashboardLayout(),
    overview: () => commands.dashboardOverview(),
  };
}
