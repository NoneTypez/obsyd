// The parameters of the funding methods (E10, ADR 0068): nothing but the documented fields reaches ccxt, and a
// transfer is always asked inside a run.
import { describe, expect, it } from "vitest";
import { coreSign } from "../core.ts";
import { ErrorCode, RpcFailure } from "../rpc.ts";
import { fundingHandlers } from "./funding-handlers.ts";

const neverSign = coreSign(async () => {
  throw new Error("the core is not called in this test");
});
const handlers = fundingHandlers(neverSign);

async function failureCode(run: () => Promise<unknown>): Promise<number | undefined> {
  try {
    await run();
  } catch (error) {
    return error instanceof RpcFailure ? error.code : undefined;
  }
  return undefined;
}

const ACCOUNT = { exchange: "okx", account: "a", baseUrl: "http://127.0.0.1:1" };
const TRANSFER = { coin: "ETH", amount: "0.2502", clientId: "t0000000000000001" };

describe("exchange.fundingBalance", () => {
  const read = (params: unknown) => () =>
    handlers["exchange.fundingBalance"]?.(params) ?? Promise.resolve();

  it("takes an account and nothing else", async () => {
    expect(await failureCode(read({ ...ACCOUNT, wallet: "funding" }))).toBe(
      ErrorCode.InvalidParams,
    );
  });

  it("refuses an exchange without a funding account", async () => {
    expect(await failureCode(read({ ...ACCOUNT, exchange: "binance" }))).toBe(
      ErrorCode.OperationNotAllowed,
    );
  });
});

describe("exchange.transfer", () => {
  const transfer = (params: unknown) => () =>
    handlers["exchange.transfer"]?.(params) ?? Promise.resolve();

  it("needs the run that permits it", async () => {
    expect(await failureCode(transfer({ ...ACCOUNT, transfer: TRANSFER }))).toBe(
      ErrorCode.InvalidParams,
    );
    expect(await failureCode(transfer({ ...ACCOUNT, run: "", transfer: TRANSFER }))).toBe(
      ErrorCode.InvalidParams,
    );
  });

  it("checks the transfer field by field", async () => {
    for (const bad of [{ to: "18" }, { amount: "1e3" }, { coin: "eth" }, { clientId: "T-1" }]) {
      const params = { ...ACCOUNT, run: "r", transfer: { ...TRANSFER, ...bad } };
      expect(await failureCode(transfer(params)), JSON.stringify(bad)).toBe(
        ErrorCode.InvalidParams,
      );
    }
    const extra = { ...ACCOUNT, run: "r", transfer: TRANSFER, subAcct: "x" };
    expect(await failureCode(transfer(extra))).toBe(ErrorCode.InvalidParams);
  });

  it("refuses an exchange without a funding account", async () => {
    const params = { ...ACCOUNT, exchange: "bybit", run: "r", transfer: TRANSFER };
    expect(await failureCode(transfer(params))).toBe(ErrorCode.OperationNotAllowed);
  });
});
