// `cosmos.network`, `cosmos.balances` and `cosmos.history` of the sidecar (N06, ADR 0057) against a local Cosmos SDK
// REST node that answers with `test/fixtures/cosmos-data/answers.json`.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COSMOS_PAUSE_MS, cosmosDataHandlers, PAGE, pauseFor } from "./cosmos-data.ts";
import { failureCode, serve } from "./evm-data.testing.ts";
import { ErrorCode } from "./rpc.ts";

const ANSWERS = JSON.parse(
  readFileSync(new URL("../test/fixtures/cosmos-data/answers.json", import.meta.url), "utf8"),
) as Record<string, unknown> & {
  wallet: string;
  other: string;
  empty: string;
  balances: Record<string, unknown>;
  txs: Record<string, unknown>;
};
const { wallet: WALLET, other: OTHER, empty: EMPTY } = ANSWERS;
const BALANCE = "/cosmos/bank/v1beta1/balances/";
const FEEDS: Record<string, string> = {
  [`coin_spent.spender='${WALLET}'`]: "spent",
  [`coin_received.receiver='${WALLET}'`]: "received",
};

/** The recorded node by path; every request it got is kept. */
async function lcd(seen: URL[], status = () => 200) {
  return serve((request) => {
    const asked = new URL(request.url ?? "", "http://local");
    seen.push(asked);
    const reply = (value: unknown): [number, string] =>
      value === undefined ? [404, "not found"] : [status(), JSON.stringify(value)];
    if (asked.pathname === "/cosmos/base/tendermint/v1beta1/node_info")
      return reply(ANSWERS.nodeInfo);
    if (asked.pathname.startsWith(BALANCE)) {
      const address = asked.pathname.slice(BALANCE.length).replace(/\/by_denom$/, "");
      return reply(ANSWERS.balances[address]);
    }
    if (asked.pathname === "/cosmos/tx/v1beta1/txs") {
      const feed = FEEDS[asked.searchParams.get("query") ?? ""];
      return reply(ANSWERS.txs[`${feed}:${asked.searchParams.get("page")}`]);
    }
    return [404, "not found"];
  });
}

const handlers = cosmosDataHandlers();
const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};

describe("cosmos.network", () => {
  it("gives the chain id of the node's network", async () => {
    const server = await lcd([]);
    await expect(call("cosmos.network", { apiUrl: server })).resolves.toEqual({
      network: "cosmoshub-4",
    });
  });

  it("is a network failure when the node fails", async () => {
    const server = await lcd([], () => 500);
    expect(await failureCode(() => call("cosmos.network", { apiUrl: server }))).toBe(
      ErrorCode.NetworkUnavailable,
    );
  });
});

describe("cosmos.balances", () => {
  it("gives the uatom of each wallet in the order asked, one request a wallet", async () => {
    const seen: URL[] = [];
    const server = await lcd(seen);
    const answer = await call("cosmos.balances", {
      apiUrl: server,
      addresses: [WALLET, OTHER, EMPTY],
    });
    expect(answer).toEqual({ uatom: ["12500000", "300000", "0"] });
    expect(seen.map((u) => u.searchParams.get("denom"))).toEqual(["uatom", "uatom", "uatom"]);
  });

  it("refuses addresses that are not cosmos accounts and more than 50 wallets", async () => {
    for (const addresses of [[], ["osmo1abc"], [WALLET.toUpperCase()], Array(51).fill(WALLET)]) {
      expect(
        await failureCode(() => call("cosmos.balances", { apiUrl: "http://x", addresses })),
      ).toBe(ErrorCode.InvalidParams);
    }
  });

  it("is a network failure when one wallet's answer fails", async () => {
    const server = await lcd([]);
    const unknown = "cosmos1zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3pahzj0";
    expect(
      await failureCode(() =>
        call("cosmos.balances", { apiUrl: server, addresses: [WALLET, unknown] }),
      ),
    ).toBe(ErrorCode.NetworkUnavailable);
  });
});

describe("cosmos.history", () => {
  const page = (server: string, feed: string, at: number) =>
    call("cosmos.history", { apiUrl: server, address: WALLET, feed, page: at });

  it("sums each transaction of the spent feed for the wallet, fees apart, newest first", async () => {
    const seen: URL[] = [];
    const server = await lcd(seen);
    await expect(page(server, "spent", 1)).resolves.toEqual({
      items: [
        { hash: "a1".repeat(32), time: 1_795_168_800, failed: false, fee: "5000", atom: "-500000" },
        { hash: "b2".repeat(32), time: 1_795_078_800, failed: false, fee: "4464", atom: "4513770" },
        { hash: "c3".repeat(32), time: 1_794_988_800, failed: true, fee: "3000", atom: "0" },
      ],
      next: 2,
    });
    const asked = seen[0];
    expect(asked?.searchParams.get("query")).toBe(`coin_spent.spender='${WALLET}'`);
    expect(asked?.searchParams.get("order_by")).toBe("ORDER_BY_DESC");
    expect(asked?.searchParams.get("limit")).toBe(String(PAGE));
  });

  it("counts only uatom of a transfer of several coins and ends at the last page", async () => {
    const server = await lcd([]);
    await expect(page(server, "spent", 2)).resolves.toEqual({
      items: [
        { hash: "d4".repeat(32), time: 1_794_898_800, failed: false, fee: "6000", atom: "0" },
      ],
      next: null,
    });
  });

  it("reads the received feed: what others paid in, no fee of the wallet", async () => {
    const server = await lcd([]);
    const answer = (await page(server, "received", 1)) as { items: unknown[]; next: unknown };
    expect(answer.items[0]).toEqual({
      hash: "e5".repeat(32),
      time: 1_795_258_800,
      failed: false,
      fee: null,
      atom: "2000000",
    });
    expect(answer.items[2]).toEqual({
      hash: "f6".repeat(32),
      time: 1_794_808_800,
      failed: false,
      fee: null,
      atom: "0",
    });
    expect(answer.next).toBeNull();
  });

  it("never passes a memo on", async () => {
    const server = await lcd([]);
    const text = JSON.stringify(await page(server, "spent", 1));
    expect(text).not.toContain("memo");
    expect(text).not.toContain("fictional");
  });

  it("refuses another feed, a page out of 1 to 20 and an address of another form", async () => {
    for (const params of [
      { feed: "sent", page: 1, address: WALLET },
      { feed: "spent", page: 0, address: WALLET },
      { feed: "spent", page: 21, address: WALLET },
      { feed: "spent", page: 1, address: `${WALLET}' OR '1` },
    ]) {
      expect(
        await failureCode(() => call("cosmos.history", { apiUrl: "http://x", ...params })),
      ).toBe(ErrorCode.InvalidParams);
    }
  });

  it("is a network failure on a page the node does not give", async () => {
    const server = await lcd([]);
    expect(await failureCode(() => page(server, "spent", 3))).toBe(ErrorCode.NetworkUnavailable);
  });
});

describe("pace", () => {
  it("waits between requests to a remote node and not to this machine", () => {
    expect(COSMOS_PAUSE_MS).toBe(350);
    expect(pauseFor("https://cosmos-rest.publicnode.com")).toBe(COSMOS_PAUSE_MS);
    expect(pauseFor("http://127.0.0.1:9000")).toBe(0);
  });
});
