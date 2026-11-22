import type {
  ConnectedExchange_Serialize,
  ExchangeError,
  ExchangeList_Serialize,
  ExchangeRow_Serialize,
  ExchangeStatus,
  KeyPermissions_Serialize,
} from "./bindings";

/** The connected exchanges with their counts and the number of wallets (E02, ADR 0060): no label, key or record. */
export type ExchangeList = ExchangeList_Serialize;
export type ExchangeRow = ExchangeRow_Serialize;
/** What a checked key may do; `null` where the exchange does not say (Gate, HTX). */
export type KeyRights = KeyPermissions_Serialize;
export type ConnectedExchange = ConnectedExchange_Serialize;
export type { ExchangeError, ExchangeStatus };

/** What the connect dialog sends. `passphrase` only for OKX and KuCoin, otherwise `null`. */
export interface ConnectRequest {
  exchange: string;
  label: string;
  apiKey: string;
  apiSecret: string;
  passphrase: string | null;
}

/**
 * The exchanges of the vault (EX-01, EX-02). `connect` is the one call that takes an API secret: the core stores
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
}
