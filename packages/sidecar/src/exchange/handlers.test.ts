import { describe, expect, it } from "vitest";
import { coreSign } from "../core.ts";
import { ErrorCode, RpcFailure } from "../rpc.ts";
import { exchangeHandlers } from "./handlers.ts";

const neverSign = coreSign(async () => {
  throw new Error("the core is not called in this test");
});

async function failureCode(run: () => Promise<unknown>): Promise<number | undefined> {
  try {
    await run();
  } catch (error) {
    return error instanceof RpcFailure ? error.code : undefined;
  }
  return undefined;
}

describe.each(["exchange.checkKey", "exchange.balance"])("%s", (method) => {
  const handler = exchangeHandlers(neverSign)[method];

  it("checks its parameters", async () => {
    expect(handler).toBeDefined();
    const call = (params: unknown) => () => handler?.(params) ?? Promise.resolve();
    expect(
      await failureCode(call({ exchange: "huobi", account: "a", baseUrl: "http://127.0.0.1:1" })),
    ).toBe(ErrorCode.UnsupportedExchange);
    expect(await failureCode(call({ exchange: "okx", account: 7 }))).toBe(ErrorCode.InvalidParams);
    const extra = { exchange: "okx", account: "a", apiKey: "x" };
    expect(await failureCode(call(extra))).toBe(ErrorCode.InvalidParams);
    expect(await failureCode(call({ exchange: "okx", baseUrl: "http://127.0.0.1:1" }))).toBe(
      ErrorCode.InvalidParams,
    );
    expect(await failureCode(call({ exchange: "okx", account: "a", baseUrl: "file:///etc" }))).toBe(
      ErrorCode.InvalidParams,
    );
    expect(await failureCode(call(null))).toBe(ErrorCode.InvalidParams);
  });

  it("passes an error of the core through with its code", async () => {
    const locked = exchangeHandlers(
      coreSign(async () => {
        throw new RpcFailure(ErrorCode.Locked, "the vault is locked");
      }),
    )[method];
    const code = await failureCode(
      () =>
        locked?.({ exchange: "binance", account: "a", baseUrl: "http://127.0.0.1:1" }) ??
        Promise.resolve(),
    );
    expect(code).toBe(ErrorCode.Locked);
  });
});

describe("exchange.depositAddress", () => {
  const handler = exchangeHandlers(neverSign)["exchange.depositAddress"];
  const call = (params: unknown) => () => handler?.(params) ?? Promise.resolve();
  const base = { exchange: "okx", account: "a", coin: "ETH", network: "ARBONE" };

  it("checks the coin and the network as well", async () => {
    expect(handler).toBeDefined();
    expect(await failureCode(call({ ...base, network: "TRC20" }))).toBe(ErrorCode.InvalidParams);
    expect(await failureCode(call({ ...base, coin: "eth/x" }))).toBe(ErrorCode.InvalidParams);
    expect(await failureCode(call({ exchange: "okx", account: "a" }))).toBe(
      ErrorCode.InvalidParams,
    );
    expect(await failureCode(call({ ...base, memo: "x" }))).toBe(ErrorCode.InvalidParams);
  });
});

describe("exchange.withdraw", () => {
  const withdrawal = {
    coin: "ETH",
    network: "ARBONE",
    address: "0x00000000000000000000000000000000000E0601",
    amount: "0.25",
    clientId: "w0000000000000001",
  };
  const base = { exchange: "okx", account: "a", run: "run-1", withdrawal };
  const call = (params: unknown, sign = neverSign) => {
    const handler = exchangeHandlers(sign)["exchange.withdraw"];
    return () => handler?.(params) ?? Promise.resolve();
  };

  it("takes a withdrawal of exactly five plain fields inside a run", async () => {
    expect(exchangeHandlers(neverSign)["exchange.withdraw"]).toBeDefined();
    const bad = async (change: object) =>
      failureCode(call({ ...base, withdrawal: { ...withdrawal, ...change } }));
    expect(await bad({ memo: "7" })).toBe(ErrorCode.InvalidParams);
    expect(await bad({ address: "0x00000000000000000000000000000000000E0601:7" })).toBe(
      ErrorCode.InvalidParams,
    );
    expect(await bad({ address: "" })).toBe(ErrorCode.InvalidParams);
    expect(await bad({ amount: "1e3" })).toBe(ErrorCode.InvalidParams);
    expect(await bad({ amount: 0.25 })).toBe(ErrorCode.InvalidParams);
    expect(await bad({ network: "TRC20" })).toBe(ErrorCode.InvalidParams);
    expect(await bad({ coin: "eth" })).toBe(ErrorCode.InvalidParams);
    expect(await bad({ clientId: "W-1" })).toBe(ErrorCode.InvalidParams);
    expect(await failureCode(call({ exchange: "okx", account: "a", withdrawal }))).toBe(
      ErrorCode.InvalidParams,
    );
    expect(await failureCode(call({ ...base, tag: "x" }))).toBe(ErrorCode.InvalidParams);
  });

  it("refuses HTX before the core is asked", async () => {
    expect(await failureCode(call({ ...base, exchange: "htx" }))).toBe(
      ErrorCode.OperationNotAllowed,
    );
  });

  it("passes the refusal of the core through with its code", async () => {
    const refusing = coreSign(async () => {
      throw new RpcFailure(ErrorCode.ClaimMismatch, "the withdrawal is not one the run permits");
    });
    const params = { ...base, baseUrl: "http://127.0.0.1:1" };
    expect(await failureCode(call(params, refusing))).toBe(ErrorCode.ClaimMismatch);
  });
});

describe("coreSign", () => {
  it("accepts only a signed request of the right shape", async () => {
    const good = coreSign(async () => ({
      url: "https://x.test/a",
      headers: { A: "b" },
      body: null,
    }));
    const call = {
      account: "a",
      exchange: "okx" as const,
      request: { method: "GET", url: "", headers: {}, body: null },
    };
    await expect(good(call)).resolves.toEqual({
      url: "https://x.test/a",
      headers: { A: "b" },
      body: null,
    });
    const bad = coreSign(async () => ({ url: 1, headers: {} }));
    await expect(bad(call)).rejects.toMatchObject({ code: ErrorCode.Internal });
    const badHeader = coreSign(async () => ({ url: "u", headers: { A: 2 }, body: null }));
    await expect(badHeader(call)).rejects.toMatchObject({ code: ErrorCode.Internal });
  });
});
