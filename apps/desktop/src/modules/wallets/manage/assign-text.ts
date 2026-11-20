import type { WalletRow } from "../../../core/wallets-service";
import { chainOf } from "../../../ui/brand/chains";

/**
 * The catalog sentence `wl.asg.error` is the reference's example, not a template: it names «Farm 014» and «EVM».
 * Until a design freeze gives it `{profile}` and `{network}` (Q59) the window puts the real names in their place.
 */
export const DEMO_PROFILE = "Farm 014";
export const DEMO_NETWORK = "EVM";
const EXAMPLES = new RegExp(`${DEMO_PROFILE}|${DEMO_NETWORK}`, "g");

/**
 * The network that breaks «one wallet per network» if `walletIds` go to `profileId`: one the profile already holds
 * through another wallet, or two chosen wallets of one network. `null` when the choice is fine (the pool always is).
 */
export function conflictOf(
  rows: readonly WalletRow[],
  walletIds: readonly string[],
  profileId: string | null,
): string | null {
  if (profileId === null) return null;
  const chosen = new Set(walletIds);
  const held = new Set(
    rows.filter((row) => row.profileId === profileId && !chosen.has(row.id)).map((r) => r.chain),
  );
  const seen = new Set<string>();
  for (const row of rows) {
    if (!chosen.has(row.id)) continue;
    if (held.has(row.chain) || seen.has(row.chain)) return row.chain;
    seen.add(row.chain);
  }
  return null;
}

/** «<profile> already has an <network> wallet…» in the language of the screen. */
export function conflictText(t: (key: string) => string, profile: string, chain: string): string {
  const names: Record<string, string> = {
    [DEMO_PROFILE]: profile,
    [DEMO_NETWORK]: chainOf(chain).label,
  };
  // One pass with a function: a name that holds «EVM» or «$&» is put in as it is and never replaced again.
  return t("wl.asg.error").replace(EXAMPLES, (found) => names[found] ?? found);
}
