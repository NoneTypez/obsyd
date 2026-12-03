import { commands } from "../bindings";
import type { DashboardService } from "../dashboard-service";

/** The dashboard layout kept by the Rust core (B02). */
export function dashboardCore(): DashboardService {
  return {
    layout: () => commands.dashboardLayout(),
    saveLayout: (items) => commands.saveDashboardLayout(items),
    resetLayout: () => commands.resetDashboardLayout(),
  };
}
