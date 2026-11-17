import { describe, expect, it } from "vitest";
import { createExchange } from "./create.ts";
import {
  type CoreSign,
  delegateSigning,
  PLACEHOLDER_API_KEY,
  PLACEHOLDER_PASSPHRASE,
  PLACEHOLDER_SIGNATURE,
  type SendRequest,
  type WireRequest,
} from "./delegate.ts";

// Fictional values only: the core would fill them in.
const REAL_KEY = "fictional-api-key";
const REAL_SIGNATURE = "fictional-signature";

function fakeCore(seen: WireRequest[], leave = false): CoreSign {
  return async (call) => {
    seen.push(call.request);
    const fill = (text: string) =>
      leave
        ? text
        : text
            .replaceAll(PLACEHOLDER_SIGNATURE, REAL_SIGNATURE)
            .replaceAll(PLACEHOLDER_API_KEY, REAL_KEY);
    const headers = Object.fromEntries(
      Object.entries(call.request.headers).map(([name, value]) => [name, fill(value)]),
    );
    const body = call.request.body === null ? null : fill(call.request.body);
    return { url: fill(call.request.url), headers, body };
  };
}

function recorder(sent: WireRequest[]): SendRequest {
  return async (url, method, headers, body) => {
    sent.push({ url, method, headers: headers ?? {}, body: body ?? null });
    return { ok: true };
  };
}

describe("delegateSigning", () => {
  it("gives ccxt placeholders only and hands its request to the core before sending", async () => {
    const seen: WireRequest[] = [];
    const sent: WireRequest[] = [];
    const exchange = createExchange("binance", "http://127.0.0.1:9");
    delegateSigning(exchange, {
      exchange: "binance",
      account: "acc-1",
      sign: fakeCore(seen),
      send: recorder(sent),
    });
    expect(exchange.apiKey).toBe(PLACEHOLDER_API_KEY);
    await exchange.privateGetAccount();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toContain(`signature=${PLACEHOLDER_SIGNATURE}`);
    expect(seen[0]?.headers["X-MBX-APIKEY"]).toBe(PLACEHOLDER_API_KEY);
    expect(sent[0]?.url).toContain(`signature=${REAL_SIGNATURE}`);
    expect(sent[0]?.headers["X-MBX-APIKEY"]).toBe(REAL_KEY);
  });

  it("sends the body the core returns: Binance signs POST requests in the body", async () => {
    const seen: WireRequest[] = [];
    const sent: WireRequest[] = [];
    const exchange = createExchange("binance", "http://127.0.0.1:9");
    delegateSigning(exchange, {
      exchange: "binance",
      account: "acc-1",
      sign: fakeCore(seen),
      send: recorder(sent),
    });
    await exchange.privatePostOrder({
      symbol: "BTCUSDT",
      side: "BUY",
      type: "MARKET",
      quantity: "1",
    });
    expect(seen[0]?.body).toContain(`signature=${PLACEHOLDER_SIGNATURE}`);
    expect(sent[0]?.body).toContain(`signature=${REAL_SIGNATURE}`);
  });

  it("names the account and the exchange in the call to the core", async () => {
    const calls: Array<{ account: string; exchange: string }> = [];
    const exchange = createExchange("okx", "http://127.0.0.1:9");
    delegateSigning(exchange, {
      exchange: "okx",
      account: "acc-okx",
      sign: async (call) => {
        calls.push({ account: call.account, exchange: call.exchange });
        return {
          url: call.request.url,
          headers: { "OK-ACCESS-PASSPHRASE": "fictional" },
          body: null,
        };
      },
      send: recorder([]),
    });
    await exchange.privateGetAccountBalance({ ccy: "BTC" });
    expect(calls).toEqual([{ account: "acc-okx", exchange: "okx" }]);
  });

  it("puts the passphrase placeholder where ccxt sends the passphrase", async () => {
    const seen: WireRequest[] = [];
    const exchange = createExchange("okx", "http://127.0.0.1:9");
    delegateSigning(exchange, {
      exchange: "okx",
      account: "acc-okx",
      sign: fakeCore(seen),
      send: recorder([]),
    });
    await expect(exchange.privateGetAccountBalance({ ccy: "BTC" })).rejects.toThrow("placeholder");
    expect(seen[0]?.headers["OK-ACCESS-PASSPHRASE"]).toBe(PLACEHOLDER_PASSPHRASE);
  });

  it("refuses to send a request in which a placeholder is left", async () => {
    const sent: WireRequest[] = [];
    const exchange = createExchange("bybit", "http://127.0.0.1:9");
    delegateSigning(exchange, {
      exchange: "bybit",
      account: "a",
      sign: fakeCore([], true),
      send: recorder(sent),
    });
    await expect(
      exchange.privateGetV5AccountWalletBalance({ accountType: "UNIFIED" }),
    ).rejects.toThrow("placeholder");
    expect(sent).toHaveLength(0);
  });
});
