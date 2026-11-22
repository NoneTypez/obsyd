// Balances and history of Sui wallets (N07, ADR 0058) from the Sui GraphQL service without a key
// (graphql.mainnet.sui.io by default: the public JSON-RPC of the full nodes is switched off). The core says where to
// ask, about which wallets and which listed coin types; the sidecar asks one paced request at a time and hands back
// plain sums as digits: the SUI and listed coins of each wallet (`multiGetBalances`, batches cut to the service's
// payload limit), and per transaction of the wallet's AFFECTED feed what its SUI and listed coins did, with the gas it
// paid when it was the gas owner. Other coins, arguments, events and objects are never passed on. The core checks and
// stores every value.
import { fromNetwork, pacedFetch, params, url } from "./evm-data.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

const ADDRESS = /^0x[0-9a-f]{64}$/;
/** A plain coin type `0x<package>::<module>::<name>`; generic types are never listed. */
const COIN_TYPE =
  /^0x([0-9a-fA-F]{1,64})::([A-Za-z_][A-Za-z0-9_]{0,127})::([A-Za-z_][A-Za-z0-9_]{0,127})$/;
const DIGEST = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CURSOR = /^[A-Za-z0-9+/=_-]{1,512}$/;
const DIGITS = /^\d{1,40}$/;
const SIGNED = /^-?\d{1,40}$/;
const SUI_TYPE = `0x${"0".repeat(63)}2::sui::SUI`;
const MAX_ADDRESSES = 50;
const MAX_COINS = 10;
/** Transactions per history page (the service allows 50). */
export const PAGE = 25;
/** The service refuses a request body (query and variables) over 5000 bytes; a batch is cut below it. */
export const MAX_PAYLOAD = 4800;
/** The least time between two requests to one host, as the keyless explorers of N02/N03: the service sends no
 * rate-limit headers and answered every request of a sequential run (measured 2026-11-22). */
export const SUI_PAUSE_MS = 350;

const NETWORK_QUERY = "{ chainIdentifier }";
const BALANCES_QUERY =
  "query($keys: [BalanceKey!]!) { multiGetBalances(keys: $keys) { coinType { repr } totalBalance } }";
const HISTORY_QUERY = `query($address: SuiAddress!, $last: Int, $cursor: String) {
 address(address: $address) { transactions(last: $last, before: $cursor, relation: AFFECTED) {
 pageInfo { hasPreviousPage startCursor }
 nodes { digest gasInput { gasSponsor { address } } effects { status timestamp balanceChangesJson
 gasEffects { gasSummary { computationCost storageCost storageRebate } } } } } } }`;

type Ask = (apiUrl: string, query: string, variables?: object) => Promise<Record<string, unknown>>;

/** The long form of a coin type: the package address in 64 lower-case hex digits; `null` for any other type. */
function longType(value: string): string | null {
  const match = COIN_TYPE.exec(value);
  if (!match) return null;
  return `0x${(match[1] ?? "").toLowerCase().padStart(64, "0")}::${match[2]}::${match[3]}`;
}

function address(value: unknown): string {
  if (typeof value !== "string" || !ADDRESS.test(value))
    throw new RpcFailure(ErrorCode.InvalidParams);
  return value;
}

function list(value: unknown, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max)
    throw new RpcFailure(ErrorCode.InvalidParams);
  return value;
}

function coinTypes(value: unknown): string[] {
  return list(value, 0, MAX_COINS).map((item) => {
    const type = typeof item === "string" ? longType(item) : null;
    if (type === null) throw new RpcFailure(ErrorCode.InvalidParams);
    return type;
  });
}

function cursorOf(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || !CURSOR.test(value))
    throw new RpcFailure(ErrorCode.InvalidParams);
  return value;
}

function number(value: unknown, shape = DIGITS): bigint {
  const text = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : value;
  if (typeof text !== "string" || !shape.test(text)) throw new Error("malformed");
  return BigInt(text);
}

