// Balances of Sui wallets with every coin they hold (N07, ADR 0058; N09, ADR 0098): each wallet's `balances` under an
// alias, as many wallets a request as fit under the service's payload limit, so a refresh learns of a new coin at no
// extra cost; `sui.coinMeta` reads the symbol and decimals of coin types the same way. Plain digits; the core checks
// and stores every value.
import { fromNetwork, params, url } from "./evm-data.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";
import {
  type Ask,
  address,
  coinTypes,
  list,
  longType,
  MAX_ADDRESSES,
  MAX_PAYLOAD,
  number,
  SUI_TYPE,
  suiAsk,
} from "./sui-data.ts";

/** Coin types a wallet is read with; more than the 50 found tokens a wallet keeps. */
const COINS_A_WALLET = 60;
const MAX_META = 50;

const balancesQuery = (n: number) => {
  const vars = Array.from({ length: n }, (_, i) => `$a${i}: SuiAddress!`).join(", ");
  const fields = Array.from(
    { length: n },
    (_, i) =>
      `w${i}: address(address: $a${i}) { balances(first: ${COINS_A_WALLET}) { nodes { coinType { repr } totalBalance } } }`,
  ).join(" ");
  return `query(${vars}) { ${fields} }`;
};

const metaQuery = (n: number) => {
  const vars = Array.from({ length: n }, (_, i) => `$t${i}: String!`).join(", ");
  const fields = Array.from(
    { length: n },
    (_, i) => `c${i}: coinMetadata(coinType: $t${i}) { symbol decimals }`,
  );
  return `query(${vars}) { ${fields.join(" ")} }`;
};

const variables = (prefix: string, items: string[]) =>
  Object.fromEntries(items.map((item, i) => [`${prefix}${i}`, item]));

/** Items cut into batches whose request body stays within `MAX_PAYLOAD` bytes. */
function batches(items: string[], query: (n: number) => string, prefix: string): string[][] {
  const cut: string[][] = [];
  let batch: string[] = [];
  for (const item of items) {
    const next = [...batch, item];
    const body = JSON.stringify({ query: query(next.length), variables: variables(prefix, next) });
    if (Buffer.byteLength(body) > MAX_PAYLOAD && batch.length > 0) {
      cut.push(batch);
      batch = [item];
    } else batch = next;
  }
  if (batch.length > 0) cut.push(batch);
  return cut;
}

/** Every coin of one wallet, by its long type; a type the sidecar cannot read is left out. */
function coinsOf(value: unknown): Map<string, bigint> {
  const held = new Map<string, bigint>();
  const nodes = params(params(value).balances).nodes;
  if (!Array.isArray(nodes)) throw new Error("malformed");
  for (const node of nodes) {
    const item = params(node);
    const type = longType(String(params(item.coinType).repr));
    if (type !== null) held.set(type, (held.get(type) ?? 0n) + number(item.totalBalance));
  }
  return held;
}

async function balances(ask: Ask, apiUrl: string, wallets: string[], coins: string[]) {
  const held: Map<string, bigint>[] = [];
  for (const batch of batches(wallets, balancesQuery, "a")) {
    const data = await ask(apiUrl, balancesQuery(batch.length), variables("a", batch));
    batch.forEach((_, i) => {
      const answer = data[`w${i}`];
      held.push(answer === null || answer === undefined ? new Map() : coinsOf(answer));
    });
  }
  const listed = new Set([SUI_TYPE, ...coins]);
  return {
    sui: held.map((coinsHeld) => String(coinsHeld.get(SUI_TYPE) ?? 0n)),
    coins: held.map((coinsHeld) => coins.map((type) => String(coinsHeld.get(type) ?? 0n))),
    others: held.map((coinsHeld) =>
      [...coinsHeld]
        .filter(([type, amount]) => !listed.has(type) && amount > 0n)
        .map(([coinType, amount]) => ({ coinType, amount: String(amount) })),
    ),
  };
}

function metaOf(value: unknown) {
  if (value === null || value === undefined) return { symbol: null, decimals: null };
  const item = params(value);
  const decimals =
    typeof item.decimals === "number" && Number.isInteger(item.decimals) ? item.decimals : null;
  const symbol = typeof item.symbol === "string" && item.symbol !== "" ? item.symbol : null;
  return {
    symbol,
    decimals: decimals !== null && decimals >= 0 && decimals <= 255 ? decimals : null,
  };
}

async function coinMeta(ask: Ask, apiUrl: string, coins: string[]) {
  const metas: ReturnType<typeof metaOf>[] = [];
  for (const batch of batches(coins, metaQuery, "t")) {
    const data = await ask(apiUrl, metaQuery(batch.length), variables("t", batch));
    for (const i of batch.keys()) metas.push(metaOf(data[`c${i}`]));
  }
  return { coins: metas };
}

export function suiFoundHandlers(): Record<string, Handler> {
  const ask = suiAsk();
  return {
    "sui.balances": async (raw) => {
      const p = params(raw);
      const apiUrl = url(p.apiUrl);
      const wallets = list(p.addresses, 1, MAX_ADDRESSES).map(address);
      const coins = coinTypes(p.coins);
      return fromNetwork(() => balances(ask, apiUrl, wallets, coins));
    },
    "sui.coinMeta": async (raw) => {
      const p = params(raw);
      const apiUrl = url(p.apiUrl);
      const coins = coinTypes(p.coins);
      if (coins.length === 0 || coins.length > MAX_META)
        throw new RpcFailure(ErrorCode.InvalidParams);
      return fromNetwork(() => coinMeta(ask, apiUrl, coins));
    },
  };
}
