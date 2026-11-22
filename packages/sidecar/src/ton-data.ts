// Balances and history of TON wallets (N05, ADR 0056) from toncenter API v3 without a key (toncenter.com by
// default). The core says where to ask and about which wallets and jetton masters (raw addresses `0:<hex>`); the
// sidecar asks one paced request at a time and hands back plain sums as digits: nanotons and jetton units per wallet
// (whole batches: `accountStates`, `jetton/wallets`), and per trace of the `actions` feed what the wallet's TON and
// jettons did, with the fee of the wallet's own transactions. Comments of transfers are never passed on. The core
// checks and stores every value.
import { fromNetwork, pacedFetch, params, url } from "./evm-data.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

const RAW = /^(0|-1):[0-9a-fA-F]{64}$/;
/** An opaque cursor of the `actions` feed (base64url as toncenter writes it). */
const CURSOR = /^[A-Za-z0-9_\-+/=]{1,512}$/;
const DIGITS = /^\d{1,40}$/;
const MAX_ADDRESSES = 50;
const MAX_MASTERS = 10;
/** Actions per history page: toncenter allows up to 1000, a short page keeps a refresh moving. */
export const PAGE = 25;
/** The least time between two requests to one host: toncenter answers one request a second without a key (a second
 * request within the second is a 429; measured 2026-11-22, no rate-limit headers). */
export const TON_PAUSE_MS = 1100;

type Get = ReturnType<typeof pacedFetch>;
type Ask = (target: string) => Promise<Record<string, unknown>>;

function rawOf(value: unknown): string {
  if (typeof value !== "string" || !RAW.test(value)) throw new RpcFailure(ErrorCode.InvalidParams);
  return value.toLowerCase();
}

function raws(value: unknown, min: number, max: number): string[] {
  if (!Array.isArray(value) || value.length < min || value.length > max)
    throw new RpcFailure(ErrorCode.InvalidParams);
  return value.map(rawOf);
}

function digits(value: unknown): bigint {
  if (typeof value !== "string" || !DIGITS.test(value)) throw new Error("malformed");
  return BigInt(value);
}

/** An address the API wrote, in the lower-case raw form the core asked with. */
function written(value: unknown): string {
  if (typeof value !== "string" || !RAW.test(value)) throw new Error("malformed");
  return value.toLowerCase();
}

/** A party of an action: an address, or `null` where there is none (an external message has no source). */
const party = (value: unknown) => (value === null || value === undefined ? null : written(value));

function asker(get: Get): Ask {
  return async (target) => {
    const response = await get(target);
    if (!response.ok) throw new Error("status");
    return params(await response.json());
  };
}

function query(apiUrl: string, path: string, entries: [string, string][]): string {
  const search = new URLSearchParams(entries);
  return `${apiUrl}/${path}?${search.toString()}`;
}

async function balances(ask: Ask, apiUrl: string, wallets: string[], masters: string[]) {
  const states = await ask(
    query(apiUrl, "accountStates", [
      ...wallets.map((w): [string, string] => ["address", w]),
      ["include_boc", "false"],
    ]),
  );
  const nano = new Map<string, bigint>();
  for (const account of states.accounts as unknown[]) {
    const item = params(account);
    nano.set(written(item.address), digits(item.balance));
  }
  const tokens = wallets.map(() => masters.map(() => 0n));
  for (const [at, master] of masters.entries()) {
    const owners = wallets.map((w): [string, string] => ["owner_address", w]);
    const held = await ask(
      query(apiUrl, "jetton/wallets", [...owners, ["jetton_address", master], ["limit", "1000"]]),
    );
    for (const entry of held.jetton_wallets as unknown[]) {
      const item = params(entry);
      const owner = wallets.indexOf(written(item.owner));
      const row = tokens[owner];
      if (row && written(item.jetton) === master) row[at] = (row[at] ?? 0n) + digits(item.balance);
    }
  }
  return {
    native: wallets.map((w) => String(nano.get(w) ?? 0n)),
    tokens: tokens.map((row) => row.map(String)),
  };
}

/** The decimals of a jetton master in the page's metadata, or `null` when the API does not say. */
function decimalsOf(metadata: Record<string, unknown>, master: string): number | null {
  const entry = Object.entries(metadata).find(([address]) => address.toLowerCase() === master);
  const infos = entry ? params(entry[1]).token_info : undefined;
  const info = Array.isArray(infos)
    ? infos.map(params).find((item) => item.type === "jetton_masters")
    : undefined;
  const text = info ? params(info.extra ?? {}).decimals : undefined;
  return typeof text === "string" && /^\d{1,2}$/.test(text) ? Number(text) : null;
}

