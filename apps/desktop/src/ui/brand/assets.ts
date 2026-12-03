import type { LogoName } from "./Logo";

// The coins of the networks and USDC have a logo (prototype `tokLogo`); any other asset is two letters.
const LOGOS: Record<string, LogoName> = {
  ETH: "ethereum",
  BTC: "bitcoin",
  SOL: "solana",
  TON: "ton",
  SUI: "sui",
  ATOM: "cosmos",
  USDC: "usdc",
};

export function assetLogo(asset: string): LogoName | null {
  return LOGOS[asset] ?? null;
}
