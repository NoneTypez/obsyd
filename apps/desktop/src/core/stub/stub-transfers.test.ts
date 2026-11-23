import { describe, expect, it } from "vitest";
import type { TransferPlanRequest, TransferScope } from "../transfers-service";
import { createStubTransfers } from "./stub-transfers";

const service = createStubTransfers();
const scope = (direction: TransferScope["direction"], change: Partial<TransferScope> = {}) => ({
  direction,
  exchange: "binance",
  walletIds: null,
  accountId: null,
  ...change,
});
const plan = (direction: TransferScope["direction"], token: string, amount: string) =>
  service.plan({ ...scope(direction), token, amount, roll: 1 } satisfies TransferPlanRequest);

describe("the stub transfers: the two states of the reference card (E06)", () => {
  it("a deposit to Binance: seven wallets, ETH first, no account", async () => {
    const options = await service.options(scope("deposit"));
    expect(options.wallets).toBe(7);
    expect(options.walletLabel).toBeNull();
    expect(options.tokens[0]).toMatchObject({ asset: "ETH", decimals: 8, available: null });
    expect(options.exchanges.map((e) => e.name)).toEqual([
      ...["Binance", "Bybit", "KuCoin", "Gate", "MEXC", "OKX"],
    ]);
    expect(options.accountId).toBeNull();
  });

  it("a withdrawal from Binance: the main account, USDC first, 705.6 of it free", async () => {
    const options = await service.options(scope("withdraw"));
    expect(options.accountId).toBe("a0");
    expect(options.accounts[0]).toMatchObject({ label: "Main account", main: true });
    expect(options.tokens[0]).toMatchObject({ asset: "USDC", decimals: 6 });
    // 705.601605: the dialog shows two digits of an amount above 100, «705.6», as the reference does.
    expect(options.tokens[0]?.available).toEqual({ raw: "705601605", decimals: 6 });
    expect(options.withdrawRight).toBeNull();
    expect(options.exchanges.map((e) => e.id)).not.toContain("okx");
  });

  it("an account the person chose tells whether its key may withdraw", async () => {
    const sub = await service.options(scope("withdraw", { accountId: "a2" }));
    expect(sub.withdrawRight).toBe(false);
    await expect(
      service.plan({
        ...scope("withdraw", { accountId: "a2" }),
        token: "USDC",
        amount: "1",
        roll: 1,
      }),
    ).rejects.toBe("NoWithdrawRight");
  });

  it("one chosen wallet is named and shows what it holds", async () => {
    const options = await service.options(scope("deposit", { walletIds: ["w1"] }));
    expect(options.wallets).toBe(1);
    expect(options.walletLabel).not.toBeNull();
    expect(options.tokens[0]?.available).not.toBeNull();
  });
});

describe("the stub transfers: the wallets of the addresses tab", () => {
  it("knows the wallets of the selected address rows by their ids", async () => {
    const { demoAddresses } = await import("./exchange-addresses-demo");
    const ids = demoAddresses("normal")
      .rows.slice(0, 3)
      .map((row) => row.walletId);
    const options = await service.options(scope("deposit", { walletIds: ids }));
    expect(options.wallets).toBe(new Set(ids).size);
  });
});

describe("the stub transfers: the smart amount", () => {
  it("counts who takes part and totals what they send", async () => {
    const exact = await plan("withdraw", "USDC", "50");
    expect(exact).toMatchObject({ kind: "exact", ready: 7, short: 0, over: false, valid: true });
    expect(exact.total).toEqual({ raw: "350", decimals: 0 });
    const over = await plan("withdraw", "USDC", "40%");
    expect(over).toMatchObject({ kind: "percent", over: true, valid: false });
    const all = await plan("deposit", "ETH", "all");
    expect(all.kind).toBe("all");
    expect(all.reserve).toEqual({ raw: "2", decimals: 3 });
    expect(all.from).toBeNull();
  });

  it("refuses a text that is not an amount with the core's word", async () => {
    await expect(plan("deposit", "ETH", "abc")).rejects.toBe("AmountSyntax");
    await expect(plan("deposit", "ETH", "5 - 5")).rejects.toBe("AmountOrder");
    await expect(plan("deposit", "DOGE", "1")).rejects.toBe("UnknownToken");
  });
});
