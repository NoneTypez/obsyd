import type { DashboardOverview_Serialize, LayoutItem } from "./bindings";

export type {
  DashboardError,
  DashboardStats,
  LayoutItem,
  LayoutRefusal,
  SetupProgress,
  TodoRow,
} from "./bindings";

/**
 * What the dashboard reads besides the portfolio series (B03, ADR 0105): the number of wallets, how many hold a
 * shown balance without a price (not in the totals), up to 50 valued wallets by exact value and the steps of
 * «Get started» already done.
 */
export type DashboardOverview = DashboardOverview_Serialize;

/**
 * The layout of the dashboard, kept by the core in its settings (B02, Q10 A, ADR 0104). `null` means nothing is
 * kept: the screen draws its default layout. The core refuses a layout that breaks a rule (unknown widget, a
 * widget twice, a size outside its bounds, past the grid, two widgets on one cell) and keeps the one it had.
 */
export interface DashboardService {
  layout: () => Promise<LayoutItem[] | null>;
  saveLayout: (items: LayoutItem[]) => Promise<null>;
  /** «Reset»: the kept layout is forgotten. */
  resetLayout: () => Promise<null>;
  overview: () => Promise<DashboardOverview>;
}
