import { describe, expect, it } from "vitest";
import { coreSign } from "./core.ts";
import { ErrorCode, RpcFailure } from "./rpc.ts";
import { spikeHandlers } from "./spike.ts";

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

describe("spike.privateBalance", () => {
  const handler = spikeHandlers(neverSign)["spike.privateBalance"];

  it("checks its parameters", async () => {
    expect(handler).toBeDefined();
    const call = (params: unknown) => () => handler?.(params) ?? Promise.resolve();
    expect(
      await failureCode(call({ exchange: "kucoin", account: "a", baseUrl: "http://127.0.0.1:1" })),
    ).toBe(ErrorCode.UnsupportedExchange);
    expect(await failureCode(call({ exchange: "okx", baseUrl: "http://127.0.0.1:1" }))).toBe(
      ErrorCode.InvalidParams,
    );
    expect(await failureCode(call({ exchange: "okx", account: "a", baseUrl: "file:///etc" }))).toBe(
      ErrorCode.InvalidParams,
    );
    expect(await failureCode(call(null))).toBe(ErrorCode.InvalidParams);
  });

  it("passes an error of the core through with its code", async () => {
    const locked = spikeHandlers(
      coreSign(async () => {
        throw new RpcFailure(ErrorCode.Locked, "the vault is locked");
      }),
    )["spike.privateBalance"];
    const code = await failureCode(
      () =>
        locked?.({ exchange: "binance", account: "a", baseUrl: "http://127.0.0.1:1" }) ??
        Promise.resolve(),
    );
    expect(code).toBe(ErrorCode.Locked);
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
