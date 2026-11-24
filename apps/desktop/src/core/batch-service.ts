import type {
  BatchDryRun_Serialize,
  BatchLimits,
  BatchOp,
  BatchOpError,
  BatchOpState_Serialize,
  BatchOpStatus,
  BatchPhase,
  BatchPreview,
  BatchRequest_Deserialize,
  BatchSkip,
  BatchSkipReason,
  BatchState_Serialize,
  DryRunRow_Serialize,
} from "./bindings";

/** A batch as the transfer dialog (or the setup step) describes it: the exchange, the direction, the wallets by id
 * (`null`: every wallet with its own deposit address there), the account of a withdrawal, the token, the amount as
 * typed, the roll of its random amounts, and the limits. It names no address. */
export type BatchRequest = BatchRequest_Deserialize;
export type BatchDryRun = BatchDryRun_Serialize;
export type BatchState = BatchState_Serialize;
export type BatchOpState = BatchOpState_Serialize;
export type DryRunRow = DryRunRow_Serialize;
export type {
  BatchLimits,
  /** One operation: from a wallet or an account to the address it pays (shown, never sent back), its amount, its
   * value and fee in USD. */
  BatchOp,
  BatchOpError,
  BatchOpStatus,
  BatchPhase,
  BatchPreview,
  BatchSkip,
  BatchSkipReason,
};

/**
 * The batch (WL-10, R2; B01, ADR 0067): the transfers between wallets and an exchange as one permitted run of exact
 * operations. `preview` and `dryRun` sign and send nothing. `start` and `resume` are the only calls of the window
 * that move money; both take the typed number of operations. `cancel` stops the queue before its next operation and
 * ends the run; `state` is the batch of this run of the application, if any; `onProgress` hears every status.
 * Refusals are the words of `ExchangeTransferError` (`TypedMismatch`, `Busy`, `NothingToSend`, `BadLimits`, …).
 */
export interface BatchService {
  preview: (request: BatchRequest) => Promise<BatchPreview>;
  dryRun: (request: BatchRequest) => Promise<BatchDryRun>;
  start: (request: BatchRequest, typed: number) => Promise<BatchState>;
  resume: (typed: number) => Promise<BatchState>;
  cancel: () => Promise<void>;
  state: () => Promise<BatchState | null>;
  onProgress: (listener: (state: BatchState) => void) => () => void;
}
