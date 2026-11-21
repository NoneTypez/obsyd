// Balances and history of Solana wallets (N04, ADR 0055) from a public JSON-RPC node without a key
// (api.mainnet-beta.solana.com by default). The core says where to ask and about which public addresses and token
// mints; the sidecar asks one paced question at a time and hands back plain sums as digits: lamports and token units per
// wallet, and per transaction what the wallet's SOL and tokens did. The core checks and stores every value.
import { fromNetwork, pacedFetch, params, url } from "./evm-data.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

/** Base58 of 32 bytes (an address, a mint) and of 64 bytes (a signature). */
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const MAX_ADDRESSES = 25;
const MAX_MINTS = 10;
/** Signatures per history page: eleven questions, about twelve seconds at the pace of a public node. */
export const PAGE = 10;
/** The least time between two questions to one node: mainnet-beta gives each method 10 questions in 10 seconds
 * (`x-ratelimit-method-limit`) and counts refused ones too. */
export const SOLANA_PAUSE_MS = 1100;
/** Transactions of version 1 are on mainnet since 2026; a node refuses a newer one with this code. */
const MAX_TX_VERSION = 1;
const UNSUPPORTED_VERSION = -32015;

type Get = ReturnType<typeof pacedFetch>;
type Call = [method: string, params: unknown[]];
/** The exact reader makes every integer a bigint, the id and an error code too. */
type Reply = { id: bigint; result?: unknown; error?: { code: bigint } };
const codeOf = (reply: Reply | undefined) =>
  reply?.error === undefined ? undefined : Number(reply.error.code);

function base58(value: unknown, shape: RegExp): string {
  if (typeof value !== "string" || !shape.test(value))
    throw new RpcFailure(ErrorCode.InvalidParams);
  return value;
}

function list(value: unknown, max: number): string[] {
  if (!Array.isArray(value) || value.length > max) throw new RpcFailure(ErrorCode.InvalidParams);
  return value.map((item) => base58(item, ADDRESS));
}

/** JSON with every integer as a bigint: lamports and u64 fields go past the exact range of a float. */
function exact(body: string): unknown {
  const reviver = (_key: string, value: unknown, context?: { source?: string }) =>
    typeof value === "number" && /^-?\d+$/.test(context?.source ?? "")
      ? BigInt(context?.source ?? "0")
      : value;
  return JSON.parse(body, reviver as (key: string, value: unknown) => unknown);
}

/** A public node limits each method per 10 seconds and says so with a 429 inside the JSON-RPC answer
 * (`retry-after: 10`). */
const RATE_LIMITED = 429;
const RATE_WAIT_MS = 10_000;

