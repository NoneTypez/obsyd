// The deposit address of an account in one network (E05, ADR 0063), read with the account's own key through
// ccxt's implicit API and the raw answer. The core names the network by a unified ccxt code (`ERC20`, `ARBONE`,
// `TON`…); ccxt gives each exchange's own id for it, and an answer that lists several networks is matched on
// that id or a known name of the network. A network the answer does not hold is not found (null), not an error.
import { ErrorCode, RpcFailure } from "../rpc.ts";
import type { CcxtExchange, ExchangeId } from "./create.ts";
import type { Call } from "./read.ts";

export interface DepositAddress {
  address: string | null;
  memo: string | null;
}

type Json = Record<string, unknown>;

const NOT_FOUND: DepositAddress = { address: null, memo: null };

/** Names exchanges give a network, besides ccxt's id, in the normalized form of `normal`. */
const ALIASES: Record<string, string[]> = {
  ERC20: ["eth", "erc20", "ethereum"],
  BEP20: ["bsc", "bep20", "bnbsmartchain", "bep20bsc"],
  ARBONE: ["arbitrum", "arbitrumone", "arb", "arbi", "arbone", "arbevm", "arbieth"],
  OPTIMISM: ["optimism", "op", "opeth", "optimismeth", "opt"],
  BASE: ["base", "baseevm", "baseeth"],
  BTC: ["btc", "bitcoin"],
  SOL: ["sol", "solana"],
  ATOM: ["atom", "cosmos", "cosmoshub"],
  TON: ["ton", "toncoin"],
  SUI: ["sui"],
};

export const DEPOSIT_NETWORKS = Object.keys(ALIASES);

function refused(): never {
  throw new RpcFailure(ErrorCode.ExchangeRefused);
}

function object(value: unknown): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) refused();
  return value as Json;
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) refused();
  return value;
}

/** Text or nothing: an empty or missing field is nothing; any other type is a refused answer. */
function optional(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") refused();
  return value;
}

const normal = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The names one network may have in an answer: the whole name, after a `COIN-` prefix, inside parentheses. */
function namesOf(chain: string, coin: string): string[] {
  const names = [chain];
  if (chain.toUpperCase().startsWith(`${coin.toUpperCase()}-`))
    names.push(chain.slice(coin.length + 1));
  const inner = /\(([^)]*)\)/.exec(chain)?.[1];
  if (inner !== undefined) names.push(inner);
  return names.map(normal);
}

export interface Query {
  coin: string;
  network: string;
  id: string;
}

/** Whether `chain` (a field of an answer) names the network of `query`: ccxt's id of it or a known name. */
export function matches(query: Query, chain: unknown): boolean {
  const name = optional(chain);
  if (name === null) return false;
  const wanted = new Set([normal(query.id), ...(ALIASES[query.network] ?? [])]);
  return namesOf(name, query.coin).some((candidate) => wanted.has(candidate));
}

/** The entry of `items` whose `chain` field names the network, as an address and a memo. */
function pick(
  query: Query,
  items: unknown,
  chain: string,
  address: string,
  memo: string[],
): DepositAddress {
  const entry = list(items)
    .map(object)
    .find((item) => matches(query, item[chain]));
  if (entry === undefined) return NOT_FOUND;
  const found = optional(entry[address]);
  if (found === null) return NOT_FOUND;
  const memos = memo.map((name) => optional(entry[name])).filter((text) => text !== null);
  return { address: found, memo: memos[0] ?? null };
}

type Reader = (call: Call, query: Query) => Promise<DepositAddress>;

const READERS: Record<ExchangeId, Reader> = {
  async binance(call, q) {
    const answer = object(
      await call("sapiGetCapitalDepositAddress", { coin: q.coin, network: q.id }),
    );
    const address = optional(answer.address);
    return address === null ? NOT_FOUND : { address, memo: optional(answer.tag) };
  },
  async bybit(call, q) {
    const result = object(
      object(await call("privateGetV5AssetDepositQueryAddress", { coin: q.coin, chainType: q.id }))
        .result,
    );
    return pick(q, result.chains, "chain", "addressDeposit", ["tagDeposit"]);
  },
  async okx(call, q) {
    const data = object(await call("privateGetAssetDepositAddress", { ccy: q.coin })).data;
    return pick(q, data, "chain", "addr", ["memo", "tag"]);
  },
  async kucoin(call, q) {
    const data = object(
      await call("privateGetDepositAddresses", { currency: q.coin, chain: q.id }),
    ).data;
    return pick(q, data, "chainId", "address", ["memo"]);
  },
  async gate(call, q) {
    const answer = object(await call("privateWalletGetDepositAddress", { currency: q.coin }));
    const ready = list(answer.multichain_addresses)
      .map(object)
      .filter((item) => item.obtain_failed !== 1);
    return pick(q, ready, "chain", "address", ["payment_id"]);
  },
  async mexc(call, q) {
    return pick(
      q,
      await call("spotPrivateGetCapitalDepositAddress", { coin: q.coin, network: q.id }),
      "network",
      "address",
      ["memo"],
    );
  },
  async bingx(call, q) {
    const data = object(
      object(await call("walletsV1PrivateGetCapitalDepositAddress", { coin: q.coin })).data,
    );
    return pick(q, data.data, "network", "address", ["tag"]);
  },
  async htx(call, q) {
    const answer = object(
      await call("spotPrivateGetV2AccountDepositAddress", { currency: q.coin.toLowerCase() }),
    );
    return pick(q, answer.data, "chain", "address", ["addressTag"]);
  },
};

/** ccxt's id of the network on the exchange; without one, the code itself. */
export function networkId(exchange: CcxtExchange, network: string): string {
  const toId = exchange.networkCodeToId as (code: string) => unknown;
  const id = toId.call(exchange, network);
  return typeof id === "string" && id !== "" ? id : network;
}

/** The deposit addresses of one network are KuCoin's v3 read; ccxt asks v1 by default. */
export function useKucoinV3(exchange: CcxtExchange): void {
  const options = exchange.options as { versions: { private: { GET: Record<string, string> } } };
  options.versions.private.GET["deposit-addresses"] = "v3";
}

export async function readDeposit(
  id: ExchangeId,
  exchange: CcxtExchange,
  call: Call,
  coin: string,
  network: string,
): Promise<DepositAddress> {
  if (id === "kucoin") useKucoinV3(exchange);
  return READERS[id](call, { coin, network, id: networkId(exchange, network) });
}