function asker(get: ReturnType<typeof pacedFetch>): Ask {
  return async (apiUrl, query, variables = {}) => {
    const response = await get(apiUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    if (!response.ok) throw new Error("status");
    const answer = params(await response.json());
    if (answer.errors !== undefined || answer.data === null) throw new Error("refused");
    return params(answer.data);
  };
}

/** Keys cut into batches whose request body stays within `MAX_PAYLOAD` bytes. */
function batches<T>(keys: T[]): T[][] {
  const cut: T[][] = [];
  let batch: T[] = [];
  for (const key of keys) {
    const next = [...batch, key];
    const bytes = Buffer.byteLength(
      JSON.stringify({ query: BALANCES_QUERY, variables: { keys: next } }),
    );
    if (bytes > MAX_PAYLOAD && batch.length > 0) {
      cut.push(batch);
      batch = [key];
    } else batch = next;
  }
  if (batch.length > 0) cut.push(batch);
  return cut;
}

async function balances(ask: Ask, apiUrl: string, wallets: string[], coins: string[]) {
  const types = [SUI_TYPE, ...coins];
  const keys = wallets.flatMap((wallet) =>
    types.map((coinType) => ({ address: wallet, coinType })),
  );
  const amounts: string[] = [];
  for (const batch of batches(keys)) {
    const answer = (await ask(apiUrl, BALANCES_QUERY, { keys: batch })).multiGetBalances;
    if (!Array.isArray(answer) || answer.length !== batch.length) throw new Error("malformed");
    answer.forEach((item, at) => {
      const balance = params(item);
      if (longType(String(params(balance.coinType).repr)) !== batch[at]?.coinType)
        throw new Error("malformed");
      amounts.push(String(number(balance.totalBalance)));
    });
  }
  const of = (w: number) => amounts.slice(w * types.length, (w + 1) * types.length);
  return { sui: wallets.map((_, w) => of(w)[0]), coins: wallets.map((_, w) => of(w).slice(1)) };
}

/** What one transaction did to the owner: SUI and each listed coin, and the net gas when the owner paid it. */
function summed(raw: unknown, owner: string, coins: string[]) {
  const node = params(raw);
  const effects = params(node.effects);
  const time = Date.parse(String(effects.timestamp));
  const digest = node.digest;
  const status = effects.status;
  if (typeof digest !== "string" || !DIGEST.test(digest) || !Number.isFinite(time))
    throw new Error("malformed");
  if (status !== "SUCCESS" && status !== "FAILURE") throw new Error("malformed");
  const changes = new Map<string, bigint>();
  for (const item of effects.balanceChangesJson as unknown[]) {
    const change = params(item);
    const type = longType(String(change.coinType));
    if (change.address !== owner || type === null) continue;
    changes.set(type, (changes.get(type) ?? 0n) + number(change.amount, SIGNED));
  }
  const payer = params(params(node.gasInput).gasSponsor).address;
  const summary = params(params(effects.gasEffects).gasSummary);
  const gas =
    number(summary.computationCost) + number(summary.storageCost) - number(summary.storageRebate);
  return {
    digest,
    time: Math.floor(time / 1000),
    failed: status === "FAILURE",
    gas: payer === owner ? String(gas) : null,
    sui: String(changes.get(SUI_TYPE) ?? 0n),
    coins: coins
      .filter((coin) => (changes.get(coin) ?? 0n) !== 0n)
      .map((coin) => ({ coin, change: String(changes.get(coin)) })),
  };
}

async function history(
  ask: Ask,
  apiUrl: string,
  owner: string,
  coins: string[],
  cursor: string | null,
) {
  const data = await ask(apiUrl, HISTORY_QUERY, { address: owner, last: PAGE, cursor });
  const feed = params(params(data.address).transactions);
  const info = params(feed.pageInfo);
  const nodes = feed.nodes;
  if (!Array.isArray(nodes) || nodes.length > PAGE) throw new Error("malformed");
  const more = info.hasPreviousPage === true;
  const next = more ? cursorOf(info.startCursor) : null;
  if (more && next === null) throw new Error("malformed");
  return { items: nodes.map((node) => summed(node, owner, coins)).reverse(), next };
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** The pause before a request: none for a service on this machine, `SUI_PAUSE_MS` for any other. */
export function pauseFor(apiUrl: string): number {
  return LOOPBACK.has(new URL(apiUrl).hostname) ? 0 : SUI_PAUSE_MS;
}

export function suiDataHandlers(): Record<string, Handler> {
  const remote = asker(pacedFetch(SUI_PAUSE_MS));
  const local = asker(pacedFetch(0));
  const ask: Ask = (apiUrl, query, variables) =>
    (pauseFor(apiUrl) === 0 ? local : remote)(apiUrl, query, variables);
  return {
    "sui.network": async (raw) => {
      const apiUrl = url(params(raw).apiUrl);
      return fromNetwork(async () => {
        const chain = (await ask(apiUrl, NETWORK_QUERY)).chainIdentifier;
        if (typeof chain !== "string" || !DIGEST.test(chain)) throw new Error("malformed");
        return { chain };
      });
    },
    "sui.balances": async (raw) => {
      const p = params(raw);
      const apiUrl = url(p.apiUrl);
      const wallets = list(p.addresses, 1, MAX_ADDRESSES).map(address);
      const coins = coinTypes(p.coins);
      return fromNetwork(() => balances(ask, apiUrl, wallets, coins));
    },
    "sui.history": async (raw) => {
      const p = params(raw);
      const apiUrl = url(p.apiUrl);
      const owner = address(p.address);
      const coins = coinTypes(p.coins);
      const cursor = cursorOf(p.cursor);
      return fromNetwork(() => history(ask, apiUrl, owner, coins, cursor));
    },
  };
}
