import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { demoBalances } from "./exchange-balances-demo";

interface PrototypeBalance {
  sym: string;
  free: number;
  locked: number;
  cents: number;
  usd: number;
}
interface PrototypeData {
  exBalances: { normal: PrototypeBalance[]; many: PrototypeBalance[] };
}

// The prototype builds its demo balances itself (data.js); the stub must give the very same rows.
function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

/** A float of the prototype as exact digits and a scale, the way the core sends amounts. */
function exact(value: number) {
  const [whole, fraction = ""] = String(value).split(".");
  return { raw: BigInt(`${whole}${fraction}`).toString(), decimals: fraction.length };
}

const asRow = (b: PrototypeBalance) => ({
  asset: b.sym,
  free: exact(b.free),
  locked: exact(b.locked),
  price: { raw: String(b.cents), decimals: 2 },
  usd: { raw: String(b.usd), decimals: 2 },
});

describe("the reference balances of an exchange account (E04)", () => {
  it("are the prototype's own, in both states", () => {
    const data = prototypeData();
    expect(demoBalances("normal")).toEqual(data.exBalances.normal.map(asRow));
    expect(demoBalances("many")).toEqual(data.exBalances.many.map(asRow));
  });
});
