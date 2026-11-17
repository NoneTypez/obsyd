import type { VaultState } from "../bindings";
import { STUB_RECOVERY_KEY, type StubVaultOptions } from "./stub-vault";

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
}

const VALID = "harbor-lamp-42-silent";
const EMPTY: AccessPreset = {
  password: "",
  repeat: "",
  touched: false,
  loading: false,
  confirmed: false,
};

const PASSWORD_STATES: Record<string, Partial<AccessPreset>> = {
  normal: {},
  weak: { password: "summer2026", touched: true },
  mismatch: { password: VALID, repeat: `${VALID}1`, touched: true },
  ready: { password: VALID, repeat: VALID },
  loading: { password: VALID, repeat: VALID, loading: true },
};

export function accessPreset(screen?: string, state?: string): AccessPreset | undefined {
  if (screen === "create-password") return { ...EMPTY, ...PASSWORD_STATES[state ?? "normal"] };
  if (screen === "recovery-key") {
    return { ...EMPTY, recoveryKey: STUB_RECOVERY_KEY, confirmed: state === "confirmed" };
  }
  return undefined;
}

const LOCKED_SCREENS = new Set(["unlock", "autolock", "forgot", "new-password", "restore-backup"]);

/** The vault the reference screen needs: none before the first run, locked at the door, open inside. */
export function stubVaultStart(screen?: string): [VaultState, StubVaultOptions] {
  if (screen === "welcome" || screen === "create-password") return ["Uninitialized", {}];
  if (screen === "recovery-key") return ["Unlocked", { holdsRecoveryKey: true }];
  if (screen !== undefined && LOCKED_SCREENS.has(screen)) return ["Locked", {}];
  return ["Unlocked", {}];
}
