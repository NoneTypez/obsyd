// `sui.network`, `sui.balances` and `sui.history` of the sidecar (N07, ADR 0058) against a local Sui GraphQL service
// that answers with `test/fixtures/sui-data/answers.json`.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { failureCode, serve } from "./evm-data.testing.ts";
import { ErrorCode } from "./rpc.ts";
import { MAX_PAYLOAD, PAGE, pauseFor, SUI_PAUSE_MS, suiDataHandlers } from "./sui-data.ts";

const ANSWERS = JSON.parse(
  readFileSync(new URL("../test/fixtures/sui-data/answers.json", import.meta.url), "utf8"),
) as {
  wallet: string;
  other: string;
  empty: string;
  usdc: string;
  chainIdentifier: string;
  balances: Record<string, string>;
  pages: Record<string, unknown>;
};
const { wallet: WALLET, other: OTHER, empty: EMPTY, usdc: USDC } = ANSWERS;

interface Asked {
  query: string;
  variables: Record<string, unknown>;
  bytes: number;
}

/** The long form of a coin type as the service writes it: the package address in 64 hex digits. */
const long = (type: string) =>
  type.replace(/^0x([0-9a-f]+)::/, (_, hex: string) => `0x${hex.padStart(64, "0")}::`);

function balancesOf(keys: Array<{ address: string; coinType: string }>) {
  const multiGetBalances = keys.map((key) => ({
    coinType: { repr: long(key.coinType) },
    totalBalance: ANSWERS.balances[`${key.address}|${long(key.coinType)}`] ?? "0",
  }));
  return { data: { multiGetBalances } };
}

/** The recorded service by the field asked; every request it got is kept. */
async function graphql(seen: Asked[], status = () => 200) {
  return serve((_request, body) => {
    const asked = JSON.parse(body) as Asked;
    seen.push({ ...asked, bytes: Buffer.byteLength(body) });
    const reply = (value: unknown): [number, string] =>
      value === undefined ? [404, "not found"] : [status(), JSON.stringify(value)];
    const v = asked.variables ?? {};
    if (asked.query.includes("chainIdentifier"))
      return reply({ data: { chainIdentifier: ANSWERS.chainIdentifier } });
    if (asked.query.includes("multiGetBalances"))
      return reply(balancesOf(v.keys as Array<{ address: string; coinType: string }>));
    if (asked.query.includes("transactions"))
      return reply(ANSWERS.pages[`${String(v.address)}|${String(v.cursor ?? "")}`]);
    return [404, "not found"];
  });
}

const handlers = suiDataHandlers();
const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};

describe("sui.network", () => {
  it("gives the chain identifier of the service", async () => {
    const server = await graphql([]);
    await expect(call("sui.network", { apiUrl: server })).resolves.toEqual({
      chain: "4btiuiMPvEENsttpZC7CZ53DruC3MAgfznDbASZ7DR6S",
    });
  });

  it("is a network failure when the service fails or answers with errors", async () => {
    const failing = await graphql([], () => 500);
    expect(await failureCode(() => call("sui.network", { apiUrl: failing }))).toBe(
      ErrorCode.NetworkUnavailable,
    );
    const refusing = await serve(() => [200, JSON.stringify({ data: null, errors: [{}] })]);
    expect(await failureCode(() => call("sui.network", { apiUrl: refusing }))).toBe(
      ErrorCode.NetworkUnavailable,
    );
  });
});

