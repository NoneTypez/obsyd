// Every coin of a Sui wallet (N09, ADR 0098): `sui.balances` asks each wallet's balances under an alias, in
// batches under the service's payload limit, and hands back the coins outside the list too; `sui.coinMeta` says what
// a coin is.
import { describe, expect, it } from "vitest";
import { failureCode } from "./evm-data.testing.ts";
import { ErrorCode } from "./rpc.ts";
import {
  ANSWERS,
  type Asked,
  call,
  EMPTY,
  graphql,
  OTHER,
  USDC,
  WALLET,
} from "./sui-data.testing.ts";
import { MAX_PAYLOAD } from "./sui-data.ts";

describe("sui.balances", () => {
  it("gives SUI, each listed coin and every other coin of each wallet in one request", async () => {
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
      others: [[{ coinType: ANSWERS.found, amount: "777000000" }], [], []],
    });
    expect(seen).toHaveLength(1);
  });

  it("splits fifty wallets so that no request passes the service's payload limit", async () => {
    const seen: Asked[] = [];
    const server = await graphql(seen);
    const wallets = Array.from({ length: 50 }, (_, i) => `0x${i.toString(16).padStart(64, "0")}`);
    const answer = (await call("sui.balances", {
      apiUrl: server,
      addresses: wallets,
      coins: [USDC],
    })) as {
      sui: string[];
    };
    expect(answer.sui).toHaveLength(50);
    expect(seen.length).toBeGreaterThan(1);
    expect(Math.max(...seen.map((a) => a.bytes))).toBeLessThanOrEqual(MAX_PAYLOAD);
    expect(seen.flatMap((a) => Object.values(a.variables))).toEqual(wallets);
  });

  it("refuses a malformed request before asking", async () => {
    for (const addresses of [[], ["0x2"], [WALLET.toUpperCase()]]) {
      expect(
        await failureCode(() => call("sui.balances", { apiUrl: "http://x", addresses, coins: [] })),
      ).toBe(ErrorCode.InvalidParams);
    }
    const usdc = { apiUrl: "http://x", addresses: [WALLET], coins: ["usdc"] };
    expect(await failureCode(() => call("sui.balances", usdc))).toBe(ErrorCode.InvalidParams);
  });
});

describe("sui.coinMeta", () => {
  it("gives the symbol and decimals of each coin type, null for one the service does not know", async () => {
    const seen: Asked[] = [];
    const server = await graphql(seen);
    const unknown = `0x${"ab".repeat(32)}::nope::NOPE`;
    const answer = await call("sui.coinMeta", { apiUrl: server, coins: [ANSWERS.found, unknown] });
    expect(answer).toEqual({
      coins: [
        { symbol: "FICT", decimals: 6 },
        { symbol: null, decimals: null },
      ],
    });
    expect(seen).toHaveLength(1);
  });

  it("takes 1 to 50 plain coin types", async () => {
    for (const coins of [[], ["usdc"], Array.from({ length: 51 }, () => ANSWERS.found)]) {
      expect(await failureCode(() => call("sui.coinMeta", { apiUrl: "http://x", coins }))).toBe(
        ErrorCode.InvalidParams,
      );
    }
  });
});
