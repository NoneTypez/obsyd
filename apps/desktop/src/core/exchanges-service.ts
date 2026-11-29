import type {
  AccountBalances_Serialize,
  AccountKind,
  AccountRow_Serialize,
  AdapterExchange,
  ConnectedExchange_Serialize,
  ExchangeError,
  ExchangeList_Serialize,
  ExchangeRow_Serialize,
  ExchangeStatus,
  KeyPermissions_Serialize,
  RefreshReport,
} from "./bindings";

/** The connected exchanges with their counts and the number of wallets (E02, ADR 0060): no label, key or record. */
export type ExchangeList = ExchangeList_Serialize;
export type ExchangeRow = ExchangeRow_Serialize;
/** What a checked key may do; `null` where the exchange does not say (Gate, HTX). */
export type KeyRights = KeyPermissions_Serialize;
export type ConnectedExchange = ConnectedExchange_Serialize;
/** An account of an exchange card (E03, ADR 0061); the card lists the main one first. */
export type AccountRow = AccountRow_Serialize;
/** The stored spot assets of one account as of its last read (E04, ADR 0062): exact amounts, a price and a value
 * only for a priced asset. */
export type AccountBalances = AccountBalances_Serialize;
export type BalanceRow = AccountBalances["rows"][number];
/** An installed exchange adapter (E09b, ADR 0092): `adapter:<key>`, the name of its manifest and its switch. */
export type { AccountKind, AdapterExchange, ExchangeError, ExchangeStatus };

/** What the connect dialog sends. `passphrase` only for OKX and KuCoin, otherwise `null`. */
export interface ConnectRequest {
  exchange: string;
  label: string;
  apiKey: string;
  apiSecret: string;
  passphrase: string | null;
}

/** «Add subaccount keys» (E03): the sub-account goes under the main account of the exchange with its UID. */
export interface SubaccountRequest extends ConnectRequest {
  uid: string;
}

/** «Change keys» (E03): the new keys of one account; its label and UID stay. */
export interface ReplaceKeysRequest {
  id: string;
  apiKey: string;
  apiSecret: string;
  passphrase: string | null;
}

/**
 * The exchanges of the vault (EX-01, EX-02, EX-03). `connect`, `addSub` and `replaceKeys` take an API secret: the core stores
 * the account, asks the exchange for the key's rights and removes the account again on a refusal, which rejects
 * with an `ExchangeError` (Q73). Nothing the core returns carries the secret back.
 */
export interface ExchangesService {
  list: () => Promise<ExchangeList>;
  connect: (request: ConnectRequest) => Promise<ConnectedExchange>;
  /** «Cancel» after a good check: the account just connected goes again. */
  forget: (id: string) => Promise<void>;
  /** «Disconnect»: every account of the exchange with its keys and deposit addresses. */
  disconnect: (exchange: string) => Promise<void>;
  /** The accounts of one exchange, the main one first; rejects with `UnknownAccount` when it has none. The
   * summary of its card is its row of `list`. */
  card: (exchange: string) => Promise<AccountRow[]>;
  /** Stores, checks and keeps a sub-account, or removes it again on a refusal (Q73). */
  addSub: (request: SubaccountRequest) => Promise<ConnectedExchange>;
  /** The new keys replace the old ones only once the exchange accepts them. */
  replaceKeys: (request: ReplaceKeysRequest) => Promise<KeyRights>;
  /** The stored balances of one account; rejects with `UnknownAccount` for an id that is not one. */
  balances: (accountId: string) => Promise<AccountBalances>;
  /** «Refresh balances»: the accounts of one exchange (every exchange with `null`), then prices and values. An
   * exchange that did not answer is named in `failed`; another refresh running rejects with `Busy`. */
  refresh: (exchange: string | null) => Promise<RefreshReport>;
}
