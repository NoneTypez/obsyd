// The terms of a withdrawal on an exchange (B01, ADR 0067; Q80 item 2): the fee the exchange takes, the smallest
// amount, the step of an amount and whether the exchange pays out in the network now — for one coin in one network
// of the core. Read with the account's key and the raw answer; what KuCoin and Gate keep public is read without the
// core (`open`: a request the core would not sign). Amounts stay exact text. A network the answer does not list is `null`: the core then does not withdraw there.
import { ErrorCode, RpcFailure } from "../rpc.ts";
import type { CcxtExchange, ExchangeId } from "./create.ts";
import { decimal } from "./decimal.ts";
import { matches, networkId, type Query } from "./deposit.ts";
import type { Call } from "./read.ts";

export interface WithdrawTerms {
  fee: string;
  min: string;
  /** The step of an amount; `null` when the exchange does not say. */
  step: string | null;
  enabled: boolean;
}

type Json = Record<string, unknown>;

function refused(): never {
  throw new RpcFailure(ErrorCode.ExchangeRefused);
}

function object(value: unknown): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) refused();
  return value as Json;
}

function list(value: unknown): Json[] {
  if (!Array.isArray(value)) refused();
  return value.map(object);
}

/** `8` → `0.00000001`: the step of an amount with that many decimals. */
function stepOfDecimals(value: unknown): string | null {
  const count = typeof value === "string" ? Number(value) : value;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > 30) return null;
  return count === 0 ? "1" : `0.${"0".repeat(count - 1)}1`;
}

/** A step the exchange gives as an amount (`0.00000001`); zero or nothing means it does not say. */
function stepOfAmount(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  const step = decimal(value);
  return step === "0" ? null : step;
}

const truthy = (value: unknown) =>
  value === true || value === "true" || value === "1" || value === 1;

/** The entry of `items` whose `field` names the network. */
function entryOf(query: Query, items: Json[], field: string): Json | undefined {
  return items.find((item) => matches(query, item[field]));
}

/** Binance, MEXC and BingX: a list of coins, each with its `networkList`. */
function capital(query: Query, coins: Json[], field: string, step: (n: Json) => string | null) {
  const coin = coins.find((item) => item.coin === query.coin);
  const network = coin && entryOf(query, list(coin.networkList), field);
  if (!network) return null;
  return {
    fee: decimal(network.withdrawFee),
    min: decimal(network.withdrawMin),
    step: step(network),
    enabled: truthy(network.withdrawEnable) && coin.withdrawAllEnable !== false,
  };
}

type Params = Record<string, string | number>;

/** The signed read of the terms of `coin` on each exchange (Gate and KuCoin read the rest publicly). */
const SIGNED: Record<Exclude<ExchangeId, "htx" | "kucoin">, (coin: string) => [string, Params]> = {
  binance: () => ["sapiGetCapitalConfigGetall", {}],
  mexc: () => ["spotPrivateGetCapitalConfigGetall", {}],
  bingx: () => ["walletsV1PrivateGetCapitalConfigGetall", {}],
  bybit: (coin) => ["privateGetV5AssetCoinQueryInfo", { coin }],
  okx: (ccy) => ["privateGetAssetCurrencies", { ccy }],
  gate: (currency) => ["privateWalletGetWithdrawStatus", { currency }],
};

/** The signed calls the terms of `coin` on `id` take: the method and its parameters (none for KuCoin). */
export function termsCalls(id: ExchangeId, coin: string): { method: string; params: Params }[] {
  if (id === "htx" || id === "kucoin") return [];
  const [method, params] = SIGNED[id](coin);
  return [{ method, params }];
}

/** The signed calls of the account, and the public ones. */
interface Calls {
  call: Call;
  open: Call;
}

type Reader = (calls: Calls, query: Query) => Promise<WithdrawTerms | null>;

const READERS: Record<Exclude<ExchangeId, "htx">, Reader> = {
  async binance({ call }, q) {
    const coins = list(await call(...SIGNED.binance(q.coin)));
    return capital(q, coins, "network", (n) => stepOfAmount(n.withdrawIntegerMultiple));
  },
  async mexc({ call }, q) {
    const coins = list(await call(...SIGNED.mexc(q.coin)));
    return capital(q, coins, "netWork", (n) => stepOfAmount(n.withdrawIntegerMultiple));
  },
  async bingx({ call }, q) {
    const coins = list(object(await call(...SIGNED.bingx(q.coin))).data);
    return capital(q, coins, "network", (n) => stepOfDecimals(n.withdrawPrecision));
  },
  async bybit({ call }, q) {
    const result = object(object(await call(...SIGNED.bybit(q.coin))).result);
    const coin = list(result.rows).find((row) => row.coin === q.coin);
    const chain = coin && entryOf(q, list(coin.chains), "chain");
    if (!chain) return null;
    return {
      fee: decimal(chain.withdrawFee),
      min: decimal(chain.withdrawMin),
      step: stepOfDecimals(chain.minAccuracy),
      enabled: truthy(chain.chainWithdraw),
    };
  },
  async okx({ call }, q) {
    const data = list(object(await call(...SIGNED.okx(q.coin))).data);
    const chain = entryOf(
      q,
      data.filter((row) => row.ccy === q.coin),
      "chain",
    );
    if (!chain) return null;
    return {
      fee: decimal(chain.fee ?? chain.minFee),
      min: decimal(chain.minWd),
      step: stepOfDecimals(chain.wdTickSz),
      enabled: truthy(chain.canWd),
    };
  },
  async kucoin({ open }, q) {
    const data = object(
      object(await open("publicGetCurrenciesCurrency", { currency: q.coin })).data,
    );
    const chain = entryOf(q, list(data.chains), "chainId");
    if (!chain) return null;
    return {
      fee: decimal(chain.withdrawalMinFee),
      min: decimal(chain.withdrawalMinSize),
      step: stepOfDecimals(chain.withdrawPrecision),
      enabled: truthy(chain.isWithdrawEnabled),
    };
  },
  async gate({ call, open }, q) {
    const status = list(await call(...SIGNED.gate(q.coin))).find((row) => row.currency === q.coin);
    const currency = object(await open("publicSpotGetCurrenciesCurrency", { currency: q.coin }));
    const chain = entryOf(q, list(currency.chains), "name");
    const fees = status && object(status.withdraw_fix_on_chains);
    const name = chain && Object.keys(fees ?? {}).find((key) => matches(q, key));
    if (!status || !chain || !fees || name === undefined) return null;
    return {
      fee: decimal(fees[name]),
      min: decimal(status.withdraw_amount_mini),
      step: null,
      enabled: chain.withdraw_disabled === false && currency.withdraw_disabled !== true,
    };
  },
};

/** The terms of withdrawing `coin` in `network` (a unified ccxt code) from `id`; HTX has no withdrawals. */
export async function readWithdrawTerms(
  id: ExchangeId,
  exchange: CcxtExchange,
  calls: Calls,
  coin: string,
  network: string,
): Promise<WithdrawTerms | null> {
  if (id === "htx") throw new RpcFailure(ErrorCode.OperationNotAllowed);
  return READERS[id](calls, { coin, network, id: networkId(exchange, network) });
}
