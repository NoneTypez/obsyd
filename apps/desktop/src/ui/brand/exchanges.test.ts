import { describe, expect, it } from "vitest";
import { EXCHANGE_ORDER, exchangeLogo, exchangeRank } from "./exchanges";
import { LOGO_NAMES } from "./Logo";

describe("the order of the exchanges (EX-01)", () => {
  it("has a logo or a monogram tile for each of the eight", () => {
    expect(EXCHANGE_ORDER).toHaveLength(8);
    for (const id of EXCHANGE_ORDER) expect(LOGO_NAMES).toContain(id);
  });

  it("ranks an exchange by its place and one it does not know last", () => {
    expect(exchangeRank("binance")).toBe(0);
    expect(exchangeRank("okx")).toBe(5);
    expect(exchangeRank("kraken")).toBe(8);
    expect(exchangeLogo("gate")).toBe("gate");
    expect(exchangeLogo("kraken")).toBeUndefined();
  });
});
