// `ton.network`, `ton.balances` and `ton.history` of the sidecar (N05, ADR 0056) against a local toncenter API v3
// that answers with `test/fixtures/ton-data/answers.json`.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { failureCode, serve } from "./evm-data.testing.ts";
import { ErrorCode } from "./rpc.ts";
import { PAGE, pauseFor, TON_PAUSE_MS, tonDataHandlers } from "./ton-data.ts";

const ANSWERS = JSON.parse(
  readFileSync(new URL("../test/fixtures/ton-data/answers.json", import.meta.url), "utf8"),
) as Record<string, unknown> & {
  wallet: string;
  other: string;
  empty: string;
  usdt: string;
  jetton: string;
  cursor: string;
  actions: Record<string, unknown>;
};
const lower = (address: string) => address.toLowerCase();
const WALLET = lower(ANSWERS.wallet);
const OTHER = lower(ANSWERS.other);
const EMPTY = lower(ANSWERS.empty);
const USDT = lower(ANSWERS.usdt);

/** The recorded API by path; every request it got is kept. */
export async function toncenter(seen: URL[], status = () => 200) {
  return serve((request) => {
    const asked = new URL(request.url ?? "", "http://local");
    seen.push(asked);
    const reply = (value: unknown): [number, string] => [status(), JSON.stringify(value)];
    switch (asked.pathname) {
      case "/api/v3/masterchainInfo":
        return reply(ANSWERS.masterchainInfo);
      case "/api/v3/accountStates":
        return reply(ANSWERS.accountStates);
      case "/api/v3/jetton/wallets":
        return reply(ANSWERS.jettonWallets);
      case "/api/v3/jetton/masters":
        return reply(ANSWERS.jettonMasters);
      case "/api/v3/actions":
        return reply(ANSWERS.actions[asked.searchParams.get("cursor") ?? "first"]);
      default:
        return [404, "not found"];
    }
  });
}

const handlers = tonDataHandlers();
const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};
const hex = (byte: number) => byte.toString(16).padStart(2, "0").repeat(32);

describe("ton.network", () => {
  it("gives the global id of the API's network", async () => {
    const server = await toncenter([]);
    await expect(call("ton.network", { apiUrl: `${server}/api/v3` })).resolves.toEqual({
      globalId: -239,
    });
  });

  it("is a network failure when the API fails", async () => {
    const server = await toncenter([], () => 500);
    expect(await failureCode(() => call("ton.network", { apiUrl: `${server}/api/v3` }))).toBe(
      ErrorCode.NetworkUnavailable,
    );
  });
});

describe("ton.balances", () => {
  it("gives nanotons and every jetton of the wallets in one request, a missing account as zero", async () => {
    const seen: URL[] = [];
    const server = await toncenter(seen);
    const answer = await call("ton.balances", {
      apiUrl: `${server}/api/v3`,
      addresses: [WALLET, OTHER, EMPTY],
      masters: [USDT],
    });
    expect(answer).toEqual({
      native: ["3500000000", "120000000", "0"],
      tokens: [["25000000"], ["0"], ["0"]],
      others: [[{ master: lower(ANSWERS.jetton), amount: "7000000000" }], [], []],
    });
    expect(seen.map((u) => u.pathname)).toEqual([
      "/api/v3/accountStates",
      "/api/v3/jetton/wallets",
    ]);
    expect(seen[0]?.searchParams.getAll("address")).toEqual([WALLET, OTHER, EMPTY]);
    expect(seen[1]?.searchParams.getAll("owner_address")).toEqual([WALLET, OTHER, EMPTY]);
    expect(seen[1]?.searchParams.get("jetton_address")).toBeNull();
  });

  it("takes only raw addresses, at most 50 wallets and 10 jettons", async () => {
    const apiUrl = "http://127.0.0.1:9/api/v3";
    const many = Array.from({ length: 51 }, () => WALLET);
    for (const addresses of [[], ["UQ-not-raw"], [`2:${WALLET.slice(2)}`], many]) {
      expect(
        await failureCode(() => call("ton.balances", { apiUrl, addresses, masters: [] })),
      ).toBe(ErrorCode.InvalidParams);
    }
    const masters = Array.from({ length: 11 }, () => USDT);
    expect(
      await failureCode(() => call("ton.balances", { apiUrl, addresses: [WALLET], masters })),
    ).toBe(ErrorCode.InvalidParams);
  });
});

describe("the pace of a public API", () => {
  it("asks a public API at most once in 1.1 seconds, one on this machine without a pause", () => {
    expect(TON_PAUSE_MS).toBe(1100);
    expect(pauseFor("https://toncenter.com/api/v3")).toBe(TON_PAUSE_MS);
    expect(pauseFor("http://127.0.0.1:8081/api/v3")).toBe(0);
  });
});

describe("ton.history", () => {
  it("sums the actions of each trace for the wallet and gives the cursor of the next page", async () => {
    const seen: URL[] = [];
    const server = await toncenter(seen);
    const page = await call("ton.history", {
      apiUrl: `${server}/api/v3`,
      address: WALLET,
      cursor: null,
    });
    expect(page).toEqual({
      items: [
        {
          hash: hex(51),
          time: 1795300900,
          failed: false,
          fee: "2500000",
          ton: "-1500000000",
          tokens: [],
        },
        {
          hash: hex(52),
          time: 1795300800,
          failed: false,
          fee: null,
          ton: "0",
          tokens: [{ master: USDT, decimals: null, change: "10000000" }],
        },
        {
          hash: hex(53),
          time: 1795300700,
          failed: false,
          fee: "100000",
          ton: "2000000000",
          tokens: [{ master: lower(ANSWERS.jetton), decimals: 6, change: "5000" }],
        },
        { hash: hex(54), time: 1795300600, failed: true, fee: "1200000", ton: "0", tokens: [] },
      ],
      next: ANSWERS.cursor,
    });
    const asked = seen[0]?.searchParams;
    expect(asked?.get("account")).toBe(WALLET);
    expect(asked?.get("limit")).toBe(String(PAGE));
    expect(asked?.get("sort")).toBe("desc");
    expect(asked?.get("include_transactions")).toBe("true");
    expect(asked?.has("cursor")).toBe(false);
  });

  it("asks the next page by its cursor and ends where the API gives none", async () => {
    const seen: URL[] = [];
    const server = await toncenter(seen);
    const page = await call("ton.history", {
      apiUrl: `${server}/api/v3`,
      address: WALLET,
      cursor: ANSWERS.cursor,
    });
    expect(page).toEqual({
      items: [
        {
          hash: hex(55),
          time: 1795300500,
          failed: false,
          fee: "100000",
          ton: "40000000000",
          tokens: [],
        },
      ],
      next: null,
    });
    expect(seen[0]?.searchParams.get("cursor")).toBe(ANSWERS.cursor);
  });

  it("never hands a transfer comment to the core", async () => {
    const server = await toncenter([]);
    const page = await call("ton.history", {
      apiUrl: `${server}/api/v3`,
      address: WALLET,
      cursor: null,
    });
    expect(JSON.stringify(page)).not.toContain("fictional memo");
  });

  it("refuses an address or a cursor of another shape", async () => {
    const apiUrl = "http://127.0.0.1:9/api/v3";
    for (const [address, cursor] of [
      ["UQ-not-raw", null],
      [WALLET, "has space"],
      [WALLET, "x".repeat(513)],
    ]) {
      expect(await failureCode(() => call("ton.history", { apiUrl, address, cursor }))).toBe(
        ErrorCode.InvalidParams,
      );
    }
  });
});
