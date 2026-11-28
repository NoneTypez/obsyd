// Signing and chain reads (PL01, ADR 0080). The core signs; the plugin only asks. Amounts are exact decimal
// digits of the smallest unit (wei), never floating-point numbers.
import type { Hex } from "./manifest.ts";

/** Exact decimal digits of an amount in the smallest unit of its coin (`"1000000000000000000"` = 1 ETH). */
export type UnitsText = string;

/** A transaction from the target's EVM wallet; the host picks the nonce and the fees. */
export interface EvmTransaction {
  readonly chainId: number;
  /** A contract on the run's allow list, or a permitted recipient. */
  readonly to: Hex;
  /** The native coin sent with it; none when absent. */
  readonly value?: UnitsText;
  /** The call data; none for a plain transfer. */
  readonly data?: Hex;
}

/** The answer to `ctx.sign.evm`. In `dry` mode nothing is signed: `hash` is null and `simulated` true. */
export interface SentTransaction {
  readonly hash: Hex | null;
  readonly simulated: boolean;
}

export interface SignApi {
  /**
   * Asks the core to sign and send one EVM transaction. The core reads the transaction itself and refuses
   * it outside the run's allow list, network, limits (spend, actions, deadline) or after the run stopped.
   * Each signature is one action of the run.
   */
  evm(transaction: EvmTransaction): Promise<SentTransaction>;
  /**
   * Signs a text message by EIP-191 (`personal_sign`), for a site's sign-in: at most 2 KiB of UTF-8,
   * one action of the run. The signature is returned; it is not a secret. Typed data (EIP-712) is never
   * signed: a Permit signature spends tokens without a transaction the allow list could check. In `dry` mode
   * nothing is signed: the call is refused with `notAllowed`.
   */
  evmMessage(text: string): Promise<{ readonly signature: Hex }>;
}

/** The status of a sent transaction. */
export type ReceiptStatus = "pending" | "confirmed" | "reverted";

/** EVM reads through the data sources of OBSYD (an own RPC or the public node). */
export interface EvmReads {
  /** `eth_call` at the latest block. */
  call(request: { readonly chainId: number; readonly to: Hex; readonly data: Hex }): Promise<Hex>;
  /** The native balance, or a token's when `token` names its contract. */
  balance(request: {
    readonly chainId: number;
    readonly address: Hex;
    readonly token?: Hex;
  }): Promise<UnitsText>;
  receipt(request: { readonly chainId: number; readonly hash: Hex }): Promise<ReceiptStatus>;
}

export interface ChainApi {
  readonly evm: EvmReads;
}
