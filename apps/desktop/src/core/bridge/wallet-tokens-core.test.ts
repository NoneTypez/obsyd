import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

const CONTRACT = "0x4444444444444444444444444444444444444444";

describe("the found tokens of the panel in the real core (W11)", () => {
  it("hides, shows or gives back a token, and adds one by its contract", async () => {
    const calls: { command: string; args: unknown }[] = [];
    mockIPC((command, args) => {
      calls.push({ command, args });
      return command === "add_wallet_token" ? { name: "FICT" } : null;
    });
    const wallets = createTauriCore().wallets;
    await wallets.setTokenHidden("evm:1", CONTRACT, null);
    expect(await wallets.addToken("w1", "evm:56", CONTRACT)).toEqual({ name: "FICT" });
    expect(calls).toEqual([
      {
        command: "set_token_hidden",
        args: { request: { network: "evm:1", token: CONTRACT, hidden: null } },
      },
      {
        command: "add_wallet_token",
        args: { request: { walletId: "w1", network: "evm:56", contract: CONTRACT } },
      },
    ]);
  });

  it("offers the EVM networks of the settings screen, in the core's order", async () => {
    mockIPC(() => [
      { network: "evm:1", name: "Ethereum", mode: "public", keySet: false },
      { network: "bitcoin", name: "Bitcoin", mode: "public", keySet: false },
      { network: "evm:31337", name: "Fictional", ownChainId: 31337, mode: "own", keySet: false },
    ]);
    expect(await createTauriCore().wallets.tokenNetworks()).toEqual([
      { network: "evm:1", name: "Ethereum" },
      { network: "evm:31337", name: "Fictional" },
    ]);
  });
});
