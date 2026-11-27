// What a plugin gets (PL01, ADR 0080): one `ctx` per target of a run. Everything the plugin does outside its
// own memory goes through `ctx`; the host checks each call against the manifest, the run's permission and
// limits. The plugin never sees a private key, a seed, an API secret, a password, a token or a proxy password.
import type { AccountApi, ExchangeApi, LogApi } from "./accounts.ts";
import type { BrowserApi } from "./browser.ts";
import type { HttpApi } from "./http.ts";
import type { ChainApi, SignApi } from "./sign.ts";

/** A wallet network as the core names it; every EVM network shares the one `evm` wallet. */
export type WalletNetwork = "evm" | "bitcoin" | "solana" | "cosmos" | "ton" | "sui";

/** A wallet of the target: its network and public address. */
export interface TargetWallet {
  readonly network: WalletNetwork;
  readonly address: string;
}

/**
 * Who this run of the plugin is for: a profile with its wallets (at most one per network), or one wallet of
 * the pool. The target is set by the run; the plugin cannot choose another one.
 */
export interface Target {
  readonly kind: "profile" | "wallet";
  readonly profile: { readonly id: string; readonly name: string } | null;
  readonly wallets: readonly TargetWallet[];
}

/**
 * `dry`: the trial before a run (ADR 0004 p. 9) — reads are real, `ctx.sign` only simulates, nothing is sent.
 * `live`: the run itself.
 */
export type RunMode = "dry" | "live";

export interface PluginContext {
  readonly target: Target;
  readonly mode: RunMode;
  /** Aborted when the run stops, is paused or reaches its deadline; pending `ctx` calls fail then. */
  readonly signal: AbortSignal;
  /** Requires `signing`. */
  readonly sign: SignApi;
  /** Requires `network`. */
  readonly chain: ChainApi;
  /** Requires `network`. */
  readonly http: HttpApi;
  /** Requires `browser`. */
  readonly browser: BrowserApi;
  /** Always available: the target's accounts without their secrets. */
  readonly account: AccountApi;
  /** Requires `exchange`. */
  readonly exchange: ExchangeApi;
  /** Always available. */
  readonly log: LogApi;
}
