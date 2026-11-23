import { describe, expect, it } from "vitest";
import type { BalanceRow } from "../../../core/exchanges-service";
import { amountSortKey, assetLogo, balanceItems, findBalances, widestText } from "./balances-view";

const row = (asset: string, free: string, decimals = 0): BalanceRow => ({
  asset,
  free: { raw: free, decimals },
  locked: { raw: "0", decimals: 0 },
  price: null,
  usd: null,
});

describe("the balances tab (E04)", () => {
  it("gives every row its own id, even a symbol listed twice", () => {
    const items = balanceItems([row("TIA", "1"), row("TIA", "2")]);
    expect(items.map((item) => item.id)).toEqual(["0:TIA", "1:TIA"]);
  });

  it("finds assets by symbol, in any case", () => {
    const items = balanceItems([row("USDC", "1"), row("USDT", "1"), row("ETH", "1")]);
    expect(findBalances(items, " usd").map((item) => item.row.asset)).toEqual(["USDC", "USDT"]);
    expect(findBalances(items, "")).toHaveLength(3);
  });

  it("compares amounts of any scale exactly", () => {
    const small = amountSortKey({ raw: "841", decimals: 4 });
    const big = amountSortKey({ raw: "32", decimals: 1 });
    expect(small < big).toBe(true);
    expect(amountSortKey({ raw: "1200", decimals: 0 })).toBe(
      amountSortKey({ raw: "12000", decimals: 1 }),
    );
  });

  it("draws the networks' coins and USDC by their logos, the others by two letters", () => {
    expect(assetLogo("ETH")).toBe("ethereum");
    expect(assetLogo("BTC")).toBe("bitcoin");
    expect(assetLogo("USDC")).toBe("usdc");
    expect(assetLogo("ATOM")).toBe("cosmos");
    expect(assetLogo("PYTH")).toBeNull();
  });

  it("keeps room for the widest text as drawn, not the longest", () => {
    const width = (text: string) => [...text].reduce((sum, c) => sum + (c === "1" ? 1 : 3), 0);
    expect(widestText(["11,111", "4,120", "15,4"], width)).toBe("4,120");
    expect(widestText(["ab", "abc"])).toBe("abc");
  });
});
