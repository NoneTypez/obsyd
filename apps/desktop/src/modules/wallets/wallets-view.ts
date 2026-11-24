import type { WalletRow } from "../../core/wallets-service";
import { CHAIN_ORDER } from "../../ui/brand/chains";

/** Whose wallets the list shows: all, the pool (no profile) or those in profiles. */
export type Owner = "all" | "pool" | "assigned";

// The wallets screen and the page of a profile (P03) cut addresses the same way.
export { shortAddress } from "../../core/format";

/** The network menu shows every network of the list or one stored network key (W05). */
export const ALL_NETWORKS = "all";

/** The networks of the list once each: those of the reference in its order, then any other by name. */
export function networksOf(rows: readonly WalletRow[]): string[] {
  const present = new Set(rows.map((row) => row.chain));
  const known = CHAIN_ORDER.filter((chain) => present.has(chain));
  const other = [...present].filter((chain) => !CHAIN_ORDER.includes(chain)).sort();
  return [...known, ...other];
}

/** The network, the pool or the profile filter, and the search over the label and the address (any case). */
export function filterWallets(
  rows: readonly WalletRow[],
  filter: { owner: Owner; query: string; network?: string },
): WalletRow[] {
  const query = filter.query.trim().toLowerCase();
  const network = filter.network ?? ALL_NETWORKS;
  return rows.filter((row) => {
    if (network !== ALL_NETWORKS && row.chain !== network) return false;
    if (filter.owner === "pool" && row.profile !== null) return false;
    if (filter.owner === "assigned" && row.profile === null) return false;
    if (!query) return true;
    return row.label.toLowerCase().includes(query) || row.address.toLowerCase().includes(query);
  });
}
