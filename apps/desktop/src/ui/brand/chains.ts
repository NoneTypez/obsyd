import type { LogoName } from "./Logo";

// The networks of the reference: the short name (proper names, not text of the catalog) and the logo. The core
// sends the stored network key; N03–N07 add the keys that are not EVM.
const CHAINS: Record<string, { label: string; logo: LogoName }> = {
  evm: { label: "EVM", logo: "ethereum" },
  bitcoin: { label: "BTC", logo: "bitcoin" },
  solana: { label: "SOL", logo: "solana" },
  cosmos: { label: "ATOM", logo: "cosmos" },
  ton: { label: "TON", logo: "ton" },
  sui: { label: "SUI", logo: "sui" },
};

/** The stored network keys of the reference in its order (the network menu lists them so). */
export const CHAIN_ORDER: readonly string[] = Object.keys(CHAINS);

/** The short name and the logo of a stored network key; an unknown key is named by itself, without a logo. */
export function chainOf(chain: string): { label: string; logo: LogoName | undefined } {
  return CHAINS[chain] ?? { label: chain.toUpperCase(), logo: undefined };
}
