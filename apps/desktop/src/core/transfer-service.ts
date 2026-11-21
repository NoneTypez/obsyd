import type {
  TransferError,
  TransferQuote_Serialize,
  TransferRequest,
  TransferSent,
} from "./bindings";

/** The worst-case fee of a transfer in the native coin and in USD, and the total of a native one (exact). */
export type TransferQuote = TransferQuote_Serialize;
export type { TransferError, TransferRequest, TransferSent };

/**
 * A single transfer (WL-09, W07, ADR 0052). `quote` asks the node for the gas and the fees; `send` signs the
 * transfer in the core inside a run of one action and gives back the hash. A refusal rejects with a
 * `TransferError`; the key never reaches the window.
 */
export interface TransferService {
  quote: (request: TransferRequest) => Promise<TransferQuote>;
  send: (request: TransferRequest) => Promise<TransferSent>;
}
