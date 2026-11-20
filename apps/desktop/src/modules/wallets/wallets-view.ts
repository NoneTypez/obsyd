import type { WalletRow } from "../../core/wallets-service";

/** Whose wallets the list shows: all, the pool (no profile) or those in profiles. */
export type Owner = "all" | "pool" | "assigned";

// "0x7a3e…f21c" is 11 characters; anything that short is shown whole.
const SHORT_ENOUGH = 13;

/** An address as the list shows it: the first six and the last four characters; the copy button gives it whole. */
export function shortAddress(address: string): string {
  if (address.length <= SHORT_ENOUGH) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** The pool or the profile filter, and the search over the label and the address (any case). */
export function filterWallets(
  rows: readonly WalletRow[],
  filter: { owner: Owner; query: string },
): WalletRow[] {
  const query = filter.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filter.owner === "pool" && row.profile !== null) return false;
    if (filter.owner === "assigned" && row.profile === null) return false;
    if (!query) return true;
    return row.label.toLowerCase().includes(query) || row.address.toLowerCase().includes(query);
  });
}
