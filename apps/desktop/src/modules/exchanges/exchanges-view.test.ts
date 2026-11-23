import { describe, expect, it } from "vitest";
import type { ExchangeRow } from "../../core/exchanges-service";
import { EXCHANGE_ORDER } from "../../ui/brand/exchanges";
import { EXCHANGES, exchangeInfo, exchangeViews } from "./exchanges-view";

const row = (exchange: string, status: "ok" | "down" = "ok"): ExchangeRow => ({
  exchange,
  accounts: 1,
  withAddress: 0,
  status,
  usd: null,
  updatedAt: null,
});

describe("the eight exchanges of the screen (EX-01)", () => {
  it("are the reference eight in its order, a passphrase for OKX and KuCoin only", () => {
    expect(EXCHANGES.map((e) => e.name)).toEqual([
      "Binance",
      "Bybit",
      "KuCoin",
      "Gate",
      "MEXC",
      "OKX",
      "BingX",
      "HTX",
    ]);
    expect(EXCHANGES.filter((e) => e.passphrase).map((e) => e.id)).toEqual(["kucoin", "okx"]);
  });

  it("put each core row on its exchange and mark the others not connected", () => {
    const views = exchangeViews([row("okx", "down"), row("binance")]);
    expect(views.map((v) => [v.info.id, v.status])).toEqual([
      ["binance", "ok"],
      ["bybit", "off"],
      ["kucoin", "off"],
      ["gate", "off"],
      ["mexc", "off"],
      ["okx", "down"],
      ["bingx", "off"],
      ["htx", "off"],
    ]);
    expect(views[0]?.row?.exchange).toBe("binance");
  });

  it("leave out a row of an exchange the window does not know", () => {
    expect(exchangeViews([row("huobi")]).every((v) => v.row === null)).toBe(true);
    expect(exchangeInfo("huobi")).toBeUndefined();
    expect(exchangeInfo("gate")?.name).toBe("Gate");
  });
});

describe("the order of the exchanges (EX-01)", () => {
  it("is the one every menu of exchanges uses", () => {
    expect(EXCHANGES.map((exchange) => exchange.id)).toEqual([...EXCHANGE_ORDER]);
  });
});
