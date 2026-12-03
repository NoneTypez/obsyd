// `sol.*` of the sidecar (N04, ADR 0055) against the public node the core reads Solana from by default (the cluster's own), and the
// Solana token list of the core against the chain (every mint answers with the decimals the list says). It asks the
// public network, so it runs only by hand: `OBSYD_LIVE=1 pnpm vitest run packages/sidecar/src/sol-data.live.test.ts`.
// The address is that of the RFC 8032 test key 1, nobody's wallet.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { solDataHandlers } from "./sol-data.ts";
import { solFoundHandlers } from "./sol-found.ts";

const RPC = "https://api.mainnet-beta.solana.com";
const MAINNET = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const WALLET = "FVen3X669xLzsi6N2V91DoiyzHzg1uAgqiT8jZ9nS96Z";
const LISTS = JSON.parse(
  readFileSync(
    new URL("../../../apps/desktop/src-tauri/src/commands/evm_data/tokens.json", import.meta.url),
    "utf8",
  ),
) as Record<string, Array<{ symbol: string; address: string; decimals: number }>>;
const TOKENS = LISTS.solana ?? [];
const handlers = { ...solDataHandlers(), ...solFoundHandlers() };
const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};

describe.skipIf(!process.env.OBSYD_LIVE)("api.mainnet-beta.solana.com", () => {
  it("is mainnet and answers balances, token accounts and a page of history", async () => {
    expect(await call("sol.genesis", { rpcUrl: RPC })).toEqual({ hash: MAINNET });
    const mints = TOKENS.map((t) => t.address);
    const balances = (await call("sol.balances", { rpcUrl: RPC, addresses: [WALLET], mints })) as {
      native: string[];
      tokens: string[][];
    };
    expect(balances.native[0]).toMatch(/^\d+$/);
    expect(balances.tokens[0]).toHaveLength(mints.length);
    await call("sol.tokenAccounts", { rpcUrl: RPC, owner: WALLET, mints });
    const page = (await call("sol.history", {
      rpcUrl: RPC,
      address: WALLET,
      owner: WALLET,
      before: null,
    })) as { items: Array<{ signature: string; time: number }> };
    for (const item of page.items) expect(item.time).toBeGreaterThan(1_500_000_000);
  }, 120_000);

  it("names every listed mint with the decimals of the list", async () => {
    expect(TOKENS.map((t) => t.symbol)).toEqual(["USDC", "USDT"]);
    for (const token of TOKENS) {
      const response = await fetch(RPC, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getTokenSupply",
          params: [token.address],
        }),
      });
      const body = (await response.json()) as { result: { value: { decimals: number } } };
      expect(body.result.value.decimals, token.symbol).toBe(token.decimals);
    }
  }, 60_000);
});
