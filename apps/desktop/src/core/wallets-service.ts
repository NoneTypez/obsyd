import type { RefreshReport, UsdAmount, WalletRow_Serialize } from "./bindings";

/** One wallet of the list as the core sends it (W01, ADR 0041): public data, an exact value, an ISO UTC time. */
export type WalletRow = WalletRow_Serialize;
export type { RefreshReport, UsdAmount };

/**
 * The wallets of the vault (WL-01). The list comes whole; the window filters, searches and sorts it, and rounds
 * the value only for the screen (`formatUsdRaw`).
 */
export interface WalletsService {
  list: () => Promise<WalletRow[]>;
  /** «Refresh balances»: every EVM wallet, then the prices and the values; names the sources that were silent. */
  refresh: () => Promise<RefreshReport>;
}
