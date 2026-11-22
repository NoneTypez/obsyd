// Balances and history of Cosmos Hub wallets (N06, ADR 0057) from a Cosmos SDK REST (LCD) node without a key
// (cosmos-rest.publicnode.com by default). The core says where to ask and about which accounts; the sidecar asks one
// paced request at a time and hands back plain sums as digits: the uatom of each wallet, and per transaction of a
// feed (what the wallet spent, or what it received) the wallet's uatom change with the fee it paid apart. The fee is
// read from the events outside every message (`msg_index`): the Hub's feemarket writes no fee attribute. Other coins
// (IBC) and memos are never passed on. The core checks and stores every value.
import { fromNetwork, pacedFetch, params, url } from "./evm-data.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

/** A `cosmos` account address of 20 bytes: 32 data characters and 6 of the checksum, lower case. */
const ACCOUNT = /^cosmos1[02-9ac-hj-np-z]{38}$/;
const HASH = /^[0-9A-Fa-f]{64}$/;
const DIGITS = /^\d{1,40}$/;
/** One coin of an amount attribute: digits and a denomination (`uatom`, `ibc/…`, `factory/…`). */
const COIN = /^(\d{1,40})([a-zA-Z][a-zA-Z0-9/:._-]{2,127})$/;
const DENOM = "uatom";
const MAX_ADDRESSES = 50;
const MAX_PAGE = 20;
/** Transactions per history page: a page of a busy wallet carries every event of 25 transactions. */
export const PAGE = 25;
/** The least time between two requests to one host, as the keyless explorers of N02/N03: publicnode sends no
 * rate-limit headers and answered every request of a sequential run (measured 2026-11-22). */
export const COSMOS_PAUSE_MS = 350;

const FEEDS = {
  spent: ["coin_spent", "spender"],
  received: ["coin_received", "receiver"],
} as const;
type Feed = keyof typeof FEEDS;
type Ask = (target: string) => Promise<Record<string, unknown>>;

function account(value: unknown): string {
  if (typeof value !== "string" || !ACCOUNT.test(value))
    throw new RpcFailure(ErrorCode.InvalidParams);
  return value;
}

function accounts(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_ADDRESSES)
    throw new RpcFailure(ErrorCode.InvalidParams);
  return value.map(account);
}

function feedOf(value: unknown): Feed {
  if (value !== "spent" && value !== "received") throw new RpcFailure(ErrorCode.InvalidParams);
  return value;
}

function pageOf(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > MAX_PAGE)
    throw new RpcFailure(ErrorCode.InvalidParams);
  return value as number;
}

function digits(value: unknown): bigint {
  if (typeof value !== "string" || !DIGITS.test(value)) throw new Error("malformed");
  return BigInt(value);
}

/** The uatom of an amount attribute (`123uatom,5ibc/…`); an empty amount is zero. */
function uatomOf(value: unknown): bigint {
  if (typeof value !== "string") throw new Error("malformed");
  let sum = 0n;
  for (const coin of value.split(",").filter((c) => c !== "")) {
    const match = COIN.exec(coin);
    if (!match) throw new Error("malformed");
    if (match[2] === DENOM) sum += BigInt(match[1] ?? "0");
  }
  return sum;
}

function asker(get: ReturnType<typeof pacedFetch>): Ask {
  return async (target) => {
    const response = await get(target);
    if (!response.ok) throw new Error("status");
    return params(await response.json());
  };
}

async function balances(ask: Ask, apiUrl: string, wallets: string[]) {
  const uatom: string[] = [];
  for (const wallet of wallets) {
    const answer = await ask(
      `${apiUrl}/cosmos/bank/v1beta1/balances/${wallet}/by_denom?denom=${DENOM}`,
    );
    const coin = answer.balance === null ? { amount: "0", denom: DENOM } : params(answer.balance);
    if (coin.denom !== DENOM) throw new Error("malformed");
    uatom.push(String(digits(coin.amount)));
  }
  return { uatom };
}

/** What one transaction did to the wallet: uatom in and out, and what it paid outside every message (the fee). */
function summed(raw: unknown, owner: string) {
  const tx = params(raw);
  const hash = tx.txhash;
  const time = Date.parse(String(tx.timestamp));
  if (
    typeof hash !== "string" ||
    !HASH.test(hash) ||
    !Number.isFinite(time) ||
    typeof tx.code !== "number"
  )
    throw new Error("malformed");
  let change = 0n;
  let fee = 0n;
  for (const event of tx.events as unknown[]) {
    const item = params(event);
    const attributes = new Map(
      (item.attributes as unknown[]).map(params).map((a) => [String(a.key), a.value]),
    );
    const spent = item.type === "coin_spent" && attributes.get("spender") === owner;
    const received = item.type === "coin_received" && attributes.get("receiver") === owner;
    if (!spent && !received) continue;
    const amount = uatomOf(attributes.get("amount"));
    change += received ? amount : -amount;
    if (spent && !attributes.has("msg_index")) fee += amount;
  }
  return {
    hash: hash.toLowerCase(),
    time: Math.floor(time / 1000),
    failed: tx.code !== 0,
    fee: fee > 0n ? String(fee) : null,
    atom: String(change + fee),
  };
}

async function history(ask: Ask, apiUrl: string, owner: string, feed: Feed, page: number) {
  const [event, role] = FEEDS[feed];
  const search = new URLSearchParams({
    query: `${event}.${role}='${owner}'`,
    order_by: "ORDER_BY_DESC",
    page: String(page),
    limit: String(PAGE),
  });
  const answer = await ask(`${apiUrl}/cosmos/tx/v1beta1/txs?${search.toString()}`);
  const responses = (answer.tx_responses ?? []) as unknown[];
  if (!Array.isArray(responses)) throw new Error("malformed");
  const total = typeof answer.total === "string" ? digits(answer.total) : null;
  const more = total === null ? responses.length === PAGE : BigInt(page * PAGE) < total;
  return {
    items: responses.map((tx) => summed(tx, owner)),
    next: more && page < MAX_PAGE ? page + 1 : null,
  };
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** The pause before a request: none for a node on this machine, `COSMOS_PAUSE_MS` for any other. */
export function pauseFor(apiUrl: string): number {
  return LOOPBACK.has(new URL(apiUrl).hostname) ? 0 : COSMOS_PAUSE_MS;
}

export function cosmosDataHandlers(): Record<string, Handler> {
  const remote = asker(pacedFetch(COSMOS_PAUSE_MS));
  const local = asker(pacedFetch(0));
  const ask: Ask = (target) => (pauseFor(target) === 0 ? local : remote)(target);
  return {
    "cosmos.network": async (raw) => {
      const apiUrl = url(params(raw).apiUrl);
      return fromNetwork(async () => {
        const info = await ask(`${apiUrl}/cosmos/base/tendermint/v1beta1/node_info`);
        const network = params(info.default_node_info).network;
        if (typeof network !== "string" || !/^[a-z0-9-]{1,64}$/.test(network))
          throw new Error("malformed");
        return { network };
      });
    },
    "cosmos.balances": async (raw) => {
      const p = params(raw);
      const apiUrl = url(p.apiUrl);
      const wallets = accounts(p.addresses);
      return fromNetwork(() => balances(ask, apiUrl, wallets));
    },
    "cosmos.history": async (raw) => {
      const p = params(raw);
      const apiUrl = url(p.apiUrl);
      const owner = account(p.address);
      const feed = feedOf(p.feed);
      const page = pageOf(p.page);
      return fromNetwork(() => history(ask, apiUrl, owner, feed, page));
    },
  };
}
