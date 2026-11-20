import { usdSortKey } from "../../../core/money";
import type { PanelToken } from "../../../core/wallets-service";
import type { LogoName } from "../../../ui/brand/Logo";
import { shortAddress } from "../wallets-view";

/** The most valuable token first; tokens without a value last; ties keep the order of the core. */
export function sortTokens(tokens: readonly PanelToken[]): PanelToken[] {
  const key = (row: PanelToken) => usdSortKey(row.usd);
  return [...tokens].sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    if (x === y) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return x > y ? -1 : 1;
  });
}

/** One wallet address serves every EVM network: a row names its network once the rows come from several. */
export function spansNetworks(rows: readonly { network: string }[]): boolean {
  return new Set(rows.map((row) => row.network)).size > 1;
}

/** The asset (a contract without a listed symbol is shortened like an address), and its network when asked. */
export function assetLabel(
  row: { asset: string; networkName: string },
  withNetwork: boolean,
): string {
  const asset = shortAddress(row.asset);
  return withNetwork ? `${asset} · ${row.networkName}` : asset;
}

// The assets whose logo the reference has; the others get the monogram tile of the prototype.
const LOGOS: Record<string, LogoName> = { ETH: "ethereum", USDC: "usdc" };

export function tokenMark(asset: string): { logo: LogoName } | { letters: string } {
  const logo = LOGOS[asset];
  return logo ? { logo } : { letters: asset.slice(0, 2) };
}
