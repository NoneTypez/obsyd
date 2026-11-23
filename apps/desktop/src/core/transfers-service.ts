import type {
  AmountKind,
  ExchangeTransferError,
  TargetState,
  TransferAccount,
  TransferDirection,
  TransferExchange,
  TransferOptions_Serialize,
  TransferPlan_Serialize,
  TransferPlanRequest_Deserialize,
  TransferScope_Deserialize,
  TransferTarget,
  TransferTargets,
  TransferToken_Serialize,
} from "./bindings";

/** What a transfer acts on: the exchange, the chosen wallets (`null`: every wallet with its own deposit address
 * there) and, for a withdrawal, the paying account (`null`: the main one). */
export type TransferScope = TransferScope_Deserialize;
/** What the dialog offers: the wallets, the accounts and the right of the paying key, the tokens. */
export type TransferOptions = TransferOptions_Serialize;
/** A token of the dialog: an asset in one network; `key` names it in a plan. */
export type TransferToken = TransferToken_Serialize;
export type TransferPlanRequest = TransferPlanRequest_Deserialize;
/** How the typed amount is understood and what it comes to. */
export type TransferPlan = TransferPlan_Serialize;
export type {
  AmountKind,
  ExchangeTransferError,
  /** Whether an exchange can take part in a transfer of the chosen wallets, and why not. */
  TargetState,
  TransferAccount,
  TransferDirection,
  TransferExchange,
  /** A row of an exchange submenu: the exchange, its state and the wallets without their own address there. */
  TransferTarget,
  /** The exchanges of both submenus of a row menu. */
  TransferTargets,
};

/**
 * Transfers between wallets and exchanges (EX-08, EX-09; E06, ADR 0065): a deposit from wallets to their own
 * deposit addresses, a withdrawal from an exchange account to wallets. The window names wallets by id, never an
 * address, and the core decides every amount. Both calls read stored data only; `plan` rejects with
 * `NoWithdrawRight` for a key that may not withdraw, before anything is sent, and with an `Amount…` error for a
 * text that is not an amount. The transfers themselves run from the batch (B01). `targets` is what the exchange
 * submenus of a row menu show for the chosen wallets (W09): every exchange of the core, for each direction.
 */
export interface TransfersService {
  options: (scope: TransferScope) => Promise<TransferOptions>;
  plan: (request: TransferPlanRequest) => Promise<TransferPlan>;
  targets: (walletIds: string[]) => Promise<TransferTargets>;
}
