import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

const REQUEST = {
  walletId: "w1",
  network: "evm:1",
  asset: "ETH",
  to: "0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8",
  amount: "0.40",
};

describe("a single transfer in the real core (W07)", () => {
  it("asks quote_transfer and send_transfer with the request and gives back their answers", async () => {
    const calls: { command: string; args: unknown }[] = [];
    const quote = {
      fee: { raw: "1", decimals: 18 },
      feeUsd: { raw: "1", decimals: 2 },
      symbol: "ETH",
      total: null,
    };
    mockIPC((command, args) => {
      calls.push({ command, args });
      return command === "quote_transfer" ? quote : { hash: `0x${"1".repeat(64)}` };
    });
    const core = createTauriCore();
    expect(await core.transfer.quote(REQUEST)).toEqual(quote);
    expect(await core.transfer.send(REQUEST)).toEqual({ hash: `0x${"1".repeat(64)}` });
    expect(calls).toEqual([
      { command: "quote_transfer", args: { request: REQUEST } },
      { command: "send_transfer", args: { request: REQUEST } },
    ]);
  });

  it("refuses with the error of the core", async () => {
    mockIPC(() => {
      throw "Refused";
    });
    await expect(createTauriCore().transfer.send(REQUEST)).rejects.toBe("Refused");
  });
});
