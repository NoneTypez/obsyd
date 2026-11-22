// `ton.*` of the sidecar (N05, ADR 0056) against the public API the core reads TON from by default (toncenter API v3
// without a key), and the TON jetton list of the core against the chain (every master answers with the decimals the
// list says). It asks the public network, so it runs only by hand:
// `OBSYD_LIVE=1 pnpm vitest run packages/sidecar/src/ton-data.live.test.ts`.
// The wallet is the W5R1 wallet of the RFC 8032 test key 1, nobody's; the history feed read is the USDT master's
// (a public contract already in the list), so a real page of actions passes through the parser.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TON_PAUSE_MS, tonDataHandlers } from "./ton-data.ts";

const API = "https://toncenter.com/api/v3";
const MAINNET = -239;
const VECTORS = JSON.parse(
  readFileSync(
    new URL("../../../apps/desktop/src-tauri/src/signer/ton/vectors.json", import.meta.url),
    "utf8",
  ),
) as { rfc8032: Array<{ account: string }> };
const WALLET = `0:${VECTORS.rfc8032[0]?.account}`;
const LISTS = JSON.parse(
  readFileSync(
    new URL("../../../apps/desktop/src-tauri/src/commands/evm_data/tokens.json", import.meta.url),
    "utf8",
  ),
) as Record<string, Array<{ symbol: string; address: string; decimals: number }>>;
const TOKENS = LISTS.ton ?? [];
/** The raw form of a user-friendly address: workchain 0 and the 32 bytes after the tag and the workchain byte. */
const rawOf = (friendly: string) =>
  `0:${Buffer.from(friendly, "base64url").subarray(2, 34).toString("hex")}`;
const RAW_USDT = rawOf(TOKENS[0]?.address ?? "");
const handlers = tonDataHandlers();
const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};

describe.skipIf(!process.env.OBSYD_LIVE)("toncenter.com API v3", () => {
  it("is mainnet and answers balances and a page of history", async () => {
    expect(await call("ton.network", { apiUrl: API })).toEqual({ globalId: MAINNET });
    const balances = (await call("ton.balances", {
      apiUrl: API,
      addresses: [WALLET],
      masters: [RAW_USDT],
    })) as { native: string[]; tokens: string[][] };
    expect(balances.native[0]).toMatch(/^\d+$/);
    expect(balances.tokens[0]).toHaveLength(1);
    const page = (await call("ton.history", { apiUrl: API, address: RAW_USDT, cursor: null })) as {
      items: Array<{ hash: string; time: number }>;
      next: string | null;
    };
    expect(page.items.length).toBeGreaterThan(0);
    for (const item of page.items) {
      expect(item.hash).toMatch(/^[0-9a-f]{64}$/);
      expect(item.time).toBeGreaterThan(1_500_000_000);
    }
    expect(page.next).toMatch(/^[A-Za-z0-9_\-+/=]+$/);
  }, 60_000);

  it("names every listed jetton with the decimals of the list", async () => {
    expect(TOKENS.map((t) => t.symbol)).toEqual(["USDT"]);
    for (const token of TOKENS) {
      // Outside the paced sidecar: wait the pause of a keyless API first.
      await new Promise((resolve) => setTimeout(resolve, TON_PAUSE_MS));
      const response = await fetch(`${API}/jetton/masters?address=${token.address}`);
      const body = (await response.json()) as {
        jetton_masters: Array<{ jetton_content: { decimals?: string } }>;
      };
      expect(body.jetton_masters[0]?.jetton_content.decimals, token.symbol).toBe(
        String(token.decimals),
      );
    }
  }, 60_000);
});
