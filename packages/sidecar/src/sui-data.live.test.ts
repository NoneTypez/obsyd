// `sui.*` of the sidecar (N07, ADR 0058) against the public GraphQL service the core reads Sui from by default
// (graphql.mainnet.sui.io without a key). It asks the public network, so it runs only by hand:
// `OBSYD_LIVE=1 pnpm vitest run packages/sidecar/src/sui-data.live.test.ts`.
// The wallet is the address of the first RFC 8032 test key of `signer/sui/vectors.json`, nobody's (its feed is empty).
// A real page of transactions passes through the parser from the sender of one of the latest programmable
// transactions who paid its own gas: the address is read at run time and never written down.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { suiDataHandlers } from "./sui-data.ts";
import { suiFoundHandlers } from "./sui-found.ts";

const API = "https://graphql.mainnet.sui.io/graphql";
const MAINNET = "4btiuiMPvEENsttpZC7CZ53DruC3MAgfznDbASZ7DR6S";
// check:secrets-allow: the public package address of native USDC on Sui, not a key.
const USDC = "0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC";
const VECTORS = JSON.parse(
  readFileSync(
    new URL("../../../apps/desktop/src-tauri/src/signer/sui/vectors.json", import.meta.url),
    "utf8",
  ),
) as { rfc8032: Array<{ address: string }> };
const WALLET = VECTORS.rfc8032[0]?.address ?? "";
const handlers = { ...suiDataHandlers(), ...suiFoundHandlers() };

const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};

/** The sender of one of the latest programmable transactions who paid its own gas (not a sponsored one). */
async function recentSender(): Promise<string> {
  const query =
    "{ transactions(last: 10, filter: { kind: PROGRAMMABLE_TX }) { nodes { sender { address } gasInput { gasSponsor { address } } } } }";
  const response = await fetch(API, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query }),
  });
  type Node = {
    sender: { address: string } | null;
    gasInput: { gasSponsor: { address: string } | null };
  };
  const answer = (await response.json()) as { data: { transactions: { nodes: Node[] } } };
  const payer = answer.data.transactions.nodes.find(
    (n) => n.sender !== null && n.sender.address === n.gasInput.gasSponsor?.address,
  );
  if (!payer?.sender) throw new Error("no recent sender who paid gas");
  return payer.sender.address;
}

describe.runIf(process.env.OBSYD_LIVE === "1")("sui.* on the public GraphQL service", () => {
  it("is the Sui mainnet", async () => {
    await expect(call("sui.network", { apiUrl: API })).resolves.toEqual({ chain: MAINNET });
  });

  it("gives SUI and USDC of the test wallet as digits", async () => {
    const answer = (await call("sui.balances", {
      apiUrl: API,
      addresses: [WALLET],
      coins: [USDC],
    })) as { sui: string[]; coins: string[][] };
    expect(answer.sui[0]).toMatch(/^\d+$/);
    expect(answer.coins[0]?.[0]).toMatch(/^\d+$/);
  });

  it("sums a real page of a recent sender, gas included", async () => {
    const sender = await recentSender();
    const answer = (await call("sui.history", {
      apiUrl: API,
      address: sender,
      coins: [USDC],
      cursor: null,
    })) as { items: Array<{ gas: string | null; sui: string }>; next: string | null };
    expect(answer.items.length).toBeGreaterThan(0);
    expect(answer.items.some((item) => item.gas !== null)).toBe(true);
    for (const item of answer.items) expect(item.sui).toMatch(/^-?\d+$/);
    console.error(`${answer.items.length} transactions, next ${answer.next !== null}`);
  }, 60_000);

  it("reads the empty feed of the test wallet", async () => {
    await expect(
      call("sui.history", { apiUrl: API, address: WALLET, coins: [], cursor: null }),
    ).resolves.toEqual({ items: [], next: null });
  });
});
