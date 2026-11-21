// `btc.*` of the sidecar (N03, ADR 0054) against the public Esplora of mempool.space, the default Bitcoin source of
// the core. It asks the public network, so it runs only by hand:
// `OBSYD_LIVE=1 pnpm vitest run packages/sidecar/src/btc-data.live.test.ts`. The address is the BIP-173 example
// (the key 1 test vector), nobody's wallet.
import { describe, expect, it } from "vitest";
import { btcDataHandlers } from "./btc-data.ts";

const API = "https://mempool.space/api";
const WALLET = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
const handlers = btcDataHandlers();
const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};

describe.skipIf(!process.env.OBSYD_LIVE)("mempool.space", () => {
  it("answers the tip, the balance and two pages of history", async () => {
    const tip = (await call("btc.tip", { apiUrl: API })) as { height: number };
    expect(tip.height).toBeGreaterThan(900_000);
    const balances = (await call("btc.balances", { apiUrl: API, addresses: [WALLET] })) as {
      balances: Array<Record<string, string>>;
    };
    expect(Object.keys(balances.balances[0] ?? {})).toEqual([
      "funded",
      "spent",
      "mempoolFunded",
      "mempoolSpent",
    ]);
    const first = (await call("btc.history", { apiUrl: API, address: WALLET, after: null })) as {
      items: unknown[];
      next: string | null;
    };
    expect(first.items.length).toBeGreaterThan(25);
    expect(first.next).toMatch(/^[0-9a-f]{64}$/);
    const second = (await call("btc.history", {
      apiUrl: API,
      address: WALLET,
      after: first.next,
    })) as {
      items: unknown[];
    };
    expect(second.items.length).toBeGreaterThan(0);
  }, 60_000);
});
