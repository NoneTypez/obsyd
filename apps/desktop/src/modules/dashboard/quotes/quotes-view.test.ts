import { describe, expect, it } from "vitest";
import type { AssetQuote } from "../../../core/portfolio-service";
import { quoteRow } from "./quotes-view";

const quote = (asset: string, raw: string, bp: number | null): AssetQuote => ({
  asset,
  price: { raw, decimals: 2 },
  change24hBp: bp,
  fetchedAt: "2026-11-13T21:42:00",
});

describe("a quote of the tile (B04)", () => {
  it("shows the price with cents and the signed change of 24 hours", () => {
    expect(quoteRow(quote("ETH", "341280", 120), "en")).toEqual({
      asset: "ETH",
      logo: "ethereum",
      price: "$3,412.80",
      change: "+1.2%",
      tone: "positive",
    });
    expect(quoteRow(quote("SOL", "21435", -80), "en")).toMatchObject({
      change: "-0.8%",
      tone: "negative",
    });
    expect(quoteRow(quote("USDC", "100", 0), "en")).toMatchObject({ change: "0%", tone: "muted" });
  });

  it("gives an unknown asset no logo and an unknown change no number", () => {
    expect(quoteRow(quote("ARB", "72", null), "en")).toMatchObject({
      logo: null,
      change: null,
      tone: "muted",
    });
  });

  it("rounds a price of more digits to cents", () => {
    expect(
      quoteRow({ ...quote("ETH", "3412805", 0), price: { raw: "3412805", decimals: 3 } }, "en")
        .price,
    ).toBe("$3,412.81");
  });
});
