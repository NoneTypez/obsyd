// Balances and history of EVM wallets (N02, ADR 0038). The core says where to ask (an RPC, an explorer) and about
// which public addresses; the sidecar asks and hands back plain fields. The core checks and stores every value.
import { createPublicClient, erc20Abi, http, isAddress, parseAbi } from "viem";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

/** The same address on every network that has it (viem lists it per chain). */
export const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";
const GET_ETH_BALANCE = parseAbi(["function getEthBalance(address) view returns (uint256)"]);
const HTTP_URL = /^https?:\/\//;
const TIMEOUT_MS = 10_000;
/** An explorer page carries the raw input of 50 transactions: a busy contract's page is near 1 MB and takes ~8 s. */
const EXPLORER_TIMEOUT_MS = 30_000;
const MAX_WALLETS = 200;
const MAX_TOKENS = 50;
/** Calldata bytes per `eth_call`: about 150 balance questions. */
const MULTICALL_BYTES = 16_384;
/** The least time between two requests to one explorer (Blockscout gives 180 a minute without a key). */
export const EXPLORER_PAUSE_MS = 350;
const MAX_LIMIT_WAIT_MS = 10_000;
const MAX_CURSOR_KEYS = 16;

type Address = `0x${string}`;

export function params(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null) throw new RpcFailure(ErrorCode.InvalidParams);
  return value as Record<string, unknown>;
}

export function url(value: unknown): string {
  if (typeof value !== "string" || !HTTP_URL.test(value))
    throw new RpcFailure(ErrorCode.InvalidParams);
  return value;
}

function addresses(value: unknown, min: number, max: number): Address[] {
  const valid =
    Array.isArray(value) &&
    value.length >= min &&
    value.length <= max &&
    value.every((item) => typeof item === "string" && isAddress(item, { strict: true }));
  if (!valid) throw new RpcFailure(ErrorCode.InvalidParams);
  return value as Address[];
}

export async function fromNetwork<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch {
    throw new RpcFailure(ErrorCode.NetworkUnavailable);
  }
}

const digits = (amount: bigint) => amount.toString();

async function viaMulticall(rpcUrl: string, owners: Address[], tokens: Address[]) {
  const node = createPublicClient({
    transport: http(rpcUrl, { timeout: TIMEOUT_MS, retryCount: 0 }),
  });
  const contracts = owners.flatMap((owner) => [
    {
      address: MULTICALL3,
      abi: GET_ETH_BALANCE,
      functionName: "getEthBalance",
      args: [owner],
    } as const,
    ...tokens.map(
      (token) =>
        ({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [owner] }) as const,
    ),
  ]);
  const results = await node.multicall({
    contracts,
    allowFailure: true,
    multicallAddress: MULTICALL3,
    batchSize: MULTICALL_BYTES,
  });
  // With `allowFailure` a failed `eth_call` (no node, no Multicall3) fails every call instead of throwing;
  // `getEthBalance` itself never fails.
  if (results.every((result) => result.status === "failure")) throw new Error("no multicall");
  const amount = (index: number) => {
    const result = results[index];
    return result?.status === "success" ? digits(result.result as bigint) : null;
  };
  const row = tokens.length + 1;
  return {
    native: owners.map((_, i) => amount(i * row)),
    tokens: owners.map((_, i) => tokens.map((_, j) => amount(i * row + 1 + j))),
  };
}

/** A network without Multicall3: the native coin of each wallet in one JSON-RPC batch, no tokens. */
async function nativeOnly(rpcUrl: string, owners: Address[], tokens: Address[]) {
  const node = createPublicClient({
    transport: http(rpcUrl, { timeout: TIMEOUT_MS, retryCount: 0, batch: true }),
  });
  const native = await Promise.all(owners.map((address) => node.getBalance({ address })));
  return { native: native.map(digits), tokens: owners.map(() => tokens.map(() => null)) };
}

const balances: Handler = async (raw) => {
  const p = params(raw);
  const rpcUrl = url(p.rpcUrl);
  const owners = addresses(p.addresses, 1, MAX_WALLETS);
  const tokens = addresses(p.tokens, 0, MAX_TOKENS);
  try {
    return await viaMulticall(rpcUrl, owners, tokens);
  } catch {
    return fromNetwork(() => nativeOnly(rpcUrl, owners, tokens));
  }
};

export function evmDataHandlers(): Record<string, Handler> {
  return { "evm.balances": balances, "evm.history": historyHandler() };
}

