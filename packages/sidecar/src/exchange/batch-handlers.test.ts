// The parameters of the batch reads (B01, ADR 0067): nothing but the documented fields reaches ccxt.
import { describe, expect, it } from "vitest";
import { coreSign } from "../core.ts";
import { ErrorCode, RpcFailure } from "../rpc.ts";
import { batchHandlers } from "./batch-handlers.ts";

const neverSign = coreSign(async () => {
  throw new Error("the core is not called in this test");
});
const handlers = batchHandlers(neverSign);

async function failureCode(run: () => Promise<unknown>): Promise<number | undefined> {
  try {
    await run();
  } catch (error) {
    return error instanceof RpcFailure ? error.code : undefined;
  }
  return undefined;
}

const LOOKUP = {
  coin: "ETH",
  clientId: "w0000000000000001",
  address: "0x00000000000000000000000000000000000E0601",
  amount: "0.25",
  since: 1_795_000_000_000,
};
const ACCOUNT = { exchange: "binance", account: "a", baseUrl: "http://127.0.0.1:1" };

describe("exchange.withdrawTerms", () => {
  const terms = (params: unknown) => () =>
    handlers["exchange.withdrawTerms"]?.(params) ?? Promise.resolve();

  it("takes an account, a coin and a network code of the core", async () => {
    expect(await failureCode(terms({ ...ACCOUNT, coin: "eth", network: "ARBONE" }))).toBe(
      ErrorCode.InvalidParams,
    );
    expect(await failureCode(terms({ ...ACCOUNT, coin: "ETH", network: "ARBITRUM" }))).toBe(
      ErrorCode.InvalidParams,
    );
    expect(await failureCode(terms({ ...ACCOUNT, coin: "ETH", network: "ARBONE", fee: "0" }))).toBe(
      ErrorCode.InvalidParams,
    );
  });

  it("refuses HTX, which has no withdrawals", async () => {
    const htx = { ...ACCOUNT, exchange: "htx", coin: "ETH", network: "ARBONE" };
    expect(await failureCode(terms(htx))).toBe(ErrorCode.OperationNotAllowed);
  });
});

describe("exchange.withdrawal", () => {
  const lookup = (params: unknown) => () =>
    handlers["exchange.withdrawal"]?.(params) ?? Promise.resolve();

  it("checks the withdrawal it looks for field by field", async () => {
    for (const bad of [
      { clientId: "W-1" },
      { address: "0x12" },
      { amount: "1e3" },
      { since: -1 },
      { since: "1795000000000" },
      { id: "a b" },
      { memo: "x" },
    ]) {
      const params = { ...ACCOUNT, lookup: { ...LOOKUP, ...bad } };
      expect(await failureCode(lookup(params)), JSON.stringify(bad)).toBe(ErrorCode.InvalidParams);
    }
    expect(await failureCode(lookup({ ...ACCOUNT, lookup: LOOKUP, run: "r" }))).toBe(
      ErrorCode.InvalidParams,
    );
  });

  it("refuses HTX, which has no withdrawals", async () => {
    const htx = { ...ACCOUNT, exchange: "htx", lookup: LOOKUP };
    expect(await failureCode(lookup(htx))).toBe(ErrorCode.OperationNotAllowed);
  });
});
