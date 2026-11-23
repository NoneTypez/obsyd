import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

const ORDER = {
  accountId: "a1",
  base: "ARB",
  side: "sell" as const,
  kind: "market" as const,
  amount: "1000",
  price: null,
};
const SALE = {
  exchange: "binance",
  items: [{ asset: "ARB", mode: "all" as const, quantity: null }],
};

describe("the spot tab of the real core (E07)", () => {
  it("maps every call to its command with the same arguments", async () => {
    const calls: { command: string; args: unknown }[] = [];
    mockIPC((command, args) => {
      calls.push({ command, args });
      return null;
    });
    const core = createTauriCore().spot;
    await core.assets("binance");
    await core.quote(ORDER);
    await core.place(ORDER);
    await core.preview(SALE);
    await core.sell(SALE, 5);
    await core.retry(1);
    await core.stop();
    expect(calls).toEqual([
      { command: "spot_assets", args: { exchange: "binance" } },
      { command: "quote_order", args: { request: ORDER } },
      { command: "place_order", args: { request: ORDER } },
      { command: "preview_sale", args: { request: SALE } },
      { command: "run_sale", args: { request: SALE, typed: 5 } },
      { command: "retry_sale", args: { typed: 1 } },
      { command: "stop_sale", args: {} },
    ]);
  });
});