// ── History ────────────────────────────────────────────────────────────────────────────────────────────────

const PATHS = {
  transactions: "transactions",
  tokenTransfers: "token-transfers?type=ERC-20",
} as const;
type Kind = keyof typeof PATHS;
type Cursor = Record<string, string | number | boolean | null>;

function cursor(value: unknown): Cursor | null {
  if (value === null || value === undefined) return null;
  const flat =
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length <= MAX_CURSOR_KEYS &&
    Object.values(value).every(
      (item) => item === null || ["string", "number", "boolean"].includes(typeof item),
    );
  if (!flat) throw new RpcFailure(ErrorCode.InvalidParams);
  return value as Cursor;
}

function pageUrl(apiUrl: string, address: Address, kind: Kind, after: Cursor | null): string {
  const base = `${apiUrl.replace(/\/+$/, "")}/api/v2/addresses/${address}/${PATHS[kind]}`;
  if (after === null) return base;
  const query = new URLSearchParams(
    Object.entries(after).map(([key, item]) => [key, String(item)]),
  );
  return `${base}${base.includes("?") ? "&" : "?"}${query}`;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Requests to one explorer go out at most one per pause; one rate limit is waited out once. A Solana node
 * (N04) is asked the same way with a POST (`init`) and its own pause. */
export function pacedFetch(pauseMs = EXPLORER_PAUSE_MS) {
  const nextAt = new Map<string, number>();
  const paced = async (target: string, init?: RequestInit) => {
    const host = new URL(target).host;
    const at = Math.max(Date.now(), nextAt.get(host) ?? 0);
    nextAt.set(host, at + pauseMs);
    // No timer when no pause is due: a zero timer sends late on a loaded machine while the next slot stays put.
    const wait = at - Date.now();
    if (wait > 0) await sleep(wait);
    return fetch(target, { ...init, signal: AbortSignal.timeout(EXPLORER_TIMEOUT_MS) });
  };
  return async (target: string, init?: RequestInit) => {
    const first = await paced(target, init);
    if (first.status !== 429) return first;
    const reset = Number(first.headers.get("x-ratelimit-reset"));
    await sleep(Number.isFinite(reset) && reset > 0 ? Math.min(reset, MAX_LIMIT_WAIT_MS) : 1000);
    return paced(target, init);
  };
}

function text(value: unknown): string {
  if (typeof value !== "string") throw new Error("malformed");
  return value;
}

const maybe = (value: unknown) => (value === null || value === undefined ? null : text(value));
const party = (value: unknown) =>
  value === null || value === undefined ? null : text(params(value).hash);

function transaction(raw: unknown) {
  const item = params(raw);
  const fee = item.fee === null || item.fee === undefined ? null : params(item.fee);
  return {
    hash: text(item.hash),
    from: text(party(item.from)),
    to: party(item.to),
    value: text(item.value),
    fee: fee?.type === "actual" ? text(fee.value) : null,
    status: maybe(item.status),
    timestamp: maybe(item.timestamp),
  };
}

function tokenTransfer(raw: unknown) {
  const item = params(raw);
  const total = params(item.total);
  return {
    hash: text(item.transaction_hash),
    from: text(party(item.from)),
    to: text(party(item.to)),
    value: text(total.value),
    decimals: maybe(total.decimals),
    token: text(params(item.token).address_hash),
    timestamp: maybe(item.timestamp),
  };
}

function page(body: unknown, kind: Kind) {
  const p = params(body);
  if (!Array.isArray(p.items)) throw new Error("malformed");
  const next =
    p.next_page_params === null || p.next_page_params === undefined
      ? null
      : cursor(p.next_page_params);
  const read: (raw: unknown) => object = kind === "transactions" ? transaction : tokenTransfer;
  return { items: p.items.map(read), next };
}

function historyHandler(): Handler {
  const get = pacedFetch();
  return async (raw) => {
    const p = params(raw);
    const apiUrl = url(p.apiUrl);
    const [address] = addresses([p.address], 1, 1);
    if (p.kind !== "transactions" && p.kind !== "tokenTransfers")
      throw new RpcFailure(ErrorCode.InvalidParams);
    const target = pageUrl(apiUrl, address as Address, p.kind, cursor(p.cursor));
    return fromNetwork(async () => {
      const response = await get(target);
      if (!response.ok) throw new Error("status");
      return page(await response.json(), p.kind as Kind);
    });
  };
}
