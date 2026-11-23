import type { OrderQuote, OrderRequest, SaleStatus } from "../spot-service";
import { DEMO_RUN } from "./exchange-spot-demo";

/** The overlays of the reference spot tab (E07). */
export const SPOT_OVERLAYS = [
  ...["order", "order-limit", "order-error", "order-done", "spot-menu"],
  ...["sell-config", "sell-preview", "sell-confirm", "sell-progress", "sell-partial", "sell-done"],
] as const;
export type SpotOverlay = (typeof SPOT_OVERLAYS)[number];

/** A reference order dialog: its fields and figures (the prototype's fixed ones), the result after «Place order». */
export interface OrderPreset {
  fields: OrderRequest;
  quote: OrderQuote;
  /** `order-done`: the dialog shows the filled order. */
  done?: boolean;
}

/** A reference step of the sale, the statuses of the run steps. */
export interface SalePreset {
  step: "config" | "preview" | "confirm" | "run";
  statuses?: SaleStatus[];
  /** The assets sold in part and their quantity (the reference sells half of JUP). */
  parts: Record<string, string>;
}

const PARTS = { JUP: "2500" };

const cents = (value: number) => ({ raw: String(value), decimals: 2 });
// «Farm 014 deposit», the second account of the reference (prototype `D.exAccounts.normal[1]`).
const ACCOUNT = "a1";
const AVAILABLE = { raw: "41202", decimals: 1 };

function quote(total: number, enough = true): OrderQuote {
  const available = AVAILABLE;
  return {
    total: cents(total),
    fee: cents(82),
    available,
    availableAsset: "ARB",
    enough,
    belowMin: false,
  };
}

export function orderPreset(overlay: string | undefined): OrderPreset | undefined {
  const fields: OrderRequest = {
    accountId: ACCOUNT,
    base: "ARB",
    side: "sell",
    kind: "market",
    amount: "1000",
    price: "0.83",
  };
  if (overlay === "order") return { fields, quote: quote(82000) };
  if (overlay === "order-limit")
    return { fields: { ...fields, kind: "limit" }, quote: quote(83000) };
  if (overlay === "order-error")
    return { fields: { ...fields, amount: "5000" }, quote: quote(410000, false) };
  if (overlay === "order-done") return { fields, quote: quote(82000), done: true };
  return undefined;
}

export function salePreset(overlay: string | undefined): SalePreset | undefined {
  const parts = PARTS;
  if (overlay === "sell-config") return { step: "config", parts };
  if (overlay === "sell-preview") return { step: "preview", parts };
  if (overlay === "sell-confirm") return { step: "confirm", parts };
  if (overlay === "sell-progress") return { step: "run", statuses: DEMO_RUN.progress, parts };
  if (overlay === "sell-partial") return { step: "run", statuses: DEMO_RUN.partial, parts };
  if (overlay === "sell-done") return { step: "run", statuses: DEMO_RUN.done, parts };
  return undefined;
}
