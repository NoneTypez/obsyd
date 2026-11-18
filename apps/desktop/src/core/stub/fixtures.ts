// Fictional demo data for the stub core. Nothing here is a real address, key or account.

/** Every fictional EVM address starts with this prefix, so that it is recognizable as invented. */
export const FICTIONAL_EVM_PREFIX = "0xfa4e";

/** A small deterministic generator (mulberry32): the same seed gives the same sequence. */
export function seededRandom(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HEX = "0123456789abcdef";

export function fictionalEvmAddress(seed: number): string {
  const next = seededRandom(seed);
  let tail = "";
  for (let i = 0; i < 40 - (FICTIONAL_EVM_PREFIX.length - 2); i++) {
    tail += HEX[Math.floor(next() * 16)];
  }
  return FICTIONAL_EVM_PREFIX + tail;
}

export interface DemoWalletRow {
  id: string;
  network: string;
  label: string;
  address: string;
  profile: string | null;
  /** Integer US cents: money is never a float. */
  valueCents: bigint;
  updatedAt: Date;
}

const DEMO_NETWORKS = ["Ethereum", "Arbitrum", "Base", "Optimism", "Polygon", "Linea"];
const DEMO_PROFILES = ["Farm 014", "Farm 027", "Farm 031", "Pool"];
// The reference time of the demo rows (a fixed moment, so screenshots never change).
const DEMO_NOW = Date.UTC(2026, 10, 18, 21, 42);

/**
 * Fictional wallets for the table of the dev page and for tests. Every row depends only on its own index,
 * so asking for more rows never changes the first ones.
 */
export function demoWalletRows(count: number): DemoWalletRow[] {
  return Array.from({ length: count }, (_, index) => {
    const next = seededRandom(1000 + index);
    const profile = Math.floor(next() * (DEMO_PROFILES.length + 2));
    return {
      id: `w${index}`,
      network: DEMO_NETWORKS[Math.floor(next() * DEMO_NETWORKS.length)] ?? "Ethereum",
      label: `Wallet ${index + 1}`,
      address: fictionalEvmAddress(5000 + index),
      profile: DEMO_PROFILES[profile] ?? null,
      valueCents: BigInt(Math.floor(next() * 2_000_000)),
      updatedAt: new Date(DEMO_NOW - Math.floor(next() * 600) * 60_000),
    };
  });
}
