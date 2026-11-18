import type { BackupFileInfo, RestoreReport, VaultState } from "../bindings";
import {
  STUB_BACKUP_FILE,
  STUB_BACKUP_REPORT,
  STUB_NEW_RECOVERY_KEY,
  STUB_RECOVERY_KEY,
  type StubVaultOptions,
} from "./stub-vault";

/**
 * How the stub core fills an access screen for a reference state (prototype screens/access.js): the typed
 * passwords, whether the person already left the fields, the loading step, the key and its checkbox.
 * The passwords are the fictional ones of the reference.
 */
export interface AccessPreset {
  password: string;
  repeat: string;
  touched: boolean;
  loading: boolean;
  recoveryKey?: string;
  confirmed: boolean;
  /** The unlock screen starts with the error under the field. */
  unlockError: boolean;
  /** The key typed on the "forgot" screen, and whether the core refused it. */
  typedKey?: string;
  keyError: boolean;
  /** The restore screen: the file chosen, the backup password typed, the refusal, the bar and the result. */
  restore?: RestorePreset;
}

export interface RestorePreset {
  file?: BackupFileInfo;
  password: string;
  refused: boolean;
  /** Set while the restore runs: the bar stands here. */
  percent?: number;
  /** Set when the restore is over. */
  report?: RestoreReport;
}

const VALID = "harbor-lamp-42-silent";
const EMPTY: AccessPreset = {
  password: "",
  repeat: "",
  touched: false,
  loading: false,
  confirmed: false,
  unlockError: false,
  keyError: false,
};

const PASSWORD_STATES: Record<string, Partial<AccessPreset>> = {
  normal: {},
  weak: { password: "summer2026", touched: true },
  mismatch: { password: VALID, repeat: `${VALID}1`, touched: true },
  ready: { password: VALID, repeat: VALID },
  loading: { password: VALID, repeat: VALID, loading: true },
};

/** The reference types a wrong password (masked) and shows a short key that does not fit. */
const WRONG_PASSWORD = "harbor-lamp-41";
const UNLOCK_STATES: Record<string, Partial<AccessPreset>> = {
  normal: {},
  error: { password: WRONG_PASSWORD, unlockError: true },
  loading: { password: WRONG_PASSWORD, loading: true },
};

/** The reference types a wrong password (masked) on `wrong`; the bar stands at 64 % on `loading`. */
const RESTORE_NORMAL: RestorePreset = { password: "", refused: false };
const RESTORE_STATES: Record<string, RestorePreset> = {
  normal: RESTORE_NORMAL,
  selected: { file: STUB_BACKUP_FILE, password: "", refused: false },
  wrong: { file: STUB_BACKUP_FILE, password: WRONG_PASSWORD, refused: true },
  loading: { file: STUB_BACKUP_FILE, password: "", refused: false, percent: 64 },
  done: { password: "", refused: false, report: STUB_BACKUP_REPORT },
};

export function accessPreset(screen?: string, state?: string): AccessPreset | undefined {
  if (screen === "create-password") return { ...EMPTY, ...PASSWORD_STATES[state ?? "normal"] };
  if (screen === "recovery-key") {
    return { ...EMPTY, recoveryKey: STUB_RECOVERY_KEY, confirmed: state === "confirmed" };
  }
  if (screen === "unlock" || screen === "autolock") {
    return { ...EMPTY, ...UNLOCK_STATES[state ?? "normal"] };
  }
  if (screen === "forgot") {
    const wrong = state === "error";
    return { ...EMPTY, typedKey: wrong ? "OBSYD-K7MQ-X94H-D3VR-8TN5" : "", keyError: wrong };
  }
  if (screen === "new-password") {
    return { ...EMPTY, password: VALID, repeat: VALID, typedKey: STUB_RECOVERY_KEY };
  }
  if (screen === "restore-backup") {
    return { ...EMPTY, restore: RESTORE_STATES[state ?? "normal"] ?? RESTORE_NORMAL };
  }
  if (screen === "new-key") {
    return { ...EMPTY, recoveryKey: STUB_NEW_RECOVERY_KEY, confirmed: state === "confirmed" };
  }
  return undefined;
}

const LOCKED_SCREENS = new Set(["unlock", "autolock", "forgot", "new-password"]);
/** The restore states in which the reference has already chosen the file. */
const FILE_CHOSEN = new Set(["selected", "wrong", "loading"]);

/** The vault the reference screen needs: none before the first run, locked at the door, open inside. */
export function stubVaultStart(screen?: string, state?: string): [VaultState, StubVaultOptions] {
  if (screen === "welcome" || screen === "create-password") return ["Uninitialized", {}];
  if (screen === "restore-backup") {
    return ["Uninitialized", { pickedBackup: FILE_CHOSEN.has(state ?? "") }];
  }
  if (screen === "recovery-key" || screen === "new-key") {
    return ["Unlocked", { holdsRecoveryKey: true }];
  }
  if (screen !== undefined && LOCKED_SCREENS.has(screen)) return ["Locked", {}];
  return ["Unlocked", {}];
}