interface Trace {
  hash: string;
  time: number;
  failed: boolean;
  fees: Map<string, bigint>;
  ton: bigint;
  tokens: Map<string, bigint>;
}

/** Adds what one action did to the owner to its trace. */
function add(trace: Trace, action: Record<string, unknown>, owner: string): void {
  const details = params(action.details);
  const moved = (from: unknown, to: unknown, amount: unknown) => {
    const units = digits(amount);
    return (party(to) === owner ? units : 0n) - (party(from) === owner ? units : 0n);
  };
  if (action.success === false) trace.failed = true;
  if (action.type === "ton_transfer")
    trace.ton += moved(details.source, details.destination, details.value);
  if (action.type === "jetton_transfer") {
    const master = written(details.asset);
    const change = moved(details.sender, details.receiver, details.amount);
    trace.tokens.set(master, (trace.tokens.get(master) ?? 0n) + change);
  }
  for (const tx of (action.transactions_full ?? []) as unknown[]) {
    const item = params(tx);
    if (written(item.account) === owner) trace.fees.set(String(item.hash), digits(item.total_fees));
  }
}

function traceOf(action: Record<string, unknown>): Trace {
  const id = action.trace_external_hash_norm ?? action.trace_id;
  const hash = Buffer.from(String(id), "base64");
  if (hash.length !== 32) throw new Error("malformed");
  const time = action.start_utime;
  if (typeof time !== "number" || !Number.isSafeInteger(time) || time < 0)
    throw new Error("malformed");
  return {
    hash: hash.toString("hex"),
    time,
    failed: false,
    fees: new Map(),
    ton: 0n,
    tokens: new Map(),
  };
}

async function history(ask: Ask, apiUrl: string, owner: string, cursor: string | null) {
  const entries: [string, string][] = [
    ["account", owner],
    ["limit", String(PAGE)],
    ["sort", "desc"],
    ["include_transactions", "true"],
  ];
  const page = await ask(
    query(apiUrl, "actions", cursor ? [...entries, ["cursor", cursor]] : entries),
  );
  const metadata = params(page.metadata ?? {});
  const traces = new Map<string, Trace>();
  for (const raw of page.actions as unknown[]) {
    const action = params(raw);
    const key = String(action.trace_id);
    const trace = traces.get(key) ?? traceOf(action);
    traces.set(key, trace);
    add(trace, action, owner);
  }
  const items = [...traces.values()].map((trace) => ({
    hash: trace.hash,
    time: trace.time,
    failed: trace.failed,
    fee: trace.fees.size ? String([...trace.fees.values()].reduce((a, b) => a + b, 0n)) : null,
    ton: trace.ton.toString(),
    tokens: [...trace.tokens]
      .filter(([, change]) => change !== 0n)
      .map(([master, change]) => ({
        master,
        decimals: decimalsOf(metadata, master),
        change: String(change),
      })),
  }));
  const next = page.next_cursor;
  return { items, next: typeof next === "string" && CURSOR.test(next) ? next : null };
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** The pause before a request: none for an API on this machine, `TON_PAUSE_MS` for any other. */
export function pauseFor(apiUrl: string): number {
  return LOOPBACK.has(new URL(apiUrl).hostname) ? 0 : TON_PAUSE_MS;
}

export function tonDataHandlers(): Record<string, Handler> {
  const remote = asker(pacedFetch(TON_PAUSE_MS));
  const local = asker(pacedFetch(0));
  const ask: Ask = (target) => (pauseFor(target) === 0 ? local : remote)(target);
  return {
    "ton.network": async (raw) => {
      const apiUrl = url(params(raw).apiUrl);
      return fromNetwork(async () => {
        const info = await ask(`${apiUrl}/masterchainInfo`);
        const globalId = params(info.last).global_id;
        if (typeof globalId !== "number" || !Number.isSafeInteger(globalId))
          throw new Error("malformed");
        return { globalId };
      });
    },
    "ton.balances": async (raw) => {
      const p = params(raw);
      const apiUrl = url(p.apiUrl);
      const wallets = raws(p.addresses, 1, MAX_ADDRESSES);
      const masters = raws(p.masters, 0, MAX_MASTERS);
      return fromNetwork(() => balances(ask, apiUrl, wallets, masters));
    },
    "ton.history": async (raw) => {
      const p = params(raw);
      const apiUrl = url(p.apiUrl);
      const owner = rawOf(p.address);
      const cursor = p.cursor === null || p.cursor === undefined ? null : cursorOf(p.cursor);
      return fromNetwork(() => history(ask, apiUrl, owner, cursor));
    },
  };
}

function cursorOf(value: unknown): string {
  if (typeof value !== "string" || !CURSOR.test(value))
    throw new RpcFailure(ErrorCode.InvalidParams);
  return value;
}
