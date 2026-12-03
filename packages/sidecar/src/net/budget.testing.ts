// Stand-in public services for the 1000-wallet budget test (N09, ADR 0098): each answers like the real one with
// empty wallets and refuses with 429 past its limit. Where a service publishes a limit (Solana's public RPC: 100
// requests in 10 s, 40 of one method; toncenter without a key: one a second) the stand-in refuses past it; where it
// does not, it refuses past our own budget of the gate, which is stricter than anything the service tolerates.
import { randomBytes } from "node:crypto";
import {
  decodeFunctionData,
  encodeFunctionResult,
  getAddress,
  type Hex,
  multicall3Abi,
} from "viem";

type Window = { ms: number; limit: number; method?: boolean };

/** The refusal rules by host: the published limits, else a minute of our own budget. */
export const LIMITS: Record<string, Window[]> = {
  "api.mainnet-beta.solana.com": [
    { ms: 10_000, limit: 100 },
    { ms: 10_000, limit: 40, method: true },
  ],
  "toncenter.com": [{ ms: 1_000, limit: 1 }],
};

export interface Seen {
  at: number;
  host: string;
  method: string;
}

const ZERO = `0x${"00".repeat(32)}` as Hex;

function evmResult(request: { method: string; params?: unknown[] }): unknown {
  if (request.method === "eth_chainId") return "0x1";
  if (request.method !== "eth_call") return "0x1";
  const data = (request.params?.[0] as { data: Hex } | undefined)?.data ?? "0x";
  const { args } = decodeFunctionData({ abi: multicall3Abi, data });
  const calls = args[0] as readonly unknown[];
  const result = calls.map(() => ({ success: true, returnData: ZERO }));
  return encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result });
}

function solanaResult(call: { method: string; params: unknown[] }): unknown {
  const context = { slot: 1 };
  if (call.method === "getMultipleAccounts")
    return { context, value: (call.params[0] as unknown[]).map(() => null) };
  return { context, value: [] };
}

function suiData(variables: Record<string, unknown>) {
  const data: Record<string, unknown> = {};
  for (const name of Object.keys(variables))
    data[`w${name.slice(1)}`] = { balances: { nodes: [] } };
  return { data };
}

function answer(url: URL, body: string): { body: unknown; method: string } {
  const host = url.hostname;
  if (host === "api.mainnet-beta.solana.com") {
    const calls = JSON.parse(body) as Array<{ id: number; method: string; params: unknown[] }>;
    const replies = calls.map((c) => ({ jsonrpc: "2.0", id: c.id, result: solanaResult(c) }));
    return { body: replies, method: calls[0]?.method ?? "" };
  }
  if (host === "toncenter.com") {
    const field = url.pathname.endsWith("accountStates") ? "accounts" : "jetton_wallets";
    return { body: { [field]: [] }, method: url.pathname };
  }
  if (host === "graphql.mainnet.sui.io") {
    const asked = JSON.parse(body) as { variables: Record<string, unknown> };
    return { body: suiData(asked.variables), method: "graphql" };
  }
  if (host === "coins.llama.fi")
    return { body: { coins: {} }, method: url.pathname.split("/")[1] ?? "" };
  const request = JSON.parse(body) as { id: number; method: string; params?: unknown[] };
  return {
    body: { jsonrpc: "2.0", id: request.id, result: evmResult(request) },
    method: request.method,
  };
}

/**
 * A `fetch` that plays the services; it keeps every request it answered and every refusal it gave. `budget` is the
 * gate's (passed in: the gate must load after the clock is faked).
 */
export function standIn(now: () => number, budget: (host: string) => number) {
  const ownLimit = (host: string): Window[] => [{ ms: 60_000, limit: budget(host) }];
  const seen: Seen[] = [];
  const refused: Seen[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input : input.url,
    );
    const body = typeof init?.body === "string" ? init.body : "";
    const reply = answer(url, body);
    const asked: Seen = { at: now(), host: url.hostname, method: reply.method };
    const windows = LIMITS[asked.host] ?? ownLimit(asked.host);
    const over = windows.some((w) => {
      const inWindow = seen.filter(
        (s) =>
          s.host === asked.host &&
          s.at > asked.at - w.ms &&
          (!w.method || s.method === asked.method),
      );
      return inWindow.length + 1 > w.limit;
    });
    if (over) {
      refused.push(asked);
      return new Response("", { status: 429 });
    }
    seen.push(asked);
    return new Response(JSON.stringify(reply.body), {
      headers: { "content-type": "application/json" },
    });
  };
  return { fetch, seen, refused };
}

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function base58(bytes: Buffer): string {
  let number = BigInt(`0x${bytes.toString("hex")}`);
  let text = "";
  while (number > 0n) {
    text = ALPHABET[Number(number % 58n)] + text;
    number /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    text = `1${text}`;
  }
  return text;
}

/** Fictional wallets of each network, `count` of each. */
export function wallets(count: number) {
  const many = <T>(make: () => T) => Array.from({ length: count }, make);
  return {
    solana: many(() => base58(randomBytes(32))),
    ton: many(() => `0:${randomBytes(32).toString("hex")}`),
    sui: many(() => `0x${randomBytes(32).toString("hex")}`),
    evm: many(() => getAddress(`0x${randomBytes(20).toString("hex")}`)),
  };
}

/** Fictional EVM token contracts. */
export const contracts = (count: number) =>
  Array.from({ length: count }, () => getAddress(`0x${randomBytes(20).toString("hex")}`));

/** Lists of at most 100 coins and 3500 characters, as the core cuts them (`prices/found.rs`). */
export function coinBatches(coins: string[]): string[][] {
  const cut: string[][] = [];
  for (const coin of coins) {
    const last = cut[cut.length - 1];
    if (last && last.length < 100 && [...last, coin].join(",").length <= 3500) last.push(coin);
    else cut.push([coin]);
  }
  return cut;
}

export const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, i * size + size),
  );
