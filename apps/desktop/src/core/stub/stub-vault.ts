import type {
  BackupError,
  BackupFileInfo,
  BackupSaved,
  RestoreReport,
  RevealedSecret,
  VaultError,
  VaultState,
  VaultStatus,
} from "../bindings";
import type { VaultService } from "../services";

/** Only fictional values: the stub core has no real vault and no real secret. */
export const STUB_PASSWORD = "fictional-pass-1234";
export const STUB_SECRET_ID = 1;
export const STUB_SECRET_VALUE = "fictional-secret-0001";
/** The key the reference shows after signing in with the old one (prototype data.js): fictional, opens nothing. */
export const STUB_NEW_RECOVERY_KEY = "OBSYD-4NHB-R2XQ-9WDC-T7KM-E5VZ-PJ3A-8GYF";
/** The demo key of the reference screen (prototype data.js): fictional, opens nothing. */
export const STUB_RECOVERY_KEY = "OBSYD-K7MQ-X94H-D3VR-8TN5-WZPC-6EAB-JY2F";

/** The backup of the reference restore screen (prototype data.js): fictional, opens nothing real. */
export const STUB_BACKUP_FILE: BackupFileInfo = { name: "obsyd-backup-2026-11-10", sizeKb: 842 };
export const STUB_BACKUP_REPORT: RestoreReport = {
  profiles: 52,
  wallets: 112,
  exchangeAccounts: 6,
};
/** The reference types a wrong one (`harbor-lamp-41`); this one opens the demo backup. */
export const STUB_BACKUP_PASSWORD = "harbor-lamp-42-silent";
/** The steps the Rust core reports while it restores (ADR 0032): the file is read, then the rest follows. */
const RESTORE_FILE_READ = 10;
const RESTORE_AFTER_KEY = [55, 85, 100];

const MIN_AUTO_LOCK = 5;
const MAX_AUTO_LOCK = 120;
const REVEAL_VISIBLE_MS = 20_000;

function refuse(error: VaultError): Promise<never> {
  return Promise.reject(error);
}

/** The rules of the reference sign-up screen, as the Rust core applies them. */
function passwordProblem(password: string): VaultError | undefined {
  if ([...password].length < 12) return "PasswordTooShort";
  if (!(/\p{L}/u.test(password) && /\p{N}/u.test(password))) return "PasswordNeedsLettersAndDigits";
  return undefined;
}

/** The key as the core reads it: case, spaces, dashes and the `OBSYD` prefix do not matter. */
function normalizedKey(text: string): string {
  return text
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/^OBSYD/, "");
}

/** `holdsRecoveryKey`: start in the middle of the key step, as on the reference `recovery-key` screen. */
export interface StubVaultOptions {
  holdsRecoveryKey?: boolean;
  /** Start with the demo backup already chosen, as the reference restore screens are after «Choose file…». */
  pickedBackup?: boolean;
}

/** What the stub vault remembers; the call groups below share it. */
interface StubState {
  state: VaultState;
  password: string;
  recoveryKey: string;
  holdsKey: boolean;
  pickedBackup: boolean;
  autoLockMinutes: number;
  listeners: Set<(state: VaultState) => void>;
  progressListeners: Set<(percent: number) => void>;
}

/** Changes the state and tells the listeners, once per real change. */
function become(vault: StubState, next: VaultState): void {
  if (next === vault.state) return;
  vault.state = next;
  for (const listener of [...vault.listeners]) listener(next);
}

type Entry = Pick<VaultService, "createVault" | "recover" | "wipe" | "unlock" | "lock">;

/** The ways in and out: creating, signing in with a password or a key, locking and resetting. */
function entryCalls(vault: StubState): Entry {
  return {
    createVault: async (chosen) => {
      if (vault.state !== "Uninitialized") return refuse("AlreadyInitialized");
      const problem = passwordProblem(chosen);
      if (problem) return refuse(problem);
      Object.assign(vault, { password: chosen, recoveryKey: STUB_RECOVERY_KEY, holdsKey: true });
      become(vault, "Unlocked");
      return { value: STUB_RECOVERY_KEY };
    },
    recover: async (typed, newPassword) => {
      if (vault.state === "Uninitialized") return refuse("NotInitialized");
      if (vault.state === "Unlocked") return refuse("AlreadyUnlocked");
      const problem = passwordProblem(newPassword);
      if (problem) return refuse(problem);
      // A restored vault has no key (Q32): nothing a person types opens it, not even nothing.
      if (vault.recoveryKey === "") return refuse("NoRecoveryKey");
      if (normalizedKey(typed) !== normalizedKey(vault.recoveryKey)) {
        return refuse("WrongRecoveryKey");
      }
      Object.assign(vault, {
        password: newPassword,
        recoveryKey: STUB_NEW_RECOVERY_KEY,
        holdsKey: true,
      });
      become(vault, "Unlocked");
      return { value: STUB_NEW_RECOVERY_KEY };
    },
    wipe: async () => {
      if (vault.state === "Unlocked") return refuse("AlreadyUnlocked");
      vault.holdsKey = false;
      become(vault, "Uninitialized");
      return null;
    },
    unlock: async (typed) => {
      if (vault.state === "Uninitialized") return refuse("NotInitialized");
      if (vault.state === "Unlocked") return refuse("AlreadyUnlocked");
      if (typed !== vault.password) return refuse("WrongPassword");
      become(vault, "Unlocked");
      return null;
    },
    lock: async () => {
      vault.holdsKey = false;
      if (vault.state === "Unlocked") become(vault, "Locked");
      return null;
    },
  };
}

