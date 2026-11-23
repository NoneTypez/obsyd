import type { TargetState, TransferTarget, TransferTargets } from "../transfers-service";
import { demoExchanges } from "./exchanges-demo";
import { type DemoWallet, demoWalletById, hasAddress } from "./transfer-demo";

/** The names of the exchanges (proper names, the same in every language), in the order of the core. */
export const EXCHANGE_NAMES: Record<string, string> = {
  ...{ binance: "Binance", bybit: "Bybit", okx: "OKX", kucoin: "KuCoin" },
  ...{ gate: "Gate", mexc: "MEXC", bingx: "BingX", htx: "HTX" },
};

/**
 * What a submenu of the reference says of one exchange (prototype txdata.js `T.exchangeState`, which the test
 * compares): not connected, not responding (a withdrawal only), or how many of the wallets have no address of
 * their own there. The prototype counts the addresses for a withdrawal too; the Rust core does not, since a
 * withdrawal goes to the wallet's own address (ADR 0066) — the stub draws the reference as it is.
 */
function stateOf(
  exchange: string,
  wallets: DemoWallet[],
  withdraw: boolean,
): Pick<TransferTarget, "state" | "missing"> {
  const row = demoExchanges().find((candidate) => candidate.exchange === exchange);
  if (!row) return { state: "notConnected", missing: 0 };
  if (withdraw && row.status === "down") return { state: "notResponding", missing: 0 };
  const missing = wallets.filter((wallet) => !hasAddress(wallet, exchange)).length;
  const none = wallets.length > 0 && missing === wallets.length;
  const state: TargetState = none ? "noAddress" : "ok";
  return { state, missing };
}

/** The exchanges of both submenus for these wallets of the reference lists. */
export function demoTargets(walletIds: readonly string[]): TransferTargets {
  const wallets = walletIds.flatMap((id) => demoWalletById(id) ?? []);
  const rows = (withdraw: boolean) =>
    Object.entries(EXCHANGE_NAMES).map(([id, name]) => ({
      id,
      name,
      ...stateOf(id, wallets, withdraw),
    }));
  return { deposit: rows(false), withdraw: rows(true) };
}
