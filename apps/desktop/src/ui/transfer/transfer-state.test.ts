import { describe, expect, it } from "vitest";
import type { TransferPlan, TransferToken } from "../../core/transfers-service";
import { amountErrorKey, hintOf, shownAmount, statusLines, tokenLabel } from "./transfer-state";

const amount = (text: string, decimals: number) => ({
  raw: text.replace(".", "").replace(/^0+(?=\d)/, ""),
  decimals,
});

const USDC: TransferToken = {
  key: "USDC@evm:1",
  asset: "USDC",
  network: "Ethereum",
  showsNetwork: false,
  decimals: 6,
  available: { raw: "7056", decimals: 1 },
};
const ETH: TransferToken = { ...USDC, key: "ETH@evm:42161", asset: "ETH", network: "Arbitrum" };

const plan = (change: Partial<TransferPlan>): TransferPlan => ({
  kind: "exact",
  from: amount("0.5", 1),
  to: null,
  reserve: null,
  total: amount("1.5", 1),
  ready: 3,
  short: 0,
  noAddress: 0,
  otherNetwork: 0,
  over: false,
  available: null,
  valid: true,
  ...change,
});

/** `key` and its variables, as the catalog would get them. */
const told = (lines: ReturnType<typeof statusLines>) =>
  lines.map((line) => [line.tone, line.key, line.vars, line.count ?? null]);

describe("a token of the transfer dialog", () => {
  it("names its network only when the asset is offered in several", () => {
    expect(tokenLabel(USDC)).toBe("USDC");
    expect(tokenLabel({ ...ETH, showsNetwork: true })).toBe("ETH · Arbitrum");
  });

  it("shows few digits of a big amount and the token's precision of a small one", () => {
    expect(shownAmount("en", { raw: "7056", decimals: 1 }, 6)).toBe("705.6");
    expect(shownAmount("en", { raw: "123456789", decimals: 6 }, 6)).toBe("123.46");
    expect(shownAmount("en", { raw: "1498123456", decimals: 9 }, 8)).toBe("1.4981");
    expect(shownAmount("en", { raw: "2696179", decimals: 9 }, 8)).toBe("0.002696");
    expect(shownAmount("ru", { raw: "7056", decimals: 1 }, 6)).toBe("705,6");
  });
});

describe("the hint under the amount", () => {
  it("says what the account or the only wallet holds, otherwise how to type an amount", () => {
    expect(hintOf("en", USDC)).toEqual({
      key: "tx.avail",
      vars: { amount: "705.6", token: "USDC" },
    });
    expect(hintOf("en", { ...USDC, available: null })).toEqual({ key: "tx.amount.hint", vars: {} });
    expect(hintOf("en", undefined)).toEqual({ key: "tx.amount.hint", vars: {} });
  });
});

describe("how the typed amount is understood", () => {
  it("an exact deposit: from each wallet, the total, who is short and who has no address", () => {
    const lines = statusLines("en", "deposit", ETH, plan({ short: 2, noAddress: 1 }));
    expect(told(lines)).toEqual([
      ["ok", "tx.st.exact", { amount: "0.5", token: "ETH" }, null],
      ["ok", "tx.st.total", { total: "1.5", token: "ETH" }, null],
      ["warn", "tx.st.short", { token: "ETH" }, 2],
      ["warn", "tx.st.noaddr", {}, 1],
    ]);
  });

  it("a withdrawal words the amount for the recipients and never counts addresses", () => {
    const exact = statusLines("en", "withdraw", USDC, plan({ noAddress: 4 }));
    expect(told(exact).map((line) => line[1])).toEqual(["tx.st.exact.wd", "tx.st.total"]);
    const percent = plan({ kind: "percent", from: amount("40", 0) });
    expect(told(statusLines("en", "withdraw", USDC, percent))[0]).toEqual([
      "ok",
      "tx.st.percent.wd",
      { pct: "40", token: "USDC" },
      null,
    ]);
  });

  it("a range is about its total", () => {
    const range = plan({ kind: "range", from: amount("100", 0), to: amount("400", 0) });
    expect(told(statusLines("en", "withdraw", USDC, range))).toEqual([
      ["ok", "tx.st.range", { from: "100", to: "400", token: "USDC" }, null],
      ["ok", "tx.st.totalAbout", { total: "1.5", token: "USDC" }, null],
    ]);
    const percents = plan({ kind: "rangePercent", from: amount("10", 0), to: amount("30", 0) });
    expect(told(statusLines("en", "deposit", ETH, percents))[0]?.[1]).toBe("tx.st.rangePct");
  });

  it("the whole balance keeps the gas reserve of a native coin", () => {
    const all = plan({ kind: "all", from: null, reserve: amount("0.002", 3) });
    expect(told(statusLines("en", "deposit", ETH, all))[0]).toEqual([
      "ok",
      "tx.st.allReserve",
      { token: "ETH", reserve: "0.002" },
      null,
    ]);
    const token = plan({ kind: "all", from: null });
    expect(told(statusLines("en", "deposit", USDC, token))[0]?.[1]).toBe("tx.st.all");
  });

  it("more than the account has is said in place of «nobody can send»", () => {
    const over = plan({
      over: true,
      valid: false,
      total: amount("800", 0),
      available: amount("705.6", 1),
    });
    expect(told(statusLines("en", "withdraw", USDC, over))[2]).toEqual([
      "bad",
      "tx.st.over",
      { total: "800", available: "705.6", token: "USDC" },
      null,
    ]);
    const none = plan({ ready: 0, short: 3, valid: false, total: amount("0", 0) });
    expect(told(statusLines("en", "deposit", ETH, none))).toEqual([
      ["ok", "tx.st.exact", { amount: "0.5", token: "ETH" }, null],
      ["bad", "tx.st.none", {}, null],
    ]);
  });
});

describe("a text that is not an amount", () => {
  it("has its sentence of the catalog; any other refusal has none", () => {
    expect(amountErrorKey("AmountSyntax")).toBe("tx.err.syntax");
    expect(amountErrorKey("AmountMixed")).toBe("tx.err.mixed");
    expect(amountErrorKey("AmountOrder")).toBe("tx.err.order");
    expect(amountErrorKey("AmountPercent")).toBe("tx.err.percent");
    expect(amountErrorKey("AmountZero")).toBe("tx.err.zero");
    expect(amountErrorKey("AmountDecimals")).toBe("tx.err.decimals");
    expect(amountErrorKey("AmountEmpty")).toBeNull();
    expect(amountErrorKey("NoWithdrawRight")).toBeNull();
    expect(amountErrorKey(new Error("x"))).toBeNull();
  });
});
