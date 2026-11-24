import { ErrorCode, RpcFailure } from "../rpc.ts";
import type { CcxtExchange, ExchangeId } from "./create.ts";
import { decimal } from "./decimal.ts";
import { type DepositAddress, readDeposit } from "./deposit.ts";
import { READERS } from "./readers.ts";

/** What the key may do. `null`: the exchange does not say (Gate, HTX). */
export interface Permissions {
  read: boolean;
  spot: boolean | null;
  withdraw: boolean | null;
}

/** One asset of the spot account, amounts as exact decimal text. */
export interface SpotBalance {
  asset: string;
  free: string;
  locked: string;
}

/** Calls an implicit API method of ccxt by name. */
export type Call = (name: string, params?: Record<string, string | number>) => Promise<unknown>;

export interface Reader {
  permissions(call: Call): Promise<Permissions>;
  balances(call: Call): Promise<SpotBalance[]>;
}

/** The implicit API of `exchange`, method by name. */
export function caller(exchange: CcxtExchange): Call {
  return (name, params = {}) => {
    const method = exchange[name];
    if (typeof method !== "function") throw new RpcFailure(ErrorCode.Internal);
    return (method as (p: object) => Promise<unknown>).call(exchange, { ...params });
  };
}

/** The permissions of the key; a key that cannot read is a permission failure, not a result. */
export async function readPermissions(
  id: ExchangeId,
  exchange: CcxtExchange,
): Promise<Permissions> {
  const permissions = await READERS[id].permissions(caller(exchange));
  if (!permissions.read) throw new RpcFailure(ErrorCode.ExchangePermission);
  return permissions;
}

/** The spot balances: assets with something free or locked, by asset name, amounts normalized. */
export async function readBalances(id: ExchangeId, exchange: CcxtExchange): Promise<SpotBalance[]> {
  return normalized(await READERS[id].balances(caller(exchange)));
}

/** Balances by asset name in capitals, amounts normalized, without the assets that hold nothing. */
export function normalized(balances: SpotBalance[]): SpotBalance[] {
  return balances
    .map(({ asset, free, locked }) => ({
      asset: asset.toUpperCase(),
      free: decimal(free),
      locked: decimal(locked),
    }))
    .filter(({ free, locked }) => free !== "0" || locked !== "0")
    .sort((a, b) => (a.asset < b.asset ? -1 : a.asset > b.asset ? 1 : 0));
}

/** The deposit address of the account in one network (E05): `null` when the exchange holds none there. */
export async function readDepositAddress(
  id: ExchangeId,
  exchange: CcxtExchange,
  coin: string,
  network: string,
): Promise<DepositAddress> {
  return readDeposit(id, exchange, caller(exchange), coin, network);
}
