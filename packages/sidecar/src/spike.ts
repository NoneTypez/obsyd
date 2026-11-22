// The method of the signing spike (T00f, ADR 0028): one private request to an exchange, signed by the core.
// Only the core calls it, with the address of a stub exchange in tests. E01 replaces it with real methods.
import {
  createExchange,
  type ExchangeId,
  isExchangeId as isSpikeExchange,
} from "./exchange/create.ts";
import { type CoreSign, delegateSigning } from "./exchange/delegate.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

interface SpikeParams {
  exchange: ExchangeId;
  account: string;
  baseUrl: string;
}

type Balance = (exchange: ReturnType<typeof createExchange>) => Promise<unknown>;

const BALANCE: Partial<Record<ExchangeId, Balance>> = {
  binance: (exchange) => exchange.privateGetAccount(),
  bybit: (exchange) => exchange.privateGetV5AccountWalletBalance({ accountType: "UNIFIED" }),
  okx: (exchange) => exchange.privateGetAccountBalance({ ccy: "BTC" }),
};

function parseParams(params: unknown): SpikeParams {
  if (typeof params !== "object" || params === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const { exchange, account, baseUrl } = params as Record<string, unknown>;
  if (typeof account !== "string" || typeof baseUrl !== "string" || !/^https?:\/\//.test(baseUrl)) {
    throw new RpcFailure(ErrorCode.InvalidParams);
  }
  if (!isSpikeExchange(exchange)) throw new RpcFailure(ErrorCode.UnsupportedExchange);
  return { exchange, account, baseUrl };
}

export function spikeHandlers(sign: CoreSign): Record<string, Handler> {
  return {
    "spike.privateBalance": async (params) => {
      const { exchange: id, account, baseUrl } = parseParams(params);
      const exchange = createExchange(id, baseUrl);
      delegateSigning(exchange, { exchange: id, account, sign });
      try {
        await BALANCE[id]?.(exchange);
      } catch (error) {
        if (error instanceof RpcFailure) throw error;
        throw new RpcFailure(ErrorCode.ExchangeRefused);
      }
      return { accepted: true };
    },
  };
}
