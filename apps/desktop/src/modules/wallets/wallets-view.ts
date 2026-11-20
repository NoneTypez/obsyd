import type { UsdAmount, WalletRow } from "../../core/wallets-service";
import type { LogoName } from "../../ui/brand/Logo";

/** Whose wallets the list shows: all, the pool (no profile) or those in profiles. */
export type Owner = "all" | "pool" | "assigned";

// The networks of the reference: the short name in the Network column and the logo (proper names, not text of
// the catalog). The core sends the stored network key; N03–N07 add the keys that are not EVM.
const CHAINS: Record<string, { label: string; logo: LogoName }> = {
  evm: { label: "EVM", logo: "ethereum" },
  bitcoin: { label: "BTC", logo: "bitcoin" },
  solana: { label: "SOL", logo: "solana" },
  cosmos: { label: "ATOM", logo: "cosmos" },
  ton: { label: "TON", logo: "ton" },
  sui: { label: "SUI", logo: "sui" },
};

export function chainOf(chain: string): { label: string; logo: LogoName | undefined } {
  return CHAINS[chain] ?? { label: chain.toUpperCase(), logo: undefined };
}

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

// Every value is brought to one scale so that values of any scale compare exactly.
const SCALE = 40;

/** The exact value of the core as one whole number for sorting; `null` (not valued) sorts last. */
export function usdSortKey(usd: UsdAmount | null): bigint | null {
  if (usd === null) return null;
  const value = BigInt(usd.raw);
  return usd.decimals <= SCALE
    ? value * 10n ** BigInt(SCALE - usd.decimals)
    : value / 10n ** BigInt(usd.decimals - SCALE);
}
