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
import { readBalances, readDepositAddress, readPermissions } from "./read.ts";

interface Params {
  exchange: ExchangeId;
  account: string;
  baseUrl?: string;
}

const KEYS = new Set(["exchange", "account", "baseUrl"]);
const DEPOSIT_KEYS = new Set([...KEYS, "coin", "network"]);

interface DepositParams extends Params {
  coin: string;
  network: string;
}

/** The parameters of `exchange.depositAddress`: those of an account and a coin and a network code of the core. */
function parseDeposit(raw: unknown): DepositParams {
  if (typeof raw !== "object" || raw === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const { coin, network, ...rest } = raw as Record<string, unknown>;
  const known = Object.keys(raw).every((key) => DEPOSIT_KEYS.has(key));
  const coinOk = typeof coin === "string" && /^[A-Z0-9]{1,12}$/.test(coin);
  const networkOk = typeof network === "string" && DEPOSIT_NETWORKS.includes(network);
  if (!known || !coinOk || !networkOk) throw new RpcFailure(ErrorCode.InvalidParams);
  return { ...parseParams(rest), coin: coin as string, network: network as string };
}

function parseParams(params: unknown): Params {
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

function signedExchange(params: Params, sign: CoreSign) {
  const exchange = createExchange(params.exchange, params.baseUrl);
  delegateSigning(exchange, { exchange: params.exchange, account: params.account, sign });
  return exchange;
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
