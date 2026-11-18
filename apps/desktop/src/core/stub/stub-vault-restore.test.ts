import { describe, expect, it } from "vitest";
import type { VaultError } from "../bindings";
import {
  createStubVault,
  STUB_BACKUP_FILE,
  STUB_BACKUP_PASSWORD,
  STUB_BACKUP_REPORT,
} from "./stub-vault";

async function rejection(promise: Promise<unknown>): Promise<VaultError | "resolved"> {
  try {
    await promise;
    return "resolved";
  } catch (error) {
    return error as VaultError;
  }
}

describe("restoring a backup (stub)", () => {
  it("shows the file the core would pick, then restores it under its own password", async () => {
    const vault = createStubVault("Uninitialized");
    const percents: number[] = [];
    vault.onRestoreProgress((percent) => percents.push(percent));
    expect(await vault.pickBackupFile()).toEqual(STUB_BACKUP_FILE);
    expect(await vault.restoreBackup(STUB_BACKUP_PASSWORD)).toEqual(STUB_BACKUP_REPORT);
    expect(percents).toEqual([10, 55, 85, 100]);
    expect((await vault.status()).state).toBe("Unlocked");
    // the backup password is the master password; no recovery key exists
    await expect(vault.saveRecoveryKey()).rejects.toBe("NoRecoveryKey");
    await vault.lock();
    expect(await rejection(vault.recover("OBSYD-2222", "fictional-other-5678"))).toBe(
      "NoRecoveryKey",
    );
    expect(await rejection(vault.recover("", "fictional-other-5678"))).toBe("NoRecoveryKey");
    await vault.unlock(STUB_BACKUP_PASSWORD);
  });

  it("refuses a wrong password, keeps the file chosen and changes nothing", async () => {
    const vault = createStubVault("Uninitialized");
    await vault.pickBackupFile();
    expect(await rejection(vault.restoreBackup("harbor-lamp-41"))).toBe("WrongBackupPassword");
    expect((await vault.status()).state).toBe("Uninitialized");
    expect(await vault.restoreBackup(STUB_BACKUP_PASSWORD)).toEqual(STUB_BACKUP_REPORT);
  });

  it("needs a chosen file, a clean install and a password that follows the rules", async () => {
    const clean = createStubVault("Uninitialized");
    expect(await rejection(clean.restoreBackup(STUB_BACKUP_PASSWORD))).toBe("NotABackup");
    const existing = createStubVault("Locked");
    await existing.pickBackupFile();
    expect(await rejection(existing.restoreBackup(STUB_BACKUP_PASSWORD))).toBe(
      "AlreadyInitialized",
    );
    await clean.pickBackupFile();
    expect(await rejection(clean.restoreBackup("short1"))).toBe("PasswordTooShort");
  });

  it("stops telling the progress to a listener that was dropped", async () => {
    const vault = createStubVault("Uninitialized", { pickedBackup: true });
    const percents: number[] = [];
    const stop = vault.onRestoreProgress((percent) => percents.push(percent));
    stop();
    await vault.restoreBackup(STUB_BACKUP_PASSWORD);
    expect(percents).toEqual([]);
  });
});
