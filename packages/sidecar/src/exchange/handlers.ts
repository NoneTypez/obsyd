// The exchange methods of protocol v1 (E01, ADR 0059): the core asks, the sidecar reads the exchange through
// ccxt, and every private request is signed by the core (ADR 0028). The sidecar never holds a key: the account
// is a name the core resolves. `baseUrl` (an origin) points ccxt at a stub exchange or a test network; the core
// still signs only for the hosts its policy names.

import { ErrorCode, type Handler, RpcFailure } from "../rpc.ts";
import { createExchange, type ExchangeId, isExchangeId } from "./create.ts";
import type { CoreSign } from "./delegate.ts";
import { delegateSigning } from "./delegate.ts";
import { DEPOSIT_NETWORKS } from "./deposit.ts";
import { classify } from "./errors.ts";
import { readMarket } from "./market.ts";
import { type OrderInput, placeOrder } from "./order.ts";
import { caller, readBalances, readDepositAddress, readPermissions } from "./read.ts";
import { parseWithdrawal, submitWithdrawal, type WithdrawInput } from "./withdraw.ts";

export interface Params {
  exchange: ExchangeId;
  account: string;
  baseUrl?: string;
}

export const KEYS = new Set(["exchange", "account", "baseUrl"]);
const DEPOSIT_KEYS = new Set([...KEYS, "coin", "network"]);

interface DepositParams extends Params {
  coin: string;
  network: string;
}

