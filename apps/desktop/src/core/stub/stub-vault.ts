import type { RevealedSecret, VaultError, VaultState, VaultStatus } from "../bindings";
import type { VaultService } from "../services";

/** Only fictional values: the stub core has no real vault and no real secret. */
export const STUB_PASSWORD = "fictional-pass-1234";
export const STUB_SECRET_ID = 1;
export const STUB_SECRET_VALUE = "fictional-secret-0001";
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

/** `holdsRecoveryKey`: start in the middle of the key step, as on the reference `recovery-key` screen. */
export interface StubVaultOptions {
  holdsRecoveryKey?: boolean;
}

/** The stand-in for the Rust vault: the same calls, errors and states, nothing is stored anywhere. */
export function createStubVault(
  initial: VaultState = "Unlocked",
  options: StubVaultOptions = {},
): VaultService {
  let state = initial;
  let autoLockMinutes = 15;
  let holdsKey = options.holdsRecoveryKey === true;
  const needUnlocked = () => (state === "Unlocked" ? undefined : refuse("Locked"));

  return {
    status: async (): Promise<VaultStatus> => ({ state, autoLockMinutes }),
    createVault: async (password) => {
      if (state !== "Uninitialized") return refuse("AlreadyInitialized");
      const problem = passwordProblem(password);
      if (problem) return refuse(problem);
      state = "Unlocked";
      holdsKey = true;
      return { value: STUB_RECOVERY_KEY };
    },
    saveRecoveryKey: async () => needUnlocked() ?? (holdsKey ? "Saved" : refuse("NoRecoveryKey")),
    forgetRecoveryKey: async () => {
      holdsKey = false;
      return null;
    },
    unlock: async (password) => {
      if (state === "Uninitialized") return refuse("NotInitialized");
      if (state === "Unlocked") return refuse("AlreadyUnlocked");
      if (password !== STUB_PASSWORD) return refuse("WrongPassword");
      state = "Unlocked";
      return null;
    },
    lock: async () => {
      if (state === "Unlocked") state = "Locked";
      holdsKey = false;
      return null;
    },
    touchActivity: async () => needUnlocked() ?? null,
    setAutoLockMinutes: async (minutes) => {
      const blocked = needUnlocked();
      if (blocked) return blocked;
      if (minutes < MIN_AUTO_LOCK || minutes > MAX_AUTO_LOCK) return refuse("AutoLockOutOfRange");
      autoLockMinutes = minutes;
      return null;
    },
    revealSecret: async (id, password): Promise<RevealedSecret> => {
      const blocked = needUnlocked();
      if (blocked) return blocked;
      if (id !== STUB_SECRET_ID) return refuse("UnknownSecret");
      if (password !== STUB_PASSWORD) return refuse("WrongPassword");
      return { value: STUB_SECRET_VALUE, hideAfterMs: REVEAL_VISIBLE_MS };
    },
  };
}
