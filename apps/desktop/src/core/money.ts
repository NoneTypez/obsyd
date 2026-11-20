import type { UsdAmount } from "./bindings";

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
