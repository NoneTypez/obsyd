import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { coreKind, createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

/** Records every command the interface sends and answers with what the test gives. */
function recordCalls(answer: (command: string) => unknown) {
  const calls: { command: string; args: unknown }[] = [];
  mockIPC((command, args) => {
    calls.push({ command, args });
    return answer(command);
  });
  return calls;
}

describe("the real core in the window", () => {
  it("reads the data sources and asks them again through their commands (X02)", async () => {
    const status = { connection: "partial", networks: [], exchanges: [], lastOk: null };
    const calls = recordCalls((command) => (command === "net_status" ? status : null));
    const net = createTauriCore().net;
    expect(await net.status()).toEqual(status);
    expect(await net.check()).toBeNull();
    expect(calls.map((call) => call.command)).toEqual(["net_status", "check_sources"]);
  });

  it("passes every change of the data sources on, until the listener is dropped", async () => {
    mockIPC(() => null, { shouldMockEvents: true });
    const off = { connection: "off", networks: [], exchanges: [], lastOk: null };
    const seen: unknown[] = [];
    const stop = createTauriCore().net.onChange((status) => seen.push(status));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await emit("net-status-changed", { status: off });
    await vi.waitFor(() => expect(seen).toEqual([off]));
    stop();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await emit("net-status-changed", { status: { ...off, connection: "ok" } });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(seen).toEqual([off]);
  });

  it("reads the wallet list and refreshes every EVM balance through their commands (W01)", async () => {
    const row = {
      id: "w1",
      chain: "evm",
      address: "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826",
      label: "",
      profile: null,
      usd: { raw: "246912", decimals: 2 },
      updatedAt: "2026-11-19T11:00:00Z",
    };
    const report = { written: 3, failed: ["BSC"] };
    const calls = recordCalls((command) => (command === "list_wallets" ? [row] : report));
    const wallets = createTauriCore().wallets;
    expect(await wallets.list()).toEqual([row]);
    expect(await wallets.refresh()).toEqual(report);
    expect(calls).toEqual([
      { command: "list_wallets", args: {} },
      { command: "refresh_evm_balances", args: { walletIds: null } },
    ]);
  });

  it("maps the vault contract onto the generated commands", async () => {
    const calls = recordCalls((command) =>
      command === "create_vault"
        ? { value: "OBSYD-2222" }
        : command === "save_recovery_key"
          ? "Saved"
          : null,
    );
    const vault = createTauriCore().vault;
    expect(await vault.createVault("fictional-pass-1234")).toEqual({ value: "OBSYD-2222" });
    expect(await vault.saveRecoveryKey()).toBe("Saved");
    await vault.forgetRecoveryKey();
    await vault.lock();
    expect(calls.map((call) => call.command)).toEqual([
      "create_vault",
      "save_recovery_key",
      "forget_recovery_key",
      "lock",
    ]);
    expect(calls[0]?.args).toEqual({ password: "fictional-pass-1234" });
    expect(calls[1]?.args).toEqual({});
  });

  it("signs in with the recovery key and resets the vault through their commands", async () => {
    const calls = recordCalls((command) =>
      command === "recover_vault" ? { value: "OBSYD-3333" } : null,
    );
    const vault = createTauriCore().vault;
    expect(await vault.recover("OBSYD-2222", "fictional-other-5678")).toEqual({
      value: "OBSYD-3333",
    });
    await vault.wipe();
    expect(calls.map((call) => call.command)).toEqual(["recover_vault", "wipe_vault"]);
    expect(calls[0]?.args).toEqual({ key: "OBSYD-2222", newPassword: "fictional-other-5678" });
    expect(calls[1]?.args).toEqual({});
  });

  it("picks a backup without a path and restores it with the password only", async () => {
    const info = { name: "obsyd-backup-2026-11-10", sizeKb: 842 };
    const report = { profiles: 52, wallets: 112, exchangeAccounts: 6 };
    const calls = recordCalls((command) =>
      command === "pick_backup_file" ? info : command === "restore_backup" ? report : null,
    );
    const vault = createTauriCore().vault;
    expect(await vault.pickBackupFile()).toEqual(info);
    expect(await vault.restoreBackup("fictional-backup-5678")).toEqual(report);
    expect(calls.map((call) => call.command)).toEqual(["pick_backup_file", "restore_backup"]);
    expect(calls[0]?.args).toEqual({});
    expect(calls[1]?.args).toEqual({ password: "fictional-backup-5678" });
  });

  it("passes the restore progress on as a bare number, until the listener is dropped", async () => {
    mockIPC(() => null, { shouldMockEvents: true });
    const seen: number[] = [];
    const stop = createTauriCore().vault.onRestoreProgress((percent) => seen.push(percent));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await emit("restore-progress", { percent: 55 });
    await vi.waitFor(() => expect(seen).toEqual([55]));
    stop();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await emit("restore-progress", { percent: 85 });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(seen).toEqual([55]);
  });

  it("passes the state events of the core on, until the listener is dropped", async () => {
    mockIPC(() => null, { shouldMockEvents: true });
    const seen: string[] = [];
    const stop = createTauriCore().vault.onStateChange((state) => seen.push(state));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await emit("vault-state-changed", { state: "Locked" });
    await vi.waitFor(() => expect(seen).toEqual(["Locked"]));
    stop();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await emit("vault-state-changed", { state: "Unlocked" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(seen).toEqual(["Locked"]);
  });

  it("maps the export contract onto the export commands, without a path", async () => {
    const place = { name: "obsyd-wallets-2026-11-13.csv", folder: false };
    const report = { name: place.name, files: 1, rows: 14, columns: 8, gatedColumns: 1 };
    const answers: Record<string, unknown> = {
      export_sets: [],
      export_preview: [],
      pick_export_place: place,
      export_data: report,
    };
    const calls = recordCalls((command) => answers[command] ?? null);
    const exp = createTauriCore().export;
    const request = { sets: [{ set: "wallets" as const, rows: ["w0"] }] };
    await exp.sets();
    await exp.preview(request);
    expect(await exp.pickPlace(["wallets"])).toEqual(place);
    expect(await exp.run(request, "fictional-pass-1234", "EXPORT")).toEqual(report);
    expect(calls.map((call) => call.command)).toEqual([
      "export_sets",
      "export_preview",
      "pick_export_place",
      "export_data",
    ]);
    expect(calls[1]?.args).toEqual({ request });
    expect(calls[2]?.args).toEqual({ sets: ["wallets"] });
    expect(calls[3]?.args).toEqual({ request, password: "fictional-pass-1234", word: "EXPORT" });
    expect(exp.fileDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("passes a refusal of the core through as the error name", async () => {
    mockIPC(() => {
      throw "PasswordTooShort";
    });
    await expect(createTauriCore().vault.createVault("short1")).rejects.toBe("PasswordTooShort");
  });
});

describe("which core the interface uses", () => {
  it("takes the real core inside the window, even in a development build", () => {
    expect(coreKind({ inWindow: true, dev: true, stubMode: false })).toBe("tauri");
    expect(coreKind({ inWindow: true, dev: false, stubMode: false })).toBe("tauri");
  });

  it("takes the stub core in a browser during development and in the stub build", () => {
    expect(coreKind({ inWindow: false, dev: true, stubMode: false })).toBe("stub");
    expect(coreKind({ inWindow: false, dev: false, stubMode: true })).toBe("stub");
  });

  it("takes none in a production build outside the window", () => {
    expect(coreKind({ inWindow: false, dev: false, stubMode: false })).toBe("none");
  });
});

describe("the profiles of the real core (P01)", () => {
  it("reads the profiles and changes groups through their commands (P01)", async () => {
    const counts = { groups: [{ id: "g1", name: "Main farm", count: 0 }], ungrouped: 0, total: 0 };
    const answers: Record<string, unknown> = {
      list_profiles: [],
      list_profile_groups: counts,
      create_profile_group: "g2",
    };
    const calls = recordCalls((command) => answers[command] ?? null);
    const profiles = createTauriCore().profiles;
    expect(await profiles.list()).toEqual([]);
    expect(await profiles.groups()).toEqual(counts);
    expect(await profiles.createGroup("Cold storage")).toBe("g2");
    expect(await profiles.renameGroup("g2", "Cold")).toBeNull();
    expect(await profiles.deleteGroup("g2")).toBeNull();
    expect(calls).toEqual([
      { command: "list_profiles", args: {} },
      { command: "list_profile_groups", args: {} },
      { command: "create_profile_group", args: { name: "Cold storage" } },
      { command: "rename_profile_group", args: { id: "g2", name: "Cold" } },
      { command: "delete_profile_group", args: { id: "g2" } },
    ]);
  });
});

describe("the wallet panel of the real core (W02)", () => {
  it("reads one wallet's panel and refreshes its balances, then its history (W02)", async () => {
    const panel = { tokens: [], history: [] };
    const calls = recordCalls((command) =>
      command === "wallet_panel" ? panel : { written: 1, failed: [] },
    );
    const wallets = createTauriCore().wallets;
    expect(await wallets.panel("w1")).toEqual(panel);
    await wallets.refreshWallet("w1");
    expect(calls).toEqual([
      { command: "wallet_panel", args: { walletId: "w1" } },
      { command: "refresh_evm_balances", args: { walletIds: ["w1"] } },
      { command: "refresh_evm_history", args: { walletIds: ["w1"] } },
    ]);
  });
});

describe("the wallet generation of the real core (W03)", () => {
  it("lists the networks, generates a batch and cancels it through their commands", async () => {
    const report = { created: [{ chain: "evm", count: 10 }] };
    const calls = recordCalls((command) =>
      command === "list_generation_networks"
        ? ["evm"]
        : command === "generate_wallets"
          ? report
          : null,
    );
    const wallets = createTauriCore().wallets;
    expect(await wallets.networks()).toEqual(["evm"]);
    expect(await wallets.generate({ chains: ["evm"], count: 10 })).toEqual(report);
    await wallets.cancelGenerate();
    expect(calls).toEqual([
      { command: "list_generation_networks", args: {} },
      { command: "generate_wallets", args: { request: { chains: ["evm"], count: 10 } } },
      { command: "cancel_generation", args: {} },
    ]);
  });

  it("passes the progress on as counts, until the listener is dropped", async () => {
    mockIPC(() => null, { shouldMockEvents: true });
    const seen: [number, number][] = [];
    const stop = createTauriCore().wallets.onGenerateProgress((done, total) =>
      seen.push([done, total]),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    await emit("generation-progress", { done: 38, total: 60 });
    await vi.waitFor(() => expect(seen).toEqual([[38, 60]]));
    stop();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await emit("generation-progress", { done: 60, total: 60 });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(seen).toEqual([[38, 60]]);
  });
});
