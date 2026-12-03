// N09 criterion 2 (ADR 0098): a token discovery round of 1000 wallets on each network — the heaviest refresh: every
// wallet's Token-2022 accounts too, 50 found tokens kept by every EVM wallet, 800 found tokens priced — runs through
// the real handlers and the real gate of the process on a fake clock, against stand-in services that refuse past
// their published limits (`budget.testing.ts`). Nothing is refused, no host goes past its budget in any minute.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { chunks, coinBatches, contracts, type Seen, standIn, wallets } from "./budget.testing.ts";

const START = Date.parse("2026-12-03T12:00:00Z");
const WALLETS = 1000;
const MINUTE = 60_000;
const SOLANA = "https://api.mainnet-beta.solana.com";
const TON = "https://toncenter.com/api/v3";
const SUI = "https://graphql.mainnet.sui.io/graphql";
const ETHEREUM = "https://ethereum-rpc.publicnode.com";
const PRICES = "https://coins.llama.fi";

type Handlers = Record<string, ((raw: unknown) => Promise<unknown>) | undefined>;
let services: ReturnType<typeof standIn>;
let handlers: Handlers;
let gate: typeof import("./gate.ts");

beforeAll(async () => {
  // The gate of the process reads the clock it finds when its module loads: fake it first.
  vi.useFakeTimers({ now: START });
  gate = await import("./gate.ts");
  services = standIn(
    () => Date.now(),
    (host) => gate.budgetOf(host).perMinute,
  );
  vi.stubGlobal("fetch", services.fetch);
  const { solFoundHandlers } = await import("../sol-found.ts");
  const { tonDataHandlers } = await import("../ton-data.ts");
  const { suiFoundHandlers } = await import("../sui-found.ts");
  const { evmDataHandlers } = await import("../evm-data.ts");
  const { evmFoundHandlers } = await import("../evm-found.ts");
  const { pricesHandlers } = await import("../prices.ts");
  handlers = {
    ...solFoundHandlers(),
    ...tonDataHandlers(),
    ...suiFoundHandlers(),
    ...evmDataHandlers(),
    ...evmFoundHandlers(),
    ...pricesHandlers(),
  } as Handlers;
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no ${method}`);
  return handler(params);
};

/** Each network's part of the round, in the chunks the core asks them; networks go at the same time. */
function round() {
  const made = wallets(WALLETS);
  const pool = contracts(200);
  const solana = async () => {
    for (const addresses of chunks(made.solana, 25))
      await call("sol.balances", { rpcUrl: SOLANA, addresses, mints: [], token2022: addresses });
  };
  const ton = async () => {
    for (const addresses of chunks(made.ton, 50))
      await call("ton.balances", { apiUrl: TON, addresses, masters: [] });
  };
  const sui = async () => {
    for (const addresses of chunks(made.sui, 50))
      await call("sui.balances", { apiUrl: SUI, addresses, coins: [] });
  };
  const evm = async () => {
    for (const addresses of chunks(made.evm, 200))
      await call("evm.balances", { rpcUrl: ETHEREUM, addresses, tokens: [] });
    const pairs = made.evm.flatMap((owner, w) =>
      Array.from({ length: 50 }, (_, t) => ({ owner, token: pool[(w + t) % pool.length] })),
    );
    for (const asked of chunks(pairs, 500))
      await call("evm.tokenBalances", { rpcUrl: ETHEREUM, pairs: asked });
  };
  const prices = async () => {
    const coins = [
      ...pool.map((token) => `ethereum:${token}`),
      ...made.solana.slice(0, 200).map((mint) => `solana:${mint}`),
      ...made.sui.slice(0, 200).map((type) => `sui:${type}::fict::FICT`),
      ...made.ton.slice(0, 200).map((raw) => `ton:EQ${raw.slice(2, 48)}`),
    ];
    for (const list of coinBatches(coins))
      await call("prices.current", { apiUrl: PRICES, coins: list });
  };
  return Promise.all([solana(), ton(), sui(), evm(), prices()]);
}

/** The most requests a host got in any minute. */
function busiestMinute(seen: Seen[], host: string): number {
  const times = seen.filter((s) => s.host === host).map((s) => s.at);
  return Math.max(0, ...times.map((t) => times.filter((u) => u >= t && u < t + MINUTE).length));
}

describe("a discovery round of 1000 wallets a network (N09 criterion 2)", () => {
  it("stays within every host's budget and is never refused", async () => {
    let done = false;
    let failure: unknown = null;
    const running = round().then(
      () => {
        done = true;
      },
      (error: unknown) => {
        failure = error;
        done = true;
      },
    );
    let overBudget = 0;
    while (!done) {
      await vi.advanceTimersByTimeAsync(500);
      for (const row of gate.GATE.usage())
        if (row.limit !== null && row.used > row.limit) overBudget += 1;
    }
    await running;
    expect(failure).toBeNull();
    expect(services.refused).toEqual([]);
    expect(overBudget).toBe(0);
    const hosts = [...new Set(services.seen.map((s) => s.host))].sort();
    const report = hosts.map((host) => ({
      host,
      requests: services.seen.filter((s) => s.host === host).length,
      busiestMinute: busiestMinute(services.seen, host),
      budget: gate.budgetOf(host).perMinute,
    }));
    for (const row of report) expect(row.busiestMinute).toBeLessThanOrEqual(row.budget);
    expect(report).toMatchSnapshot();
    const minutes = Math.ceil((Date.now() - START) / MINUTE);
    expect(minutes).toMatchSnapshot();
  }, 120_000);
});
