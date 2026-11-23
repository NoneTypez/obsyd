import { describe, expect, it } from "vitest";
import {
  amountText,
  availableText,
  canPlace,
  emptyFields,
  pairsOf,
  requestOf,
  switchKind,
} from "./order-state";

const QUOTE = {
  total: { raw: "82000", decimals: 2 },
  fee: { raw: "82", decimals: 2 },
  available: { raw: "41202", decimals: 1 },
  availableAsset: "ARB",
  enough: true,
  belowMin: false,
};

describe("the order form (E07)", () => {
  it("keeps the amount and the price when the type changes (criterion 1)", () => {
    const typed = { ...emptyFields("a1", "ARB"), amount: "1000", price: "0.83" };
    const limit = switchKind(typed, "limit");
    expect(limit).toEqual({ ...typed, kind: "limit" });
    expect(switchKind(limit, "market")).toEqual(typed);
  });

  it("sends a price only with a limit order", () => {
    const typed = { ...emptyFields("a1", "ARB"), amount: " 1000 ", price: "0.83" };
    expect(requestOf(typed)).toMatchObject({ amount: "1000", price: null, kind: "market" });
    expect(requestOf(switchKind(typed, "limit"))).toMatchObject({ price: "0.83" });
    expect(requestOf({ ...typed, kind: "limit", price: "" })).toBeNull();
    expect(requestOf({ ...typed, amount: "0" })).toBeNull();
    expect(requestOf({ ...typed, amount: "1e3" })).toBeNull();
  });

  it("places only a complete order the account covers", () => {
    const typed = { ...emptyFields("a1", "ARB"), amount: "1000" };
    expect(canPlace(typed, { kind: "ready", quote: QUOTE }, { kind: "form" })).toBe(true);
    const short = { kind: "ready" as const, quote: { ...QUOTE, enough: false } };
    expect(canPlace(typed, short, { kind: "form" })).toBe(false);
    expect(canPlace(typed, { kind: "loading" }, { kind: "form" })).toBe(false);
    expect(canPlace(typed, { kind: "ready", quote: QUOTE }, { kind: "placing" })).toBe(false);
  });

  it("writes the pairs and the amounts as the reference does", () => {
    expect(pairsOf(["ARB", "USDT", "OP"])).toEqual([
      { value: "ARB", label: "ARB / USDT" },
      { value: "OP", label: "OP / USDT" },
    ]);
    expect(availableText("en", QUOTE)).toBe("4,120.2 ARB");
    expect(amountText("en", { ...emptyFields("a1", "ARB"), amount: "1000" })).toBe("1,000 ARB");
  });
});
