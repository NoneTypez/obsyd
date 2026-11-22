import type { AccountBalances, ExchangesService } from "../exchanges-service";
import type { ScreenSelection } from "./dev-params";
import { demoBalances } from "./exchange-balances-demo";
import { DEMO_UPDATED } from "./exchanges-demo";

/** The balances of the tab in the state the reference names: every account shows the reference assets (the
 * prototype draws the same table for each). Outside the balances tab they are those of the normal state. */
function balancesOf(state: string | undefined): AccountBalances {
  if (state === "empty") return { rows: [], updatedAt: DEMO_UPDATED };
  return { rows: demoBalances(state === "many" ? "many" : "normal"), updatedAt: DEMO_UPDATED };
}

/** The stand-in reads of the balances tab (E04): pending while loading, refused in the error state. */
export function stubBalances(dev: ScreenSelection): Pick<ExchangesService, "balances" | "refresh"> {
  const state = dev.extra.tab === "balances" ? dev.state : undefined;
  return {
    balances: () => {
      if (state === "loading") return new Promise(() => undefined);
      if (state === "error") return Promise.reject("Refused");
      return Promise.resolve(balancesOf(state));
    },
    refresh: () => Promise.resolve({ written: 0, failed: [] }),
  };
}
