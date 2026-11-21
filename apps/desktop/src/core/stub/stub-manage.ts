import type { WalletRow, WalletsService } from "../wallets-service";
import { STUB_PASSWORD, STUB_SECRET_ID } from "./stub-vault";

type Manage = Pick<WalletsService, "assign" | "remove" | "revealKey" | "onRevealExpired">;

/** The key text of the reference dialog (the prototype sample); the stub shows it for the stub password. */
// check:secrets-allow: the reference demo value (SHA-256 of an empty string), shown by the stub only
export const DEMO_KEY_TEXT = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

const KEY_VISIBLE_MS = 30_000;

/** How the reference opens the dialogs of W05 over the wallets screen. */
export interface ManagePreset {
  /** The assign dialog on these wallets, with the conflict shown or not. */
  assign?: { walletIds: string[]; error: boolean };
  /** «Show key» of a wallet: asking for the password, or showing the key (revealed with the stub password) with
   * `shownFor` seconds left. */
  key?: { walletId: string; shown?: { password: string; shownFor: number } };
  /** The deletion of the selected rows. */
  remove?: true;
  /** The network menu, open. */
  netMenu?: true;
}

// The reference «key-shown» stands at 24 seconds left; the assign dialog names the wallet Pool 0412.
const SHOWN_FOR = 24;
const ASSIGNED = "Pool 0412";

/** The dialogs of W05 the reference opens from `overlay=`; the key dialogs open on the first wallet. */
export function managePreset(overlay: string | undefined, rows: WalletRow[]): ManagePreset {
  const first = rows[0];
  const pool = rows.find((row) => row.label === ASSIGNED);
  if ((overlay === "assign" || overlay === "assign-error") && pool) {
    return { assign: { walletIds: [pool.id], error: overlay === "assign-error" } };
  }
  if (overlay === "key-reveal" && first) return { key: { walletId: first.id } };
  if (overlay === "key-shown" && first) {
    return { key: { walletId: first.id, shown: { password: STUB_PASSWORD, shownFor: SHOWN_FOR } } };
  }
  if (overlay === "delete-wallets") return { remove: true };
  if (overlay === "net-filter") return { netMenu: true };
  return {};
}

/** The stand-in: assigning and deleting succeed, the key shows for the stub password, nothing expires by itself. */
export function createStubManage(): Manage {
  return {
    assign: () => Promise.resolve(),
    remove: () => Promise.resolve(),
    revealKey: (_walletId, password) =>
      password === STUB_PASSWORD
        ? Promise.resolve({
            id: STUB_SECRET_ID,
            value: DEMO_KEY_TEXT,
            hideAfterMs: KEY_VISIBLE_MS,
          })
        : Promise.reject("WrongPassword"),
    onRevealExpired: () => () => undefined,
  };
}
