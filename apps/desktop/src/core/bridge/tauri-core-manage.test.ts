import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

describe("assigning, deleting and showing the key of wallets in the real core (W05)", () => {
  it("sends the ids, the profile and the password to their commands", async () => {
    const shown = { id: 7, value: "fictional-hex", hideAfterMs: 30000 };
    const calls: { command: string; args: unknown }[] = [];
    mockIPC((command, args) => {
      calls.push({ command, args });
      return command === "reveal_wallet_key" ? shown : null;
    });
    const wallets = createTauriCore().wallets;
    await wallets.assign(["w1", "w2"], "p1");
    await wallets.assign(["w1"], null);
    await wallets.remove(["w3"]);
    expect(await wallets.revealKey("w1", "fictional-pass-1234")).toEqual(shown);
    expect(calls).toEqual([
      {
        command: "assign_wallets",
        args: { request: { walletIds: ["w1", "w2"], profileId: "p1" } },
      },
      { command: "assign_wallets", args: { request: { walletIds: ["w1"], profileId: null } } },
      { command: "delete_wallets", args: { walletIds: ["w3"] } },
      {
        command: "reveal_wallet_key",
        args: { walletId: "w1", password: "fictional-pass-1234" },
      },
    ]);
  });

  it("refuses with the error name of the core", async () => {
    mockIPC(() => {
      throw "ProfileChainTaken";
    });
    await expect(createTauriCore().wallets.assign(["w1"], "p1")).rejects.toBe("ProfileChainTaken");
  });

  it("passes on which revealed secret must be hidden, until the listener is dropped", async () => {
    mockIPC(() => null, { shouldMockEvents: true });
    const seen: number[] = [];
    const stop = createTauriCore().wallets.onRevealExpired((id) => seen.push(id));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await emit("reveal-expired", { id: 7 });
    await vi.waitFor(() => expect(seen).toEqual([7]));
    stop();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await emit("reveal-expired", { id: 8 });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(seen).toEqual([7]);
  });
});
