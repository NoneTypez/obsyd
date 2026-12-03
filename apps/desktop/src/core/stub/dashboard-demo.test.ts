import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { demoOverview } from "./dashboard-demo";

interface PrototypeWallet {
  name: string;
  chain: string;
  usd: number;
  addr: string;
}
interface PrototypeData {
  portfolio: { walletCount: number; missingPrices: number };
  topWallets: { normal: PrototypeWallet[]; long: PrototypeWallet[]; many: PrototypeWallet[] };
}

// The prototype builds the dashboard's wallets itself (data.js); the stub must list the very same ones.
function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

const shown = (w: PrototypeWallet) => ({ label: w.name, chain: w.chain, cents: String(w.usd) });

describe("the dashboard overview of the reference (B03)", () => {
  const data = prototypeData();

  it("lists the reference's top wallets with exact cents, largest first", () => {
    for (const state of ["normal", "long", "many"] as const) {
      const top = demoOverview(state).top;
      const want = data.topWallets[state].slice(0, 50).map(shown);
      expect(top.map((w) => ({ label: w.label, chain: w.chain, cents: w.usd?.raw }))).toEqual(want);
      expect(top.every((w) => w.usd?.decimals === 2)).toBe(true);
    }
  });

  it("keeps each shortened address of the reference as the ends of a whole one", () => {
    const top = demoOverview("normal").top;
    data.topWallets.normal.forEach((w, i) => {
      const [head, tail] = w.addr.split("…");
      expect(top[i]?.address.startsWith(head ?? "")).toBe(true);
      expect(top[i]?.address.endsWith(tail ?? "")).toBe(true);
      expect(top[i]?.address.length).toBeGreaterThan(w.addr.length);
    });
  });

  it("counts the reference's wallets and unpriced ones; the empty state has none and no step done", () => {
    const normal = demoOverview("normal");
    expect(normal.wallets).toBe(data.portfolio.walletCount);
    expect(normal.unpriced).toBe(data.portfolio.missingPrices);
    expect(demoOverview("empty")).toEqual({
      wallets: 0,
      unpriced: 0,
      top: [],
      setup: { profile: false, keys: false, sources: false, backup: false },
      stats: { profiles: 0, networks: 0, exchangeAccounts: 0, runsDone: 0, runsWithErrors: 0 },
      todo: [],
    });
  });
});
