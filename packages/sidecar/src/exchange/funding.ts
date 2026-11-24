// The funding account of OKX and KuCoin (E10, ADR 0068). Both exchanges pay a withdrawal only from it (OKX
// "funding", KuCoin "main"), while orders and the balances of E04 use the trading account, and a deposit from a
// wallet lands on it. The sidecar reads its balances (a read the core signs outside a run) and writes a transfer
// from the trading account to it in the fields the core reads back from the request it signs
// (`signer/exchange/transfer.rs`): the same account, only that direction, the coin and the amount as the core gave
// them and the core's id of the request, on which both exchanges refuse a repeat. The core signs a transfer only
// inside the run of the withdrawal it tops up.
import { ErrorCode, RpcFailure } from "../rpc.ts";
import type { CcxtExchange, ExchangeId } from "./create.ts";
import { type Call, caller, normalized, type SpotBalance } from "./read.ts";
import { list, object, rows } from "./readers.ts";

/** A transfer as the core sends it: the amount as plain decimal text, the core's id of the request. */
export interface TransferInput {
  coin: string;
  amount: string;
  clientId: string;
}

/** What the exchange says: its id of the transfer. */
export interface Transfer {
  id: string;
}

type Funding = "okx" | "kucoin";

const FUNDING: Record<Funding, (call: Call) => Promise<SpotBalance[]>> = {
  okx: async (call) =>
    rows(object(await call("privateGetAssetBalances")).data, "ccy", "availBal", "frozenBal"),
  kucoin: async (call) =>
    rows(
      object(await call("privateGetAccounts", { type: "main" })).data,
      "currency",
      "available",
      "holds",
    ),
};

/** Whether `id` has a funding account apart from the trading one (OKX, KuCoin). */
export function hasFunding(id: ExchangeId): id is Funding {
  return id === "okx" || id === "kucoin";
}

/** The balances of the funding account, as `readBalances` gives the trading ones. */
export async function readFunding(id: ExchangeId, exchange: CcxtExchange): Promise<SpotBalance[]> {
  if (!hasFunding(id)) throw new RpcFailure(ErrorCode.OperationNotAllowed);
  return normalized(await FUNDING[id](caller(exchange)));
}

const AMOUNT = /^\d{1,40}(\.\d{1,40})?$/;

/** The transfer of `exchange.transfer`, checked field by field: nothing else reaches ccxt. */
export function parseTransfer(raw: unknown): TransferInput {
  if (typeof raw !== "object" || raw === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const { coin, amount, clientId, ...rest } = raw as Record<string, unknown>;
  const ok =
    Object.keys(rest).length === 0 &&
    typeof coin === "string" &&
    /^[A-Z0-9]{1,20}$/.test(coin) &&
    typeof amount === "string" &&
    AMOUNT.test(amount) &&
    /[1-9]/.test(amount) &&
    typeof clientId === "string" &&
    /^[a-z0-9]{8,24}$/.test(clientId);
  if (!ok) throw new RpcFailure(ErrorCode.InvalidParams);
  return { coin, amount, clientId };
}

type Params = Record<string, string>;

const BUILD: Record<Funding, { method: string; build: (t: TransferInput) => Params }> = {
  // `type` 0: inside the account (no sub-account); 18 the trading account, 6 the funding account.
  okx: {
    method: "privatePostAssetTransfer",
    build: (t) => ({
      ccy: t.coin,
      amt: t.amount,
      type: "0",
      from: "18",
      to: "6",
      clientId: t.clientId,
    }),
  },
  // ccxt's classic transfer (`transferClassic`): the flex transfer of KuCoin, inside the account, trade to main.
  kucoin: {
    method: "privatePostAccountsUniversalTransfer",
    build: (t) => ({
      clientOid: t.clientId,
      currency: t.coin,
      amount: t.amount,
      type: "INTERNAL",
      fromAccountType: "TRADE",
      toAccountType: "MAIN",
    }),
  },
};

/** The implicit ccxt method and its parameters for `transfer` on `id`; other exchanges are refused. */
export function transferCall(
  id: ExchangeId,
  transfer: TransferInput,
): { method: string; params: Params } {
  if (!hasFunding(id)) throw new RpcFailure(ErrorCode.OperationNotAllowed);
  const { method, build } = BUILD[id];
  return { method, params: build(transfer) };
}

/** Reads the exchange's answer to a transfer. An answer without the id of the transfer is a refusal. */
export function readTransfer(id: ExchangeId, reply: unknown): Transfer {
  if (!hasFunding(id)) throw new RpcFailure(ErrorCode.OperationNotAllowed);
  let found: unknown;
  try {
    const data = object(reply).data;
    found = id === "okx" ? object(list(data)[0]).transId : object(data).orderId;
  } catch {
    found = undefined;
  }
  if (typeof found !== "string" || found === "") throw new RpcFailure(ErrorCode.ExchangeRefused);
  return { id: found };
}

/** Asks the exchange for `transfer` through its own API; the core signs it inside the run. */
export async function submitTransfer(
  id: ExchangeId,
  call: Call,
  transfer: TransferInput,
): Promise<Transfer> {
  const { method, params } = transferCall(id, transfer);
  return readTransfer(id, await call(method, params));
}
