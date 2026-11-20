import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

describe("the key file import of the real core (W04)", () => {
  it("picks, imports, cancels, deletes and forgets the file through commands that carry nothing", async () => {
    const info = { name: "keys.txt", lines: 3 };
    const summary = { accepted: 2, refused: [{ line: 3, reason: "Format" }] };
    const calls: { command: string; args: unknown }[] = [];
    mockIPC((command, args) => {
      calls.push({ command, args });
      if (command === "pick_key_file") return info;
      if (command === "import_key_file") return summary;
      return null;
    });
    const wallets = createTauriCore().wallets;
    expect(await wallets.pickKeyFile()).toEqual(info);
    expect(await wallets.importKeys()).toEqual(summary);
    await wallets.cancelImport();
    await wallets.deleteKeyFile();
    await wallets.forgetKeyFile();
    expect(calls).toEqual([
      { command: "pick_key_file", args: {} },
      { command: "import_key_file", args: {} },
      { command: "cancel_import", args: {} },
      { command: "delete_key_file", args: {} },
      { command: "forget_key_file", args: {} },
    ]);
  });

  it("refuses with the error name of the core", async () => {
    mockIPC(() => {
      throw "FileUnreadable";
    });
    await expect(createTauriCore().wallets.pickKeyFile()).rejects.toBe("FileUnreadable");
  });

  it("passes the progress on as counts, until the listener is dropped", async () => {
    mockIPC(() => null, { shouldMockEvents: true });
    const seen: [number, number][] = [];
    const stop = createTauriCore().wallets.onImportProgress((done, total) =>
      seen.push([done, total]),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    await emit("import-progress", { done: 46, total: 101 });
    await vi.waitFor(() => expect(seen).toEqual([[46, 101]]));
    stop();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await emit("import-progress", { done: 101, total: 101 });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(seen).toEqual([[46, 101]]);
  });
});
