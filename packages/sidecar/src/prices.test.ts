// `prices.current` (D01, ADR 0039) on recorded DefiLlama answers served by a local server: the price comes back as
// the exact text of the JSON number, the 24-hour change and the confidence too, the time of the price in whole
// seconds (Q52, ADR 0040), and nothing else is asked.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { failureCode, serve } from "./evm-data.testing.ts";
import { pricesHandlers } from "./prices.ts";
import { ErrorCode } from "./rpc.ts";

const FIXTURES = new URL("../test/fixtures/prices/", import.meta.url);
const recorded = (name: string) => readFileSync(new URL(name, FIXTURES), "utf8");
const ETH = "coingecko:ethereum";
const USDC = "ethereum:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const LINK = "ethereum:0x514910771AF9Ca656af840dff83E8264EcF986CA";
const AAVE = "ethereum:0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9";

const current = pricesHandlers()["prices.current"];
const ask = (params: unknown) => {
  if (!current) throw new Error("no handler");
  return current(params);
};

async function llama(percentage: [number, string] = [200, recorded("percentage.json")]) {
  const asked: string[] = [];
  const apiUrl = await serve((request) => {
    asked.push(request.url ?? "");
    if (request.url?.startsWith("/prices/current/")) return [200, recorded("current.json")];
    if (request.url?.startsWith("/percentage/")) return percentage;
    return [404, "{}"];
  });
  return { apiUrl, asked };
}

describe("prices.current", () => {
  it("gives each asked coin its price and change as the exact text of the answer", async () => {
    const { apiUrl, asked } = await llama();
    const reply = await ask({ apiUrl, coins: [ETH, USDC, LINK, AAVE] });
    expect(reply).toEqual({
      prices: {
        [ETH]: {
          price: "1806.21098",
          symbol: "ETH",
          change24h: "0.6566448210687557",
          confidence: "0.99",
          timestamp: 1795093657,
        },
        [USDC]: {
          price: "0.9998889110000001",
          symbol: "USDC",
          change24h: "-0.005",
          confidence: "0.99",
          timestamp: 1795093657,
        },
        [LINK]: {
          price: "1.25e-7",
          symbol: "LINK",
          change24h: null,
          confidence: "0.99",
          timestamp: 1795093656,
        },
      },
    });
    const coins = [ETH, USDC, LINK, AAVE].join(",");
    expect(asked).toEqual([`/prices/current/${coins}`, `/percentage/${coins}?period=24h`]);
  });

  it("keeps the prices when only the change does not answer", async () => {
    const { apiUrl } = await llama([500, "{}"]);
    const reply = (await ask({ apiUrl, coins: [ETH] })) as { prices: Record<string, unknown> };
    expect(reply.prices[ETH]).toMatchObject({ price: "1806.21098", change24h: null });
  });

  it("gives no confidence and no time when the source leaves them out", async () => {
    const apiUrl = await serve(() => [200, '{"coins":{"coingecko:ethereum":{"price":2000}}}']);
    const reply = (await ask({ apiUrl, coins: [ETH] })) as { prices: Record<string, unknown> };
    expect(reply.prices[ETH]).toEqual({
      price: "2000",
      symbol: null,
      change24h: null,
      confidence: null,
      timestamp: null,
    });
  });

  it("fails as the network when the prices do not answer or are not the expected shape", async () => {
    for (const answer of [
      [503, "{}"],
      [200, "not json"],
      [200, '{"coins":[]}'],
      [200, '{"coins":{"coingecko:ethereum":{"price":"1806"}}}'],
      [200, '{"coins":{"coingecko:ethereum":{"price":1806,"confidence":"0.99"}}}'],
      [200, '{"coins":{"coingecko:ethereum":{"price":1806,"timestamp":"1795093657"}}}'],
      [200, '{"coins":{"coingecko:ethereum":{"price":1806,"timestamp":1795093657.5}}}'],
      [200, '{"coins":{"coingecko:ethereum":{"price":1806,"timestamp":-1}}}'],
    ] as const) {
      const apiUrl = await serve(() => [answer[0], answer[1]]);
      expect(await failureCode(() => ask({ apiUrl, coins: [ETH] }))).toBe(
        ErrorCode.NetworkUnavailable,
      );
    }
    const silent = await serve(() => [200, ""]);
    expect(await failureCode(() => ask({ apiUrl: `${silent}/x`, coins: [ETH] }))).toBe(
      ErrorCode.NetworkUnavailable,
    );
  });

  it("asks for TON and Sui coins by their own names (N09)", async () => {
    const ton = "ton:EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs";
    const sui = `sui:0x${"ab".repeat(32)}::fict::FICT`;
    const apiUrl = await serve(() => [200, `{"coins":{"${sui}":{"price":2,"symbol":"FICT"}}}`]);
    const reply = (await ask({ apiUrl, coins: [ton, sui] })) as { prices: Record<string, unknown> };
    expect(reply.prices).toEqual({
      [sui]: { price: "2", symbol: "FICT", change24h: null, confidence: null, timestamp: null },
    });
  });

  it("refuses an address that is not http, a malformed coin and too many coins", async () => {
    const many = Array.from({ length: 101 }, (_, i) => `coingecko:coin-${i}`);
    for (const params of [
      { apiUrl: "file:///etc", coins: [ETH] },
      { apiUrl: "http://x", coins: [] },
      { apiUrl: "http://x", coins: ["ethereum:0x12/../../x"] },
      { apiUrl: "http://x", coins: ["coingecko:ethereum,bitcoin"] },
      { apiUrl: "http://x", coins: many },
      { apiUrl: "http://x", coins: ["sui:0x2::sui::SUI::X"] },
      {
        apiUrl: "http://x",
        coins: Array.from({ length: 60 }, () => `sui:0x${"ab".repeat(32)}::a::B`),
      },
      { apiUrl: "http://x", coins: "coingecko:ethereum" },
    ]) {
      expect(await failureCode(() => ask(params))).toBe(ErrorCode.InvalidParams);
    }
  });
});
