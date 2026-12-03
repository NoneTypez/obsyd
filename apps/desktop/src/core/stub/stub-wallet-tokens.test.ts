import { describe, expect, it } from "vitest";
import { createStubTokens, demoTokensPanel, tokensPreset } from "./stub-wallet-tokens";

const AIRX = "0x1111111111111111111111111111111111111111";

describe("the found tokens of the stub panel (W11)", () => {
  it("adds a found token and two hidden ones to the reference panel", () => {
    const panel = demoTokensPanel();
    expect(panel.tokens.map((row) => row.asset)).toEqual(["ETH", "USDC", "ARB", "OP", "AIRX"]);
    expect(panel.hidden.map((row) => [row.asset, row.byYou])).toEqual([
      ["BONUSDROP", false],
      ["LOOT", true],
    ]);
  });

  it("moves a token between the table and the hidden list as the core's choice would", async () => {
    const stub = createStubTokens(true);
    await stub.setTokenHidden("evm:1", AIRX, true);
    expect(stub.panel().tokens.some((row) => row.asset === "AIRX")).toBe(false);
    expect(stub.panel().hidden.at(-1)).toMatchObject({ asset: "AIRX", byYou: true });
    await stub.setTokenHidden("evm:1", AIRX, false);
    expect(stub.panel().tokens.at(-1)?.found).toEqual({ token: AIRX, shownByYou: true });
  });

  it("refuses a listed contract and names any other FICT", async () => {
    const stub = createStubTokens(false);
    await expect(
      stub.addToken("w0", "evm:56", "0x55d398326f99059fF775485246999027B3197955"),
    ).rejects.toBe("TokenListed");
    await expect(stub.addToken("w0", "evm:56", `0x${"4".repeat(40)}`)).resolves.toEqual({
      name: "FICT",
    });
  });

  it("opens the five states of the tokens tab", () => {
    expect(tokensPreset("wallet-panel-hidden")).toEqual({ open: "hidden" });
    expect(tokensPreset("wallet-panel-token-menu")).toEqual({ open: "menu" });
    expect(tokensPreset("wallet-panel-add-error")).toMatchObject({
      add: { network: "evm:56", phase: { kind: "refused", error: "NotAToken" } },
    });
    expect(tokensPreset("wallet-panel")).toBeUndefined();
  });
});
