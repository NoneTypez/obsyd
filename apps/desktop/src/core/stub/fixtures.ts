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