type Ask = (rpcUrl: string, calls: Call[], allow?: number) => Promise<unknown[]>;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function post(get: Get, rpcUrl: string, chunk: Call[]): Promise<Map<number, Reply>> {
  const body = chunk.map(([method, args], id) => ({ jsonrpc: "2.0", id, method, params: args }));
  const response = await get(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("status");
  const replies = exact(await response.text());
  if (!Array.isArray(replies) || replies.length !== chunk.length) throw new Error("malformed");
  return new Map((replies as Reply[]).map((reply) => [Number(reply.id), reply]));
}

/** Questions one a request (a public node counts its limits per question, so a batch saves nothing and is refused
 * whole when it passes them), each at the pace of `pacedFetch`, a rate limit waited out once; every answer in order
 * of the calls. An error answer is a failure unless its code is `allow` (then the answer is `null`). */
function asker(get: Get, wait: number): Ask {
  return async (rpcUrl, calls, allow) => {
    const answers: unknown[] = [];
    for (const call of calls) {
      let reply = (await post(get, rpcUrl, [call])).get(0);
      if (codeOf(reply) === RATE_LIMITED) {
        await sleep(wait);
        reply = (await post(get, rpcUrl, [call])).get(0);
      }
      if (reply?.error && codeOf(reply) !== allow) throw new Error("refused");
      if (!reply || (!reply.error && !("result" in reply))) throw new Error("malformed");
      answers.push(reply.error ? null : reply.result);
    }
    return answers;
  };
}

function units(value: unknown): bigint {
  if (typeof value !== "bigint" || value < 0n) throw new Error("malformed");
  return value;
}

/** What each wallet holds of each mint, summed over its token accounts. */
function held(answer: unknown, mints: string[]): string[] {
  const sums = mints.map(() => 0n);
  for (const item of params(params(answer).value) as unknown as unknown[]) {
    const info = params(params(params(params(params(item).account).data).parsed).info);
    const at = mints.indexOf(String(info.mint));
    if (at >= 0)
      sums[at] = (sums[at] ?? 0n) + units(BigInt(String(params(info.tokenAmount).amount)));
  }
  return sums.map(String);
}

async function balances(ask: Ask, rpcUrl: string, wallets: string[], mints: string[]) {
  const options = { encoding: "base64", dataSlice: { offset: 0, length: 0 } };
  const [accounts] = await ask(rpcUrl, [["getMultipleAccounts", [wallets, options]]]);
  const value = params(accounts).value;
  if (!Array.isArray(value) || value.length !== wallets.length) throw new Error("malformed");
  const native = value.map((account) =>
    account === null ? "0" : String(units(params(account).lamports)),
  );
  const filter = { programId: TOKEN_PROGRAM };
  const owned = await ask(
    rpcUrl,
    wallets.map(
      (wallet): Call => ["getTokenAccountsByOwner", [wallet, filter, { encoding: "jsonParsed" }]],
    ),
  );
  return { native, tokens: owned.map((answer) => held(answer, mints)) };
}

/** The token accounts of the wallet that hold a listed mint: the feeds where incoming tokens show. */
async function tokenAccounts(ask: Ask, rpcUrl: string, owner: string, mints: string[]) {
  const filter = { programId: TOKEN_PROGRAM };
  const [answer] = await ask(rpcUrl, [
    ["getTokenAccountsByOwner", [owner, filter, { encoding: "jsonParsed" }]],
  ]);
  const accounts: string[] = [];
  for (const item of params(answer).value as unknown[]) {
    const info = params(params(params(params(params(item).account).data).parsed).info);
    if (mints.includes(String(info.mint))) accounts.push(base58(params(item).pubkey, ADDRESS));
  }
  return { accounts };
}

/** The units of each mint the owner held in a list of token balances. */
function tokenSums(
  balances: unknown,
  owner: string,
): Map<string, { units: bigint; decimals: number }> {
  const sums = new Map<string, { units: bigint; decimals: number }>();
  if (!Array.isArray(balances)) throw new Error("malformed");
  for (const raw of balances) {
    const balance = params(raw);
    if (balance.owner !== owner) continue;
    const mint = base58(balance.mint, ADDRESS);
    const amount = params(balance.uiTokenAmount);
    const before = sums.get(mint)?.units ?? 0n;
    sums.set(mint, {
      units: before + units(BigInt(String(amount.amount))),
      decimals: Number(amount.decimals),
    });
  }
  return sums;
}

function tokenChanges(meta: Record<string, unknown>, owner: string) {
  const pre = tokenSums(meta.preTokenBalances, owner);
  const post = tokenSums(meta.postTokenBalances, owner);
  const changes = [];
  for (const mint of new Set([...pre.keys(), ...post.keys()])) {
    const change = (post.get(mint)?.units ?? 0n) - (pre.get(mint)?.units ?? 0n);
    const decimals = post.get(mint)?.decimals ?? pre.get(mint)?.decimals ?? 0;
    if (change !== 0n) changes.push({ mint, decimals, change: change.toString() });
  }
  return changes;
}

/** What one transaction did to the owner: its SOL change, the fee when it paid, its token changes. */
function summary(raw: unknown, owner: string, signature: string) {
  const tx = params(raw);
  const meta = params(tx.meta);
  const keys = (params(params(tx.transaction).message).accountKeys as unknown[]).map((key) =>
    String(params(key).pubkey),
  );
  const at = keys.indexOf(owner);
  const pre = meta.preBalances as unknown[];
  const post = meta.postBalances as unknown[];
  const sol = at < 0 ? 0n : units(post[at]) - units(pre[at]);
  return {
    signature,
    time: Number(units(tx.blockTime)),
    failed: meta.err !== null,
    fee: keys[0] === owner ? String(units(meta.fee)) : null,
    sol: sol.toString(),
    tokens: tokenChanges(meta, owner),
  };
}

async function history(
  ask: Ask,
  rpcUrl: string,
  address: string,
  owner: string,
  before: string | null,
) {
  const options = before === null ? { limit: PAGE } : { limit: PAGE, before };
  const [listed] = await ask(rpcUrl, [["getSignaturesForAddress", [address, options]]]);
  if (!Array.isArray(listed)) throw new Error("malformed");
  const signatures = listed.map((item) => base58(params(item).signature, SIGNATURE));
  const config = { encoding: "jsonParsed", maxSupportedTransactionVersion: MAX_TX_VERSION };
  const calls = signatures.map((sig): Call => ["getTransaction", [sig, config]]);
  const found = await ask(rpcUrl, calls, UNSUPPORTED_VERSION);
  const items = [];
  for (const [at, raw] of found.entries()) {
    // A node without the transaction (pruned) or with a newer version: skipped, the page goes on.
    if (raw !== null && params(raw).blockTime !== null)
      items.push(summary(raw, owner, signatures[at] ?? ""));
  }
  return { items, next: signatures.length === PAGE ? (signatures.at(-1) ?? null) : null };
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** The pause before a question to the node: none for a node on this machine (an own validator has no public
 * limits), `SOLANA_PAUSE_MS` for any other. */
export function pauseFor(rpcUrl: string): number {
  return LOOPBACK.has(new URL(rpcUrl).hostname) ? 0 : SOLANA_PAUSE_MS;
}

/** `rateWaitMs`: how long a rate limit is waited out (tests shorten it). */
export function solDataHandlers(options = { rateWaitMs: RATE_WAIT_MS }): Record<string, Handler> {
  const remote = asker(pacedFetch(SOLANA_PAUSE_MS), options.rateWaitMs);
  const local = asker(pacedFetch(0), options.rateWaitMs);
  const ask: Ask = (rpcUrl, calls, allow) =>
    (pauseFor(rpcUrl) === 0 ? local : remote)(rpcUrl, calls, allow);
  return {
    "sol.genesis": async (raw) => {
      const rpcUrl = url(params(raw).rpcUrl);
      return fromNetwork(async () => {
        const [hash] = await ask(rpcUrl, [["getGenesisHash", []]]);
        if (typeof hash !== "string" || !ADDRESS.test(hash)) throw new Error("malformed");
        return { hash };
      });
    },
    "sol.balances": async (raw) => {
      const p = params(raw);
      const rpcUrl = url(p.rpcUrl);
      const wallets = list(p.addresses, MAX_ADDRESSES);
      const mints = list(p.mints, MAX_MINTS);
      if (wallets.length === 0) throw new RpcFailure(ErrorCode.InvalidParams);
      return fromNetwork(() => balances(ask, rpcUrl, wallets, mints));
    },
    "sol.tokenAccounts": async (raw) => {
      const p = params(raw);
      const rpcUrl = url(p.rpcUrl);
      const owner = base58(p.owner, ADDRESS);
      const mints = list(p.mints, MAX_MINTS);
      return fromNetwork(() => tokenAccounts(ask, rpcUrl, owner, mints));
    },
    "sol.history": async (raw) => {
      const p = params(raw);
      const rpcUrl = url(p.rpcUrl);
      const address = base58(p.address, ADDRESS);
      const owner = base58(p.owner, ADDRESS);
      const before =
        p.before === null || p.before === undefined ? null : base58(p.before, SIGNATURE);
      return fromNetwork(() => history(ask, rpcUrl, address, owner, before));
    },
  };
}
