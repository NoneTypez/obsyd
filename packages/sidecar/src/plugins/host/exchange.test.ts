// `ctx.exchange` on the host (PL07): the balances of the exchange's main account — the core names the account, the
// read signs through the core like every exchange read (E01), and the account's id never reaches the plugin — and
// the target wallet's own deposit address as the core keeps it, never one asked from the exchange.
import type { PluginManifest } from "@obsyd/plugin-sdk";
import { describe, expect, it } from "vitest";
import { ErrorCode, RpcFailure } from "../../rpc.ts";
import { type CallScope, dispatch } from "./calls.ts";
import type { BalanceRead } from "./exchange.ts";
import { ITEM, RUN, recordingCore, specOf } from "./host.testing.ts";

const MANIFEST: PluginManifest = {
  id: "reader",
  version: "1.0.0",
  description: "reads",
  entry: "src/index.ts",
  kind: "task",
  sdk: 1,
  requests: ["exchange"],
};
const ACCOUNT = "00000000-0000-4000-8000-0000000000aa";
const BALANCES = [{ asset: "USDT", free: "12.5", locked: "0" }];

function scope(answer: (method: string) => unknown) {
  const core = recordingCore(({ method }) => answer(method));
  const reads: BalanceRead[] = [];
  const value: CallScope = {
    spec: specOf({ root: "/data", key: "reader", hash: "0".repeat(64) }),
    manifest: MANIFEST,
    dir: "/data/reader",
    signal: new AbortController().signal,
    core: core.core,
    readBalances: async (read) => {
      reads.push(read);
      return BALANCES;
    },
  };
  return { value, asked: core.asked, reads };
}

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

describe("exchange.balances", () => {
  it("reads through the main account the core names and gives only the balances", async () => {
    const { value, asked, reads } = scope(() => ({ account: ACCOUNT }));
    const answer = await dispatch("exchange.balances", { exchange: "binance" }, value);
    expect(answer).toEqual(BALANCES);
    expect(JSON.stringify(answer)).not.toContain(ACCOUNT);
    expect(asked).toEqual([
      {
        method: "plugin_exchange_account",
        params: { runId: RUN, itemId: ITEM, exchange: "binance" },
      },
    ]);
    expect(reads).toEqual([{ exchange: "binance", account: ACCOUNT }]);
  });

  it("passes the origin the core gives for a stub exchange", async () => {
    const origin = "http://127.0.0.1:4100";
    const { value, reads } = scope(() => ({ account: ACCOUNT, baseUrl: origin }));
    await dispatch("exchange.balances", { exchange: "okx" }, value);
    expect(reads).toEqual([{ exchange: "okx", account: ACCOUNT, baseUrl: origin }]);
  });

  it("is missing when the exchange is not connected, and invalid for another name", async () => {
    const { value, asked } = scope(() => {
      throw new RpcFailure(ErrorCode.NotFound);
    });
    expect(await codeOf(dispatch("exchange.balances", { exchange: "binance" }, value))).toBe(
      "missing",
    );
    expect(await codeOf(dispatch("exchange.balances", { exchange: "ftx" }, value))).toBe("invalid");
    expect(asked).toHaveLength(1);
  });

  it("turns a refused key into notAllowed and a silent exchange into network", async () => {
    const { value } = scope(() => ({ account: ACCOUNT }));
    const refusing = (code: number): CallScope => ({
      ...value,
      readBalances: async () => {
        throw new RpcFailure(code as ErrorCode);
      },
    });
    const call = (s: CallScope) => dispatch("exchange.balances", { exchange: "binance" }, s);
    expect(await codeOf(call(refusing(ErrorCode.ExchangeAuth)))).toBe("notAllowed");
    expect(await codeOf(call(refusing(ErrorCode.NetworkUnavailable)))).toBe("network");
  });
});

describe("exchange.depositAddress", () => {
  it("gives the address the core keeps for the target, or null", async () => {
    const own = "0x2222222222222222222222222222222222222222";
    for (const address of [own, null]) {
      const { value, asked, reads } = scope(() => ({ address }));
      const params = { exchange: "binance", network: "evm:1" };
      expect(await dispatch("exchange.depositAddress", params, value)).toBe(address);
      expect(asked).toEqual([
        { method: "plugin_deposit_address", params: { runId: RUN, itemId: ITEM, ...params } },
      ]);
      expect(reads).toEqual([]);
    }
  });

  it.each([
    ["an unknown exchange", { exchange: "ftx", network: "evm:1" }],
    ["a wallet network instead of a network key", { exchange: "binance", network: "evm" }],
    ["a network of its own", { exchange: "binance", network: "dogecoin" }],
  ])("refuses %s without asking the core", async (_, params) => {
    const { value, asked } = scope(() => ({ address: null }));
    expect(await codeOf(dispatch("exchange.depositAddress", params, value))).toBe("invalid");
    expect(asked).toEqual([]);
  });

  it("is not served without `exchange` in the manifest", async () => {
    const { value } = scope(() => ({ address: null }));
    const bare = { ...value, manifest: { ...MANIFEST, requests: [] } };
    const params = { exchange: "binance", network: "evm:1" };
    expect(await codeOf(dispatch("exchange.depositAddress", params, bare))).toBe("notRequested");
  });
});
