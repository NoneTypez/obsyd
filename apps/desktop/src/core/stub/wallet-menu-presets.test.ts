import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import states from "./states.json";
import { walletsPreset } from "./stub-wallets";

// The 18 reference states of W09 (`wallets[overlay=wallet-menu|transfer]`), opened by their own queries.
const preset = (name: string) => {
  const state = states.find((entry) => entry.name === name);
  if (!state) throw new Error(`no reference state ${name}`);
  return walletsPreset(parseDevParams(state.query));
};

describe("the reference menus of the wallets screen (W09)", () => {
  it("a row alone: its menu, nothing selected", () => {
    const found = preset("wallets-single__normal-wallet-menu");
    expect(found?.selected).toEqual([]);
    expect(found?.menu).toEqual({ target: "w3", ids: ["w3"] });
  });

  it("a row of the selection: the menu acts on the three selected wallets", () => {
    const found = preset("wallets-multi__selected-wallet-menu");
    expect(found?.selected).toEqual(["w0", "w1", "w2"]);
    expect(found?.menu).toEqual({ target: "w1", ids: ["w0", "w1", "w2"] });
  });

  it("holds a submenu open", () => {
    expect(preset("wallets-multi-deposit__selected-wallet-menu")?.menu?.sub).toBe("deposit");
    expect(preset("wallets-multi-withdraw__selected-wallet-menu")?.menu?.sub).toBe("withdraw");
  });

  it("the selection bar: no row", () => {
    const menu = preset("wallets-bar__selected-wallet-menu")?.menu;
    expect(menu).toEqual({ ids: ["w0", "w1", "w2"] });
  });

  it("no menu and no transfer in any other state", () => {
    const found = walletsPreset(parseDevParams("?screen=wallets&state=selected"));
    expect(found?.menu).toBeUndefined();
    expect(found?.transfer).toBeUndefined();
    expect(found?.selected).toHaveLength(3);
  });
});

describe("the reference transfer dialogs of the wallets screen (W09)", () => {
  it("a deposit of the named wallets, with the token and the amount as typed", () => {
    const found = preset("wallets-binance-dep-range__normal-transfer");
    expect(found?.selected).toEqual(["w0", "w3", "w5", "w8"]);
    expect(found?.transfer).toEqual({
      direction: "deposit",
      exchange: "binance",
      walletIds: ["w0", "w3", "w5", "w8"],
      start: { token: "ETH", amount: "0.002 - 0.15" },
    });
  });

  it("a withdrawal", () => {
    const transfer = preset("wallets-binance-wd-over__normal-transfer")?.transfer;
    expect(transfer).toMatchObject({
      direction: "withdraw",
      start: { token: "USDC", amount: "40%" },
    });
  });

  it("every row of the long list", () => {
    const found = preset("wallets-binance-dep-many__many-transfer");
    expect(found?.selected).toHaveLength(1200);
    expect(found?.transfer?.walletIds).toHaveLength(1200);
    expect(found?.transfer?.start).toEqual({ token: "USDC", amount: "10% - 30%" });
  });

  it("all 18 states of the task open a menu or a dialog", () => {
    const ours = states.filter(
      (entry) =>
        entry.screen === "wallets" &&
        (entry.overlay === "wallet-menu" || entry.overlay === "transfer"),
    );
    expect(ours).toHaveLength(18);
    for (const state of ours) {
      const found = walletsPreset(parseDevParams(state.query));
      expect(found?.menu ?? found?.transfer, state.name).toBeDefined();
    }
  });
});
