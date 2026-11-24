// The reads of each exchange (E01, ADR 0059): the permissions of the key and the spot balances, through ccxt's
// implicit API (no market loading) and the raw answers, so amounts stay exact text. The shapes are the ones the
// exchanges document; anything else is refused. The core signs these paths only (its list of reads).
import { ErrorCode, RpcFailure } from "../rpc.ts";
import type { ExchangeId } from "./create.ts";
import { add, subtract } from "./decimal.ts";
import type { Call, Reader, SpotBalance } from "./read.ts";

type Json = Record<string, unknown>;

function refused(): never {
  throw new RpcFailure(ErrorCode.ExchangeRefused);
}

export function object(value: unknown): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) refused();
  return value as Json;
}

export function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) refused();
  return value;
}

function text(value: unknown): string {
  if (typeof value !== "string") refused();
  return value;
}

function flag(value: unknown): boolean {
  if (typeof value !== "boolean") refused();
  return value;
}

/** Rows of `{asset, free, locked}` under the names an exchange uses. */
export function rows(items: unknown, asset: string, free: string, locked: string): SpotBalance[] {
  return list(items).map((item) => {
    const row = object(item);
    return { asset: text(row[asset]), free: text(row[free]), locked: text(row[locked]) };
  });
}

/** A comma list of permission names (OKX, KuCoin). */
function names(value: unknown): string[] {
  return text(value)
    .split(",")
    .map((name) => name.trim());
}

const binance: Reader = {
  async permissions(call) {
    const r = object(await call("sapiGetAccountApiRestrictions"));
    return {
      read: flag(r.enableReading),
      spot: flag(r.enableSpotAndMarginTrading ?? false),
      withdraw: flag(r.enableWithdrawals ?? false),
    };
  },
  async balances(call) {
    const account = object(await call("privateGetAccount", { omitZeroBalances: "true" }));
    return rows(account.balances, "asset", "free", "locked");
  },
};

const bybit: Reader = {
  async permissions(call) {
    const result = object(object(await call("privateGetV5UserQueryApi")).result);
    const granted = object(result.permissions);
    const writable = result.readOnly === 0;
    const has = (group: string, name: string) => list(granted[group] ?? []).includes(name);
    return {
      read: true,
      spot: writable && has("Spot", "SpotTrade"),
      withdraw: writable && has("Wallet", "Withdraw"),
    };
  },
  async balances(call) {
    const answer = object(
      await call("privateGetV5AccountWalletBalance", { accountType: "UNIFIED" }),
    );
    return list(object(answer.result).list).flatMap((account) =>
      list(object(account).coin).map((item) => {
        const coin = object(item);
        const locked = text(coin.locked ?? "0");
        return { asset: text(coin.coin), free: subtract(coin.walletBalance, locked), locked };
      }),
    );
  },
};

const okx: Reader = {
  async permissions(call) {
    const perm = names(object(list(object(await call("privateGetAccountConfig")).data)[0]).perm);
    return {
      read: perm.includes("read_only"),
      spot: perm.includes("trade"),
      withdraw: perm.includes("withdraw"),
    };
  },
  async balances(call) {
    const data = list(object(await call("privateGetAccountBalance")).data);
    return data.flatMap((account) => rows(object(account).details, "ccy", "availBal", "frozenBal"));
  },
};

const kucoin: Reader = {
  async permissions(call) {
    const granted = names(object(object(await call("privateGetUserApiKey")).data).permission);
    return {
      read: granted.includes("General"),
      spot: granted.includes("Spot"),
      withdraw: granted.includes("Withdrawal"),
    };
  },
  async balances(call) {
    const data = object(await call("privateGetAccounts", { type: "trade" })).data;
    return rows(data, "currency", "available", "holds");
  },
};

/** Gate and HTX do not report the permissions of a key: a read that works proves read. */
function readProves(reader: Pick<Reader, "balances">): Reader["permissions"] {
  return async (call) => {
    await reader.balances(call);
    return { read: true, spot: null, withdraw: null };
  };
}

const gateBalances = async (call: Call) =>
  rows(await call("privateSpotGetAccounts"), "currency", "available", "locked");

const mexc: Reader = {
  async permissions(call) {
    const account = object(await call("spotPrivateGetAccount"));
    return { read: true, spot: flag(account.canTrade), withdraw: flag(account.canWithdraw) };
  },
  async balances(call) {
    return rows(object(await call("spotPrivateGetAccount")).balances, "asset", "free", "locked");
  },
};

const bingx: Reader = {
  async permissions(call) {
    const data = object(object(await call("accountV1PrivateGetAccountApiPermissions")).data);
    const granted = list(data.permissions);
    return { read: granted.includes(2), spot: granted.includes(1), withdraw: granted.includes(5) };
  },
  async balances(call) {
    const data = object(object(await call("spotV1PrivateGetAccountBalance")).data);
    return rows(data.balances, "asset", "free", "locked");
  },
};

/** HTX: the working spot account, then its balance rows, `trade` (free) and `frozen` (locked). */
async function htxBalances(call: Call): Promise<SpotBalance[]> {
  const accounts = list(object(await call("spotPrivateGetV1AccountAccounts")).data).map(object);
  const spot = accounts.find((account) => account.type === "spot" && account.state === "working");
  if (spot === undefined) return [];
  const id = String(spot.id);
  if (!/^\d+$/.test(id)) refused();
  const answer = object(
    await call("spotPrivateGetV1AccountAccountsAccountIdBalance", { "account-id": id }),
  );
  const totals = new Map<string, { free: string; locked: string }>();
  for (const item of list(object(answer.data).list)) {
    const row = object(item);
    const asset = text(row.currency);
    const total = totals.get(asset) ?? { free: "0", locked: "0" };
    if (row.type === "trade") total.free = add(total.free, row.balance);
    else if (row.type === "frozen") total.locked = add(total.locked, row.balance);
    totals.set(asset, total);
  }
  return [...totals].map(([asset, total]) => ({ asset, ...total }));
}

export const READERS: Record<ExchangeId, Reader> = {
  binance,
  bybit,
  okx,
  kucoin,
  gate: { permissions: readProves({ balances: gateBalances }), balances: gateBalances },
  mexc,
  bingx,
  htx: { permissions: readProves({ balances: htxBalances }), balances: htxBalances },
};