describe("sui.balances", () => {
  it("gives SUI and each listed coin of each wallet in the order asked", async () => {
    const seen: Asked[] = [];
    const server = await graphql(seen);
    const answer = await call("sui.balances", {
      apiUrl: server,
      addresses: [WALLET, OTHER, EMPTY],
      coins: [USDC],
    });
    expect(answer).toEqual({
      sui: ["4250000000", "1000000000", "0"],
      coins: [["18500000"], ["0"], ["0"]],
    });
    expect(seen).toHaveLength(1);
  });

  it("splits a batch so that no request passes the service's payload limit", async () => {
    const seen: Asked[] = [];
    const server = await graphql(seen);
    const wallets = Array.from({ length: 50 }, (_, i) => `0x${i.toString(16).padStart(64, "0")}`);
    const answer = (await call("sui.balances", {
      apiUrl: server,
      addresses: wallets,
      coins: [USDC],
    })) as { sui: string[]; coins: string[][] };
    expect(answer.sui).toHaveLength(50);
    expect(answer.coins.every((c) => c.length === 1)).toBe(true);
    expect(seen.length).toBeGreaterThan(1);
    expect(Math.max(...seen.map((a) => a.bytes))).toBeLessThanOrEqual(MAX_PAYLOAD);
    const keys = seen.flatMap((a) => a.variables.keys as Array<{ address: string }>);
    expect(keys).toHaveLength(100);
  });

  it("refuses a malformed request before asking", async () => {
    for (const addresses of [[], ["0x2"], [WALLET.toUpperCase()]]) {
      expect(
        await failureCode(() => call("sui.balances", { apiUrl: "http://x", addresses, coins: [] })),
      ).toBe(ErrorCode.InvalidParams);
    }
    expect(
      await failureCode(() =>
        call("sui.balances", { apiUrl: "http://x", addresses: [WALLET], coins: ["usdc"] }),
      ),
    ).toBe(ErrorCode.InvalidParams);
  });
});

describe("sui.history", () => {
  it("sums each transaction for the wallet, newest first, with the gas it paid", async () => {
    const seen: Asked[] = [];
    const server = await graphql(seen);
    const page = (await call("sui.history", {
      apiUrl: server,
      address: WALLET,
      coins: [USDC],
      cursor: null,
    })) as { items: Array<Record<string, unknown>>; next: string | null };
    expect(seen[0]?.variables).toMatchObject({ address: WALLET, last: PAGE });
    expect(page.next).toBe("AAABFCgBOgYQfictionalPage2AAAAAA");
    expect(page.items.map((i) => [i.time, i.failed, i.gas, i.sui, i.coins])).toEqual([
      [Date.parse("2026-11-22T07:20:00Z") / 1000, true, "1009880", "-1009880", []],
      [Date.parse("2026-11-21T12:45:00Z") / 1000, false, null, "0", []],
      [
        Date.parse("2026-11-21T08:00:00Z") / 1000,
        false,
        null,
        "0",
        [{ coin: USDC, change: "15500000" }],
      ],
      [Date.parse("2026-11-20T10:30:00Z") / 1000, false, "1747880", "-1001747880", []],
      [Date.parse("2026-11-20T09:15:00Z") / 1000, false, null, "2500000000", []],
    ]);
    expect(page.items[3]?.digest).toBe("3JF3sEqM796hk5WFqA6EtmEwJQ9quALszsfJyvXNQKy3");
  });

  it("reads the next page by its cursor and a negative gas (a storage rebate) as it is", async () => {
    const server = await graphql([]);
    const page = (await call("sui.history", {
      apiUrl: server,
      address: WALLET,
      coins: [USDC],
      cursor: "AAABFCgBOgYQfictionalPage2AAAAAA",
    })) as { items: Array<Record<string, unknown>>; next: string | null };
    expect(page.next).toBeNull();
    expect(page.items.map((i) => [i.gas, i.sui, i.coins])).toEqual([
      ["-1500000", "1500000", []],
      [null, "-2000000000", [{ coin: USDC, change: "3000000" }]],
    ]);
  });

  it("gives an empty last page for a wallet without transactions", async () => {
    const server = await graphql([]);
    await expect(
      call("sui.history", { apiUrl: server, address: EMPTY, coins: [], cursor: null }),
    ).resolves.toEqual({ items: [], next: null });
  });
});

describe("pace", () => {
  it("waits between requests to a remote service only", () => {
    expect(pauseFor("http://127.0.0.1:9000/graphql")).toBe(0);
    expect(pauseFor("https://graphql.mainnet.sui.io/graphql")).toBe(SUI_PAUSE_MS);
  });
});