/** The parameters of `exchange.depositAddress`: those of an account and a coin and a network code of the core. */
export function parseDeposit(raw: unknown): DepositParams {
  if (typeof raw !== "object" || raw === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const { coin, network, ...rest } = raw as Record<string, unknown>;
  const known = Object.keys(raw).every((key) => DEPOSIT_KEYS.has(key));
  const coinOk = typeof coin === "string" && /^[A-Z0-9]{1,12}$/.test(coin);
  const networkOk = typeof network === "string" && DEPOSIT_NETWORKS.includes(network);
  if (!known || !coinOk || !networkOk) throw new RpcFailure(ErrorCode.InvalidParams);
  return { ...parseParams(rest), coin: coin as string, network: network as string };
}

export function parseParams(params: unknown): Params {
  if (typeof params !== "object" || params === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const record = params as Record<string, unknown>;
  const { exchange, account, baseUrl } = record;
  const known = Object.keys(record).every((key) => KEYS.has(key));
  const origin =
    baseUrl === undefined || (typeof baseUrl === "string" && /^https?:\/\/[^/]+\/?$/.test(baseUrl));
  if (!known || typeof account !== "string" || account === "" || !origin) {
    throw new RpcFailure(ErrorCode.InvalidParams);
  }
  if (!isExchangeId(exchange)) throw new RpcFailure(ErrorCode.UnsupportedExchange);
  return { exchange, account, ...(baseUrl === undefined ? {} : { baseUrl: baseUrl as string }) };
}

export function signedExchange(params: Params, sign: CoreSign, run?: string) {
  const exchange = createExchange(params.exchange, params.baseUrl);
  const delegation = { exchange: params.exchange, account: params.account, sign };
  delegateSigning(exchange, run === undefined ? delegation : { ...delegation, run });
  return exchange;
}

const ORDER_KEYS = new Set([...KEYS, "run", "order"]);
export const AMOUNT = /^\d{1,40}(\.\d{1,40})?$/;

/** The order of `exchange.order`, checked field by field: nothing else reaches ccxt. */
function parseOrder(raw: unknown): OrderInput {
  if (typeof raw !== "object" || raw === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const { symbol, side, kind, amount, price, clientId, ...rest } = raw as Record<string, unknown>;
  const ok =
    Object.keys(rest).length === 0 &&
    typeof symbol === "string" &&
    /^[A-Z0-9]{1,20}[-_]?[A-Z0-9]{1,20}$/.test(symbol) &&
    (side === "buy" || side === "sell") &&
    (kind === "market" || kind === "limit") &&
    typeof amount === "string" &&
    AMOUNT.test(amount) &&
    (kind === "market" ? price === undefined : typeof price === "string" && AMOUNT.test(price)) &&
    typeof clientId === "string" &&
    /^[a-z0-9]{8,24}$/.test(clientId);
  if (!ok) throw new RpcFailure(ErrorCode.InvalidParams);
  const order: OrderInput = { symbol, side, kind, amount, clientId };
  return price === undefined ? order : { ...order, price: price as string };
}

function parseOrderParams(raw: unknown): Params & { run: string; order: OrderInput } {
  if (typeof raw !== "object" || raw === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const { run, order, ...rest } = raw as Record<string, unknown>;
  const known = Object.keys(raw).every((key) => ORDER_KEYS.has(key));
  if (!known || typeof run !== "string" || run === "")
    throw new RpcFailure(ErrorCode.InvalidParams);
  return { ...parseParams(rest), run, order: parseOrder(order) };
}

const WITHDRAW_KEYS = new Set([...KEYS, "run", "withdrawal"]);

/** `exchange.withdraw`: an account, the run that permits the withdrawal, and the withdrawal. */
function parseWithdrawParams(raw: unknown): Params & { run: string; withdrawal: WithdrawInput } {
  if (typeof raw !== "object" || raw === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const { run, withdrawal, ...rest } = raw as Record<string, unknown>;
  const known = Object.keys(raw).every((key) => WITHDRAW_KEYS.has(key));
  if (!known || typeof run !== "string" || run === "")
    throw new RpcFailure(ErrorCode.InvalidParams);
  return { ...parseParams(rest), run, withdrawal: parseWithdrawal(withdrawal) };
}

/** `exchange.market`: no account (public data), a symbol in the exchange's form. */
function parseMarket(raw: unknown): { exchange: ExchangeId; baseUrl?: string; symbol: string } {
  if (typeof raw !== "object" || raw === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const { symbol, ...rest } = raw as Record<string, unknown>;
  if (typeof symbol !== "string" || !/^[A-Z0-9]{1,20}[-_]?[A-Z0-9]{1,20}$/.test(symbol)) {
    throw new RpcFailure(ErrorCode.InvalidParams);
  }
  const { exchange, baseUrl } = parseParams({ ...rest, account: "public" });
  return { exchange, symbol, ...(baseUrl === undefined ? {} : { baseUrl }) };
}

export function exchangeHandlers(sign: CoreSign): Record<string, Handler> {
  return {
    "exchange.checkKey": async (raw) => {
      const params = parseParams(raw);
      try {
        return {
          permissions: await readPermissions(params.exchange, signedExchange(params, sign)),
        };
      } catch (error) {
        throw classify(error);
      }
    },
    "exchange.depositAddress": async (raw) => {
      const params = parseDeposit(raw);
      try {
        const exchange = signedExchange(params, sign);
        return await readDepositAddress(params.exchange, exchange, params.coin, params.network);
      } catch (error) {
        throw classify(error);
      }
    },
    "exchange.order": async (raw) => {
      const params = parseOrderParams(raw);
      try {
        const exchange = signedExchange(params, sign, params.run);
        return await placeOrder(params.exchange, caller(exchange), params.order);
      } catch (error) {
        throw classify(error);
      }
    },
    "exchange.withdraw": async (raw) => {
      const params = parseWithdrawParams(raw);
      try {
        const exchange = signedExchange(params, sign, params.run);
        const call = caller(exchange);
        return await submitWithdrawal(
          params.exchange,
          exchange,
          call,
          params.withdrawal,
          Date.now(),
        );
      } catch (error) {
        throw classify(error);
      }
    },
    "exchange.market": async (raw) => {
      const params = parseMarket(raw);
      try {
        const exchange = createExchange(params.exchange, params.baseUrl);
        return await readMarket(params.exchange, caller(exchange), params.symbol);
      } catch (error) {
        throw classify(error);
      }
    },
    "exchange.balance": async (raw) => {
      const params = parseParams(raw);
      try {
        return { balances: await readBalances(params.exchange, signedExchange(params, sign)) };
      } catch (error) {
        throw classify(error);
      }
    },
  };
}
