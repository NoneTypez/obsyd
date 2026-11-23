// A withdrawal from an exchange account to a wallet (E06, ADR 0065). The core decides the withdrawal and permits
// exactly it inside a run; the sidecar writes it into the fields of each exchange's own API, as the core reads
// them back from the request it signs (`signer/exchange/withdraw.rs`): the coin, the address and the amount stay
// the core's text, the network is the exchange's own name of the core's network code (ccxt knows it; the core
// checks it against the names it knows), the core's id of the request goes wherever the exchange takes one so
// that a repeated request is one withdrawal. Always on chain, never with a memo, never an inner transfer.
// HTX has no withdrawals in v1: its signature does not cover the body.
import { ErrorCode, RpcFailure } from "../rpc.ts";
import type { CcxtExchange, ExchangeId } from "./create.ts";
import { DEPOSIT_NETWORKS } from "./deposit.ts";
import type { Call } from "./read.ts";

/** The withdrawal as the core sends it: a unified network code of ccxt, the amount as plain decimal text. */
export interface WithdrawInput {
  coin: string;
  network: string;
  address: string;
  amount: string;
  /** The core's id of the request (letters and digits). */
  clientId: string;
}

/** What the exchange says: its id of the withdrawal request. */
export interface Withdrawal {
  id: string;
}

const AMOUNT = /^\d{1,40}(\.\d{1,40})?$/;

/** The withdrawal of `exchange.withdraw`, checked field by field: nothing else reaches ccxt. An address is
 * letters and digits (and `-`, `_` of base64url): a `:` would start a tag at OKX. */
export function parseWithdrawal(raw: unknown): WithdrawInput {
  if (typeof raw !== "object" || raw === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const { coin, network, address, amount, clientId, ...rest } = raw as Record<string, unknown>;
  const ok =
    Object.keys(rest).length === 0 &&
    typeof coin === "string" &&
    /^[A-Z0-9]{1,20}$/.test(coin) &&
    typeof network === "string" &&
    DEPOSIT_NETWORKS.includes(network) &&
    typeof address === "string" &&
    /^[A-Za-z0-9_-]{20,120}$/.test(address) &&
    typeof amount === "string" &&
    AMOUNT.test(amount) &&
    typeof clientId === "string" &&
    /^[a-z0-9]{8,24}$/.test(clientId);
  if (!ok) throw new RpcFailure(ErrorCode.InvalidParams);
  return { coin, network, address, amount, clientId };
}

type Params = Record<string, string | number>;
type Build = (w: WithdrawInput, chain: string, nowMs: number) => Params;

const binanceLike = (network: string, walletType: string): Build => {
  return (w, chain) => ({
    coin: w.coin,
    [network]: chain,
    address: w.address,
    amount: w.amount,
    withdrawOrderId: w.clientId,
    ...(walletType === "" ? {} : { walletType }),
  });
};

const BUILD: Record<Exclude<ExchangeId, "htx">, { method: string; build: Build }> = {
  // `walletType` 0: the spot wallet, the one the balances are read from.
  binance: { method: "sapiPostCapitalWithdrawApply", build: binanceLike("network", "0") },
  mexc: { method: "spotPrivatePostCapitalWithdraw", build: binanceLike("netWork", "") },
  // `walletType` 1: the fund account, which BingX tops up from the spot account.
  bingx: {
    method: "walletsV1PrivatePostCapitalWithdrawApply",
    build: binanceLike("network", "1"),
  },
  bybit: {
    method: "privatePostV5AssetWithdrawCreate",
    // `forceChain` 1: on chain even to an address Bybit knows as its own. The time is a number in Bybit's body.
    build: (w, chain, nowMs) => ({
      coin: w.coin,
      chain,
      address: w.address,
      amount: w.amount,
      timestamp: nowMs,
      forceChain: 1,
      accountType: "UTA",
      requestId: w.clientId,
    }),
  },
  okx: {
    method: "privatePostAssetWithdrawal",
    // `dest` 4: on chain. OKX names a network together with its coin.
    build: (w, chain) => ({
      ccy: w.coin,
      amt: w.amount,
      dest: "4",
      toAddr: w.address,
      chain: `${w.coin}-${chain}`,
      clientId: w.clientId,
    }),
  },
  kucoin: {
    method: "privatePostWithdrawals",
    build: (w, chain) => ({
      currency: w.coin,
      toAddress: w.address,
      amount: w.amount,
      withdrawType: "ADDRESS",
      chain: chain.toLowerCase(),
    }),
  },
  gate: {
    method: "privateWithdrawalsPostWithdrawals",
    build: (w, chain) => ({
      currency: w.coin,
      address: w.address,
      amount: w.amount,
      chain,
      withdraw_order_id: w.clientId,
    }),
  },
};

/** Names ccxt does not hold in the exchange's own spelling. */
const OWN_NAMES: Partial<Record<ExchangeId, Record<string, string>>> = {
  okx: { OPTIMISM: "Optimism" },
};

/** ccxt's name of the network on the exchange; without one, the code itself (the exchange then refuses it). */
function chainOf(id: ExchangeId, exchange: CcxtExchange, w: WithdrawInput): string {
  const own = OWN_NAMES[id]?.[w.network];
  if (own !== undefined) return own;
  const toId = exchange.networkCodeToId as (code: string, currency?: string) => unknown;
  const chain = toId.call(exchange, w.network, w.coin);
  const name = typeof chain === "string" && chain !== "" ? chain : w.network;
  return id === "bybit" ? name.toUpperCase() : name;
}

/** The implicit ccxt method and its parameters for `withdrawal` on `id`; HTX is refused. */
export function withdrawCall(
  id: ExchangeId,
  exchange: CcxtExchange,
  withdrawal: WithdrawInput,
  nowMs: number,
): { method: string; params: Params } {
  if (id === "htx") throw new RpcFailure(ErrorCode.OperationNotAllowed);
  const { method, build } = BUILD[id];
  return { method, params: build(withdrawal, chainOf(id, exchange, withdrawal), nowMs) };
}

function field(reply: unknown, ...path: (string | number)[]): unknown {
  let node = reply;
  for (const key of path) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string | number, unknown>)[key];
  }
  return node;
}

const ID_PATH: Record<Exclude<ExchangeId, "htx">, (string | number)[]> = {
  binance: ["id"],
  mexc: ["id"],
  bingx: ["data", "id"],
  bybit: ["result", "id"],
  okx: ["data", 0, "wdId"],
  kucoin: ["data", "withdrawalId"],
  gate: ["id"],
};

/** Reads the exchange's answer to a withdrawal. An answer without the id of the request is a refusal. */
export function readWithdrawal(id: ExchangeId, reply: unknown): Withdrawal {
  if (id === "htx") throw new RpcFailure(ErrorCode.OperationNotAllowed);
  const found = field(reply, ...ID_PATH[id]);
  const text = typeof found === "number" ? String(found) : found;
  if (typeof text !== "string" || text === "") throw new RpcFailure(ErrorCode.ExchangeRefused);
  return { id: text };
}

/** Asks the exchange for `withdrawal` through its own API; the core signs it inside the run. */
export async function submitWithdrawal(
  id: ExchangeId,
  exchange: CcxtExchange,
  call: Call,
  withdrawal: WithdrawInput,
  nowMs: number,
): Promise<Withdrawal> {
  const { method, params } = withdrawCall(id, exchange, withdrawal, nowMs);
  return readWithdrawal(id, await call(method, params));
}
