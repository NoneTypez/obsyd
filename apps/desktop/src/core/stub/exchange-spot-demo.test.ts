import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { demoPreview, demoSaleItems, demoSpot } from "./exchange-spot-demo";

interface PrototypeSpot {
  sym: string;
  amount: number;
  accounts: number;
  cents: number;
  usd: number;
}
interface PrototypeSell {
  sym: string;
  accounts: number;
  qty: number;
  mode: "all" | "part";
  cents: number;
  gross: number;
  fee: number;
}
interface PrototypeData {
  exSpot: PrototypeSpot[];
  exSell: { rows: PrototypeSell[]; dust: { sym: string; reason: string }[]; orders: number };
}

// The prototype builds its spot rows and its sale itself (data.js); the stub must give the very same.
function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

const cents = (value: number) => ({ raw: String(value), decimals: 2 });

describe("the reference spot tab (E07)", () => {
  it("has the prototype's assets, amounts, accounts, prices and values", () => {
    const spot = prototypeData().exSpot;
    expect(demoSpot().map((r) => r.asset)).toEqual(spot.map((s) => s.sym));
    expect(demoSpot().map((r) => Number(r.amount.raw) / 10 ** r.amount.decimals)).toEqual(
      spot.map((s) => s.amount),
    );
    expect(demoSpot().map((r) => r.accounts)).toEqual(spot.map((s) => s.accounts));
    expect(demoSpot().map((r) => r.price)).toEqual(spot.map((s) => cents(s.cents)));
    expect(demoSpot().map((r) => r.usd)).toEqual(spot.map((s) => cents(s.usd)));
  });

  it("sells what the prototype sells, skips its dust and counts its orders", () => {
    const sell = prototypeData().exSell;
    const items = demoSaleItems();
    expect(
      items.map(({ asset, accounts, quantity, mode, cents, gross, fee }) => ({
        sym: asset,
        accounts,
        qty: quantity,
        mode,
        cents,
        gross,
        fee,
      })),
    ).toEqual(
      sell.rows.map(({ sym, accounts, qty, mode, cents, gross, fee }) => ({
        sym,
        accounts,
        qty,
        mode,
        cents,
        gross,
        fee,
      })),
    );
    const preview = demoPreview();
    expect(preview.orders).toBe(sell.orders);
    expect(preview.skipped.map((s) => s.asset)).toEqual(sell.dust.map((d) => d.sym));
  });
});
