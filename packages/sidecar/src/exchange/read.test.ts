import { readFileSync } from "node:fs";
import ccxt from "ccxt";
import { describe, expect, it } from "vitest";
import { ErrorCode, RpcFailure } from "../rpc.ts";
import { createExchange, EXCHANGES, type ExchangeId } from "./create.ts";
import { delegateSigning, type SignedRequest } from "./delegate.ts";
import { classify } from "./errors.ts";
import { readBalances, readDepositAddress, readPermissions } from "./read.ts";

interface Fixture {
  answers: Record<string, unknown>;
  expected: {
    permissions: unknown;
    balances: unknown;
    depositAddress: { coin: string; network: string; address: string; memo: string | null };
  };
}

function fixture(id: ExchangeId): Fixture {
  const url = new URL(`../../test/fixtures/exchanges/${id}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as Fixture;
}

/** Real ccxt calls; the signed request is answered from the recorded answers by method and path. */
function recorded(id: ExchangeId, answers: Record<string, unknown>) {
  const exchange = createExchange(id, "http://stub.test");
  const asked: string[] = [];
  delegateSigning(exchange, {
    exchange: id,
    account: "a",
    sign: async ({ request }) => {
      const fill = (text: string) => text.replaceAll(/OBSYD_[A-Z_]+/g, "x");
      const headers = Object.fromEntries(
        Object.entries(request.headers).map(([name, value]) => [name, fill(value)]),
      );
      const signed: SignedRequest = { url: fill(request.url), headers, body: request.body };
      return signed;
    },
    send: async (url, method) => {
      const route = `${method} ${new URL(url).pathname}`;
      asked.push(route);
      if (!(route in answers)) throw new Error(`no answer for ${route}`);
      return answers[route];
    },
  });
  return { exchange, asked };
}

describe("reading an exchange account", () => {
  it.each(EXCHANGES)("%s: the permissions of the key", async (id) => {
    const { answers, expected } = fixture(id);
    const { exchange } = recorded(id, answers);
    expect(await readPermissions(id, exchange)).toEqual(expected.permissions);
  });

  it.each(EXCHANGES)("%s: the spot balances, exact and without empty assets", async (id) => {
    const { answers, expected } = fixture(id);
    const { exchange } = recorded(id, answers);
    expect(await readBalances(id, exchange)).toEqual(expected.balances);
  });

  it.each(EXCHANGES)("%s: the deposit address of one network", async (id) => {
    const { answers, expected } = fixture(id);
    const { coin, network, address, memo } = expected.depositAddress;
    const { exchange } = recorded(id, answers);
    expect(await readDepositAddress(id, exchange, coin, network)).toEqual({ address, memo });
  });

  it.each(["okx", "kucoin", "gate", "mexc", "bingx", "htx"] as const)(
    "%s: a network missing from the answer is not found",
    async (id) => {
      const { exchange } = recorded(id, fixture(id).answers);
      expect(await readDepositAddress(id, exchange, "ETH", "SUI")).toEqual({
        address: null,
        memo: null,
      });
    },
  );

  it("an address the exchange could not make yet is not found", async () => {
    const { exchange } = recorded("gate", fixture("gate").answers);
    expect(await readDepositAddress("gate", exchange, "ETH", "BASE")).toEqual({
      address: null,
      memo: null,
    });
    const answers = structuredClone(fixture("binance").answers);
    (answers["GET /sapi/v1/capital/deposit/address"] as { address: string }).address = "";
    const binance = recorded("binance", answers).exchange;
    expect(await readDepositAddress("binance", binance, "ETH", "ARBONE")).toEqual({
      address: null,
      memo: null,
    });
  });

  it("keeps the memo of a network that needs one", async () => {
    const answers = structuredClone(fixture("bybit").answers);
    const result = (
      answers["GET /v5/asset/deposit/query-address"] as {
        result: { coin: string; chains: { chain: string; tagDeposit: string }[] };
      }
    ).result;
    result.coin = "TON";
    result.chains[0] = { ...result.chains[0], chain: "TON", tagDeposit: "5092841" };
    const { exchange } = recorded("bybit", answers);
    const found = await readDepositAddress("bybit", exchange, "TON", "TON");
    expect(found.memo).toBe("5092841");
  });

  it("refuses an answer of another shape", async () => {
    const answers = structuredClone(fixture("okx").answers);
    answers["GET /api/v5/asset/deposit-address"] = { code: "0", data: [{ chain: 7 }] };
    const { exchange } = recorded("okx", answers);
    await expect(readDepositAddress("okx", exchange, "ETH", "ARBONE")).rejects.toThrow(RpcFailure);
  });

  it("refuses an amount that is not decimal text", async () => {
    const answers = structuredClone(fixture("binance").answers);
    const account = answers["GET /api/v3/account"] as { balances: { free: unknown }[] };
    account.balances[0] = { ...account.balances[0], free: 0.5 };
    const { exchange } = recorded("binance", answers);
    await expect(readBalances("binance", exchange)).rejects.toThrow(RpcFailure);
  });

  it("a key that cannot read is a permission failure", async () => {
    const answers = structuredClone(fixture("bingx").answers);
    answers["GET /openApi/v1/account/apiPermissions"] = { code: 0, data: { permissions: [1] } };
    const { exchange } = recorded("bingx", answers);
    const failure = await readPermissions("bingx", exchange).catch((error: unknown) => error);
    expect(failure).toEqual(new RpcFailure(ErrorCode.ExchangePermission));
  });
});

describe("classifying a failure", () => {
  const code = (error: unknown) => classify(error).code;

  it("tells a refused key, a missing permission and a silent network apart", () => {
    expect(code(new ccxt.AuthenticationError("x"))).toBe(ErrorCode.ExchangeAuth);
    expect(code(new ccxt.AccountSuspended("x"))).toBe(ErrorCode.ExchangeAuth);
    expect(code(new ccxt.PermissionDenied("x"))).toBe(ErrorCode.ExchangePermission);
    expect(code(new ccxt.NetworkError("x"))).toBe(ErrorCode.NetworkUnavailable);
    expect(code(new ccxt.RequestTimeout("x"))).toBe(ErrorCode.NetworkUnavailable);
    expect(code(new ccxt.ExchangeNotAvailable("x"))).toBe(ErrorCode.NetworkUnavailable);
    expect(code(new ccxt.ExchangeError("x"))).toBe(ErrorCode.ExchangeRefused);
    expect(code(new Error("x"))).toBe(ErrorCode.ExchangeRefused);
  });

  it("passes a refusal of the core through with its code", () => {
    expect(code(new RpcFailure(ErrorCode.HostNotAllowed))).toBe(ErrorCode.HostNotAllowed);
    expect(code(new RpcFailure(ErrorCode.Locked))).toBe(ErrorCode.Locked);
  });
});
