import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

function recorded(answer: (command: string) => unknown) {
  const calls: { command: string; args: unknown }[] = [];
  mockIPC((command, args) => {
    calls.push({ command, args });
    return answer(command);
  });
  return calls;
}

const REQUEST = {
  walletId: "w1",
  accountId: "a1",
  network: "evm:42161",
  address: "0xfictional",
  memo: null,
};

describe("the deposit addresses of the real core (E05)", () => {
  it("lists, sets and clears by exchange", async () => {
    const calls = recorded((command) => (command === "clear_deposit_addresses" ? 2 : "d1"));
    const core = createTauriCore().deposits;
    await core.list("binance");
    expect(await core.set("binance", REQUEST)).toBe("d1");
    expect(await core.clear("binance", ["d1", "d2"])).toBe(2);
    expect(calls).toEqual([
      { command: "list_deposit_addresses", args: { exchange: "binance" } },
      { command: "set_deposit_address", args: { exchange: "binance", request: REQUEST } },
      { command: "clear_deposit_addresses", args: { exchange: "binance", ids: ["d1", "d2"] } },
    ]);
  });

  it("asks the core to choose and read the CSV file and to pull: no path goes in", async () => {
    const calls = recorded(() => null);
    const core = createTauriCore().deposits;
    await core.pickFile();
    await core.importFile("okx");
    await core.cancelImport();
    await core.forgetFile();
    await core.pull("okx");
    expect(calls.map((c) => c.command)).toEqual([
      "pick_address_file",
      "import_address_file",
      "cancel_address_import",
      "forget_address_file",
      "pull_deposit_addresses",
    ]);
    expect(calls[1]?.args).toEqual({ exchange: "okx" });
  });
});
