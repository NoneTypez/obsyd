import { commands, events } from "../bindings";
import type { VaultService } from "../services";

/** The vault of the Rust core: access (A01–A03), the session, and the master password and recovery key (S04), the backup of the settings (S05). */
export function vaultCore(): VaultService {
  return {
    status: () => commands.vaultStatus(),
    createVault: (password) => commands.createVault(password),
    saveRecoveryKey: () => commands.saveRecoveryKey(),
    forgetRecoveryKey: () => commands.forgetRecoveryKey(),
    unlock: (password) => commands.unlock(password),
    recover: (key, newPassword) => commands.recoverVault(key, newPassword),
    wipe: () => commands.wipeVault(),
    pickBackupFile: () => commands.pickBackupFile(),
    restoreBackup: (password) => commands.restoreBackup(password),
    onRestoreProgress: (listener) => {
      const listening = events.restoreProgress.listen((event) => listener(event.payload.percent));
      return () => {
        void listening.then((stop) => stop());
      };
    },
    onStateChange: (listener) => {
      const listening = events.vaultStateChanged.listen((event) => listener(event.payload.state));
      return () => {
        void listening.then((stop) => stop());
      };
    },
    lock: () => commands.lock(),
    touchActivity: () => commands.touchActivity(),
    setAutoLockMinutes: (minutes) => commands.setAutoLockMinutes(minutes),
    changePassword: (current, next) => commands.changePassword(current, next),
    issueRecoveryKey: (password) => commands.issueRecoveryKey(password),
    revealSecret: (id, password) => commands.revealSecret(id, password),
    exportBackup: (password) => commands.exportBackupFile(password),
    replaceFromBackup: (password, word) => commands.replaceFromBackup(password, word),
  };
}
