import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

const REQUEST = {
  exchange: "okx",
  label: "Main",
  apiKey: "fictional-api-key-0001",
  // check:secrets-allow: a fictional connect request
  apiSecret: "fictional-exchange-secret-0001",
  passphrase: "fictional-passphrase-01",
};

function recorded(answer: (command: string) => unknown) {
  const calls: { command: string; args: unknown }[] = [];
  mockIPC((command, args) => {
    calls.push({ command, args });
    return answer(command);
  });
  return calls;
}

describe("the exchanges of the real core (E02)", () => {
  it("reads the list", async () => {
    const list = { rows: [], walletCount: 3 };
    const calls = recorded(() => list);
    expect(await createTauriCore().exchanges.list()).toEqual(list);
    expect(calls).toEqual([{ command: "list_exchanges", args: {} }]);
  });

  it("sends the connect request as it is and gives back the rights", async () => {
    const connected = { id: "a1", rights: { read: true, spot: null, withdraw: null } };
    const calls = recorded(() => connected);
    expect(await createTauriCore().exchanges.connect(REQUEST)).toEqual(connected);
    expect(calls).toEqual([{ command: "connect_exchange", args: { request: REQUEST } }]);
  });

  it("forgets an account and disconnects an exchange", async () => {
    const calls = recorded(() => null);
    const core = createTauriCore().exchanges;
    await core.forget("a1");
    await core.disconnect("binance");
    expect(calls).toEqual([
      { command: "forget_exchange_account", args: { id: "a1" } },
      { command: "disconnect_exchange", args: { exchange: "binance" } },
    ]);
  });

  it("reads the balances of an account and refreshes one exchange or all (E04)", async () => {
    const balances = { rows: [], updatedAt: null };
    const calls = recorded((command) =>
      command === "exchange_balances" ? balances : { written: 1, failed: [] },
    );
    const core = createTauriCore().exchanges;
    expect(await core.balances("a1")).toEqual(balances);
    await core.refresh("binance");
    await core.refresh(null);
    expect(calls).toEqual([
      { command: "exchange_balances", args: { accountId: "a1" } },
      { command: "refresh_exchange_balances", args: { exchange: "binance" } },
      { command: "refresh_exchange_balances", args: { exchange: null } },
    ]);
  });

  it("refuses with the error of the core", async () => {
    mockIPC(() => {
      throw "Duplicate";
    });
    await expect(createTauriCore().exchanges.connect(REQUEST)).rejects.toBe("Duplicate");
  });
});
