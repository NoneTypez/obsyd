import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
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
