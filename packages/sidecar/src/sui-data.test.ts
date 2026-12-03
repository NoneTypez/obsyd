// `sui.network` and `sui.history` of the sidecar (N07, ADR 0058) against a local Sui GraphQL service that answers
// with `test/fixtures/sui-data/answers.json`; `sui.balances` is in `sui-found.test.ts` (N09).
import { describe, expect, it } from "vitest";
import { failureCode, serve } from "./evm-data.testing.ts";
import { ErrorCode } from "./rpc.ts";
import { type Asked, call, EMPTY, graphql, USDC, WALLET } from "./sui-data.testing.ts";
import { PAGE, pauseFor, SUI_PAUSE_MS } from "./sui-data.ts";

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