type Restore = Pick<VaultService, "pickBackupFile" | "restoreBackup" | "onRestoreProgress">;
type Backup = Pick<VaultService, "exportBackup" | "replaceFromBackup">;

/** The backup of the reference's settings (prototype `D.settings.backupExport`, `D.backup`): fictional names. */
export const STUB_EXPORTED: BackupSaved = { name: "obsyd-backup-2026-11-13", sizeKb: 842 };
const RESTORE_WORDS = ["REPLACE", "ЗАМЕНИТЬ"];

/** The settings' backup (S05): an export after the master password, a restore over the open vault. */
function backupCalls(vault: StubState): Backup {
  return {
    exportBackup: async (typed) => {
      if (vault.state !== "Unlocked") return refuseBackup("Locked");
      if (typed !== vault.password) return refuseBackup("WrongPassword");
      return STUB_EXPORTED;
    },
    replaceFromBackup: async (typed, word) => {
      if (vault.state !== "Unlocked") return refuseBackup("Locked");
      if (!RESTORE_WORDS.includes(word.trim())) return refuseBackup("WrongWord");
      if (!vault.pickedBackup || typed !== STUB_BACKUP_PASSWORD) return refuseBackup("WrongBackup");
      Object.assign(vault, { password: typed, recoveryKey: "", pickedBackup: false });
      return STUB_BACKUP_REPORT;
    },
  };
}

function refuseBackup(error: BackupError): Promise<never> {
  return Promise.reject(error);
}

/** Restoring from a backup (A03): the demo file, its own password, the steps of the real core. */
function restoreCalls(vault: StubState): Restore {
  return {
    pickBackupFile: async () => {
      vault.pickedBackup = true;
      return STUB_BACKUP_FILE;
    },
    restoreBackup: async (typed) => {
      if (!vault.pickedBackup) return refuse("NotABackup");
      if (vault.state !== "Uninitialized") return refuse("AlreadyInitialized");
      const problem = passwordProblem(typed);
      if (problem) return refuse(problem);
      tellProgress(vault, RESTORE_FILE_READ);
      if (typed !== STUB_BACKUP_PASSWORD) return refuse("WrongBackupPassword");
      for (const percent of RESTORE_AFTER_KEY) tellProgress(vault, percent);
      Object.assign(vault, {
        password: typed,
        recoveryKey: "",
        holdsKey: false,
        pickedBackup: false,
      });
      become(vault, "Unlocked");
      return STUB_BACKUP_REPORT;
    },
    onRestoreProgress: (listener) => {
      vault.progressListeners.add(listener);
      return () => vault.progressListeners.delete(listener);
    },
  };
}

function tellProgress(vault: StubState, percent: number): void {
  for (const listener of [...vault.progressListeners]) listener(percent);
}

/** The calls that need an open vault: the held key, activity, auto-lock time and revealing a secret. */
function sessionCalls(
  vault: StubState,
): Omit<VaultService, keyof Entry | keyof Restore | keyof Backup | "createVault"> {
  const needUnlocked = () => (vault.state === "Unlocked" ? undefined : refuse("Locked"));
  return {
    status: async (): Promise<VaultStatus> => ({
      state: vault.state,
      autoLockMinutes: vault.autoLockMinutes,
    }),
    onStateChange: (listener) => {
      vault.listeners.add(listener);
      return () => vault.listeners.delete(listener);
    },
    saveRecoveryKey: async () =>
      needUnlocked() ?? (vault.holdsKey ? "Saved" : refuse("NoRecoveryKey")),
    forgetRecoveryKey: async () => {
      vault.holdsKey = false;
      return null;
    },
    touchActivity: async () => needUnlocked() ?? null,
    setAutoLockMinutes: async (minutes) => {
      const blocked = needUnlocked();
      if (blocked) return blocked;
      if (minutes < MIN_AUTO_LOCK || minutes > MAX_AUTO_LOCK) return refuse("AutoLockOutOfRange");
      vault.autoLockMinutes = minutes;
      return null;
    },
    changePassword: async (current, next) => {
      const blocked = needUnlocked();
      if (blocked) return blocked;
      if (current !== vault.password) return refuse("WrongPassword");
      const problem = passwordProblem(next);
      if (problem) return refuse(problem);
      vault.password = next;
      return null;
    },
    issueRecoveryKey: async (typed) => {
      const blocked = needUnlocked();
      if (blocked) return blocked;
      if (typed !== vault.password) return refuse("WrongPassword");
      vault.recoveryKey = STUB_NEW_RECOVERY_KEY;
      return { value: STUB_NEW_RECOVERY_KEY };
    },
    revealSecret: async (id, typed): Promise<RevealedSecret> => {
      const blocked = needUnlocked();
      if (blocked) return blocked;
      if (id !== STUB_SECRET_ID) return refuse("UnknownSecret");
      if (typed !== vault.password) return refuse("WrongPassword");
      return { value: STUB_SECRET_VALUE, hideAfterMs: REVEAL_VISIBLE_MS };
    },
  };
}

/** The stand-in for the Rust vault: the same calls, errors and states, nothing is stored anywhere. */
export function createStubVault(
  initial: VaultState = "Unlocked",
  options: StubVaultOptions = {},
): VaultService {
  const vault: StubState = {
    state: initial,
    password: STUB_PASSWORD,
    recoveryKey: STUB_RECOVERY_KEY,
    holdsKey: options.holdsRecoveryKey === true,
    pickedBackup: options.pickedBackup === true,
    autoLockMinutes: 15,
    listeners: new Set(),
    progressListeners: new Set(),
  };
  return {
    ...entryCalls(vault),
    ...restoreCalls(vault),
    ...backupCalls(vault),
    ...sessionCalls(vault),
  };
}
