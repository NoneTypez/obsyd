import type { RevealedSecret, VaultError, VaultState, VaultStatus } from "../bindings";
import type { VaultService } from "../services";

/** Only fictional values: the stub core has no real vault and no real secret. */
export const STUB_PASSWORD = "fictional-pass-1234";
export const STUB_SECRET_ID = 1;
export const STUB_SECRET_VALUE = "fictional-secret-0001";
/** The key the reference shows after signing in with the old one (prototype data.js): fictional, opens nothing. */
export const STUB_NEW_RECOVERY_KEY = "OBSYD-4NHB-R2XQ-9WDC-T7KM-E5VZ-PJ3A-8GYF";
/** The demo key of the reference screen (prototype data.js): fictional, opens nothing. */
export const STUB_RECOVERY_KEY = "OBSYD-K7MQ-X94H-D3VR-8TN5-WZPC-6EAB-JY2F";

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
}

/** What the stub vault remembers; the call groups below share it. */
interface StubState {
  state: VaultState;
  password: string;
  recoveryKey: string;
  holdsKey: boolean;
  autoLockMinutes: number;
  listeners: Set<(state: VaultState) => void>;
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

/** The calls that need an open vault: the held key, activity, auto-lock time and revealing a secret. */
function sessionCalls(vault: StubState): Omit<VaultService, keyof Entry | "createVault"> {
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
    autoLockMinutes: 15,
    listeners: new Set(),
  };
  return { ...entryCalls(vault), ...sessionCalls(vault) };
}
