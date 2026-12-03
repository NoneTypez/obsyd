import type { PortfolioService } from "../portfolio-service";
import type { ScreenSelection } from "./dev-params";
import { demoChart, demoQuotes, type PortfolioState } from "./portfolio-demo";

const STATES = new Set<string>(["nohistory", "offline", "many"]);

/** The reference state of the dashboard that changes its data; anything else is the normal demo. */
function stateOf(selection: ScreenSelection): PortfolioState {
  const state = selection.state ?? "";
  return selection.screen === "dashboard" && STATES.has(state)
    ? (state as PortfolioState)
    : "normal";
}

/**
 * The dashboard reads over the reference demo (D03): series and quotes of `prototype/data.js`. On the dashboard the
 * series never answers while it loads and is refused in its error state (B03).
 */
export function createStubPortfolio(selection: ScreenSelection): PortfolioService {
  const state = stateOf(selection);
  const on = selection.screen === "dashboard" ? selection.state : undefined;
  return {
    chart: async (network, period) => {
      if (on === "loading") return new Promise(() => undefined);
      if (on === "error") return Promise.reject("Storage");
      return demoChart(network, period, state);
    },
    quotes: async () => {
      if (on === "loading") return new Promise(() => undefined);
      if (on === "error") return Promise.reject("Storage");
      return demoQuotes(state);
    },
  };
}
