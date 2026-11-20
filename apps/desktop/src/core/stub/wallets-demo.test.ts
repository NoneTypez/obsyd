import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { demoWallets } from "./wallets-demo";

interface PrototypeWallet {
  id: string;
  chain: string;
  label: string;
  addr: string;
  profile: string | null;
  usd: number;
  updated: string;
}

// The prototype builds its demo wallets itself (data.js); the stub must give the very same rows.
function prototypeData(): Record<string, PrototypeWallet[]> {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: Record<string, PrototypeWallet[]> } } } = {
    window: {},
  };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

const asRow = (w: PrototypeWallet) => ({
  id: w.id,
  chain: w.chain,
  address: w.addr,
  label: w.label,
  profile: w.profile,
  usd: { raw: String(w.usd), decimals: 2 },
  // The reference shows UTC times; zone-less local times show the same on any machine.
  updatedAt: w.updated.replace(/Z$/, ""),
});

describe("the demo wallets of the reference (W01)", () => {
  const data = prototypeData();

  it.each([
    ["normal", "wallets"],
    ["long", "walletsLong"],
    ["many", "walletsMany"],
  ] as const)("gives the %s list of the prototype", (kind, key) => {
    expect(demoWallets(kind)).toEqual((data[key] ?? []).map(asRow));
  });

  it("has 14, 3 and 1200 wallets", () => {
    expect(
      [demoWallets("normal"), demoWallets("long"), demoWallets("many")].map((l) => l.length),
    ).toEqual([14, 3, 1200]);
  });
});
