import { describe, expect, it } from "vitest";
import type { VaultError, VaultState } from "../bindings";
import {
  createStubVault,
  STUB_NEW_RECOVERY_KEY,
  STUB_PASSWORD,
  STUB_RECOVERY_KEY,
} from "./stub-vault";

const NEW_PASSWORD = "fictional-other-5678";

async function rejection(promise: Promise<unknown>): Promise<VaultError | "resolved"> {
  try {
    await promise;
    return "resolved";
  } catch (error) {
    return error as VaultError;
  }
}

describe("signing in with the recovery key (stub)", () => {
  it("opens a locked vault with the key and a new password, and hands out a new key", async () => {
    const vault = createStubVault("Locked");
    expect(await vault.recover(STUB_RECOVERY_KEY, NEW_PASSWORD)).toEqual({
      value: STUB_NEW_RECOVERY_KEY,
    });
    expect((await vault.status()).state).toBe("Unlocked");
    expect(await vault.saveRecoveryKey()).toBe("Saved");
    await vault.lock();
    expect(await rejection(vault.unlock(STUB_PASSWORD))).toBe("WrongPassword");
    await vault.unlock(NEW_PASSWORD);
    expect((await vault.status()).state).toBe("Unlocked");
  });

  it("refuses every wrong key in one way and changes nothing", async () => {
    const vault = createStubVault("Locked");
    for (const typed of ["", "OBSYD-2222", `${STUB_RECOVERY_KEY}9`, "x".repeat(300)]) {
      expect(await rejection(vault.recover(typed, NEW_PASSWORD))).toBe("WrongRecoveryKey");
    }
    expect((await vault.status()).state).toBe("Locked");
    await vault.unlock(STUB_PASSWORD);
  });

  it("takes the key as typed: case, spaces and dashes do not matter", async () => {
    const vault = createStubVault("Locked");
    const typed = STUB_RECOVERY_KEY.replaceAll("-", " ").toLowerCase();
    expect(await vault.recover(typed, NEW_PASSWORD)).toEqual({ value: STUB_NEW_RECOVERY_KEY });
  });

  it("applies the password rules and needs a locked vault", async () => {
    expect(await rejection(createStubVault("Locked").recover(STUB_RECOVERY_KEY, "short1"))).toBe(
      "PasswordTooShort",
    );
    expect(
      await rejection(createStubVault("Unlocked").recover(STUB_RECOVERY_KEY, NEW_PASSWORD)),
    ).toBe("AlreadyUnlocked");
    expect(
      await rejection(createStubVault("Uninitialized").recover(STUB_RECOVERY_KEY, NEW_PASSWORD)),
    ).toBe("NotInitialized");
  });
});

describe("resetting the vault (stub)", () => {
  it("returns a locked vault to the first run, where a new one can be made", async () => {
    const vault = createStubVault("Locked");
    await vault.wipe();
    expect((await vault.status()).state).toBe("Uninitialized");
    expect(await rejection(vault.unlock(STUB_PASSWORD))).toBe("NotInitialized");
    await vault.createVault(NEW_PASSWORD);
    expect((await vault.status()).state).toBe("Unlocked");
  });

  it("refuses an open vault and does not mind a vault that is not there", async () => {
    expect(await rejection(createStubVault("Unlocked").wipe())).toBe("AlreadyUnlocked");
    expect(await rejection(createStubVault("Uninitialized").wipe())).toBe("resolved");
  });
});

describe("state changes (stub)", () => {
  it("tells every change of the state once, and stops after unsubscribing", async () => {
    const vault = createStubVault("Uninitialized");
    const seen: VaultState[] = [];
    const stop = vault.onStateChange((state) => seen.push(state));
    await vault.createVault(STUB_PASSWORD);
    await vault.lock();
    await vault.unlock(STUB_PASSWORD);
    await vault.lock();
    await vault.recover(STUB_RECOVERY_KEY, NEW_PASSWORD);
    await vault.lock();
    await vault.wipe();
    expect(seen).toEqual([
      "Unlocked",
      "Locked",
      "Unlocked",
      "Locked",
      "Unlocked",
      "Locked",
      "Uninitialized",
    ]);
    stop();
    await vault.createVault(STUB_PASSWORD);
    expect(seen).toHaveLength(7);
  });

  it("does not repeat a state the vault is already in", async () => {
    const vault = createStubVault("Locked");
    const seen: VaultState[] = [];
    vault.onStateChange((state) => seen.push(state));
    await vault.lock();
    expect(seen).toEqual([]);
  });
});
