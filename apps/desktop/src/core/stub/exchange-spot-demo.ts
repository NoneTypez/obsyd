import type { SalePreview, SaleStatus, SpotRow } from "../spot-service";
import { demoBalances } from "./exchange-balances-demo";

// The spot tab of the reference (prototype data.js `exSpot`, `exSell`): eight assets of the Binance balances with
// the accounts that hold them, and a sale of the first five (JUP half, «Part»), WLD and BLUR under the minimum.
// Values in cents, as the prototype counts them.
const SPOT_ACCOUNTS: Record<string, number> = {
  ARB: 5,
  OP: 4,
  TIA: 3,
  JUP: 6,
  PYTH: 4,
  ETH: 5,
  SOL: 4,
  SUI: 3,
};
const SPOT = Object.keys(SPOT_ACCOUNTS);

/** A float of the prototype as exact digits and a scale, the way the core sends amounts. */
function exact(value: number) {
  const [whole, fraction = ""] = String(value).split(".");
  return { raw: BigInt(`${whole}${fraction}`).toString(), decimals: fraction.length };
}

const floatOf = (amount: { raw: string; decimals: number }) =>
  Number(amount.raw) / 10 ** amount.decimals;
const cents = (value: number) => ({ raw: String(value), decimals: 2 });

/** The reference spot rows, in the prototype's order. */
export function demoSpot(): SpotRow[] {
  const balances = demoBalances("normal");
  return SPOT.map((asset) => {
    const b = balances.find((row) => row.asset === asset);
    if (!b?.price || !b.usd) throw new Error(`no reference balance of ${asset}`);
    return {
      asset,
      amount: exact(floatOf(b.free) + floatOf(b.locked)),
      accounts: SPOT_ACCOUNTS[asset] ?? 0,
      price: b.price,
      usd: b.usd,
    };
  });
}

/** One asset of the reference sale: the mode of its row and its quantity as the prototype draws them. */
export interface DemoSaleItem {
  asset: string;
  mode: "all" | "part";
  quantity: number;
  accounts: number;
  cents: number;
  gross: number;
  fee: number;
}

/** The reference sale (prototype `exSell.rows`): the first five spot assets, the fourth (JUP) half. */
export function demoSaleItems(): DemoSaleItem[] {
  return demoSpot()
    .slice(0, 5)
    .map((row, i) => {
      const part = i === 3;
      const amount = floatOf(row.amount);
      const quantity = part ? Math.round(amount * 0.5 * 100) / 100 : amount;
      const price = Number(row.price?.raw ?? 0);
      return {
        asset: row.asset,
        mode: part ? ("part" as const) : ("all" as const),
        quantity,
        accounts: row.accounts,
        cents: price,
        gross: Math.round(quantity * price),
        fee: Math.round(quantity * price * 0.001),
      };
    });
}

/** The reference preview: the five orders, WLD and BLUR skipped, about the proceeds after fees. */
export function demoPreview(items = demoSaleItems()): SalePreview {
  const net = items.reduce((sum, item) => sum + item.gross - item.fee, 0);
  return {
    rows: items.map((item) => ({
      asset: item.asset,
      accounts: item.accounts,
      quantity: exact(item.quantity),
      price: cents(item.cents),
      proceeds: cents(item.gross),
      fee: cents(item.fee),
    })),
    skipped: ["WLD", "BLUR"].map((asset) => ({ asset, reason: "min" as const })),
    orders: items.length,
    net: cents(net),
  };
}

/** The statuses of the reference run (prototype `sellRun`): two sold, one selling, two queued; partial: the
 * fourth failed; done: all sold. */
export const DEMO_RUN: Record<"progress" | "partial" | "done", SaleStatus[]> = {
  progress: ["sold", "sold", "selling", "queued", "queued"],
  partial: ["sold", "sold", "sold", "failed", "sold"],
  done: ["sold", "sold", "sold", "sold", "sold"],
};
