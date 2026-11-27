// Accounts, exchanges and the run log of a plugin (PL01, ADR 0080).
import type { WalletNetwork } from "./context.ts";

/**
 * A network as the core names it: `evm:<chain id>` for each EVM network (the one `evm` wallet serves them all),
 * the wallet network otherwise.
 */
export type NetworkKey = `evm:${number}` | Exclude<WalletNetwork, "evm">;

/** The services of profile accounts (P04). */
export type AccountService =
  | "twitter"
  | "discord"
  | "telegram"
  | "github"
  | "email"
  | "phone"
  | "other";

/** An account of the target's profile: the service and the login the screens show; never its secret. */
export interface TargetAccount {
  readonly service: AccountService;
  readonly login: string;
}

export interface AccountApi {
  /** The target profile's accounts; none for a wallet of the pool. */
  list(): Promise<readonly TargetAccount[]>;
}

/** The exchanges of OBSYD, by their ccxt id. */
export type ExchangeId = "binance" | "bybit" | "okx" | "kucoin" | "gate" | "mexc" | "bingx" | "htx";

/** One asset of an exchange account; amounts are exact decimal text. */
export interface ExchangeBalance {
  readonly asset: string;
  readonly free: string;
  readonly locked: string;
}

export interface ExchangeApi {
  /**
   * The spot balances of the exchange's main account, read with its key in the core (reads only); assets
   * that hold nothing are left out. `missing` when the exchange is not connected.
   */
  balances(exchange: ExchangeId): Promise<readonly ExchangeBalance[]>;
  /**
   * The deposit address the target's own wallet of that network has on the exchange (stored in OBSYD, the
   * main account's first), or null: none stored, an address with a memo, no wallet of that network. The
   * exchange is never asked here, so an address several wallets share is never given. Orders and
   * withdrawals are not plugin calls: they go through the exchange screens with their own confirmation.
   */
  depositAddress(exchange: ExchangeId, network: NetworkKey): Promise<string | null>;
}

/** How a step of the plugin ended for this target. */
export type StepResult = "ok" | "failed" | "skipped";

export interface LogApi {
  /**
   * Writes one line to the run's log: `step` is a word of the manifest's `steps`. Free text never reaches
   * the run log; `console.*` output is kept only in a short log in memory while the app runs.
   */
  step(step: string, result: StepResult): Promise<void>;
}
