import { describe, expect, it } from "vitest";
import { demoAddresses } from "../../../../core/stub/exchange-addresses-demo";
import { chooseWallet, networksFor, ready, startForm, toRequest } from "./address-form";

const LIST = demoAddresses("normal");

describe("the address dialog (E05)", () => {
  it("opens on a row with its binding and address", () => {
    const row = LIST.rows[3];
    if (!row) throw new Error("no row");
    expect(startForm(LIST, row)).toEqual({
      walletId: row.walletId,
      accountId: "a4",
      network: "ton",
      address: "UQDp…k7Rw",
      memo: "5092841",
    });
  });

  it("opens empty on the first wallet, the first sub-account and a network of that wallet", () => {
    const form = startForm(LIST);
    expect(form.walletId).toBe(LIST.wallets[0]?.id);
    expect(form.accountId).toBe("a1");
    expect(form.network).toBe("evm:42161");
    expect(ready(form)).toBe(false);
  });

  it("offers only the networks of the wallet's family and keeps a network that still fits", () => {
    const sol = LIST.wallets.find((w) => w.chain === "solana");
    if (!sol) throw new Error("no wallet");
    expect(networksFor(LIST, sol.id).map((n) => n.key)).toEqual(["solana"]);
    const moved = chooseWallet(startForm(LIST), LIST, sol.id);
    expect(moved.network).toBe("solana");
  });

  it("sends a trimmed address and no empty memo", () => {
    const form = { ...startForm(LIST), address: " 0xfictional ", memo: "  " };
    expect(ready(form)).toBe(true);
    expect(toRequest(form)).toMatchObject({ address: "0xfictional", memo: null });
  });
});
