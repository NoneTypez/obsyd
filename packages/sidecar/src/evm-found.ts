// Tokens found on EVM wallets (N09, ADR 0098): the amount of exact (wallet, token) pairs and what a token is (its
// `symbol()` — a string, or a bytes32 for old tokens — and `decimals()`), each through Multicall3 in as few
// `eth_call`s as the calldata allows, every one through the request gate. The core checks and stores every value.
import { createPublicClient, erc20Abi, hexToString, http, isAddress, parseAbi } from "viem";
import { fromNetwork, MULTICALL3, params, url } from "./evm-data.ts";
import { gatedFetch } from "./net/gate.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

const TIMEOUT_MS = 10_000;
/** Calldata bytes per `eth_call`: about 150 questions. */
const MULTICALL_BYTES = 16_384;
const MAX_PAIRS = 500;
const MAX_TOKENS = 100;
const BYTES32_SYMBOL = parseAbi(["function symbol() view returns (bytes32)"]);

type Address = `0x${string}`;
type Result = { status: "success" | "failure"; result?: unknown };

const valid = (value: unknown): value is Address =>
  typeof value === "string" && isAddress(value, { strict: true });

function pairs(value: unknown): Array<{ owner: Address; token: Address }> {
  const ok =
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= MAX_PAIRS &&
    value.every(
      (pair) => typeof pair === "object" && pair && valid(pair.owner) && valid(pair.token),
    );
  if (!ok) throw new RpcFailure(ErrorCode.InvalidParams);
  return value as Array<{ owner: Address; token: Address }>;
}

function tokens(value: unknown): Address[] {
  const ok =
    Array.isArray(value) && value.length > 0 && value.length <= MAX_TOKENS && value.every(valid);
  if (!ok) throw new RpcFailure(ErrorCode.InvalidParams);
  return value as Address[];
}

async function multicall(rpcUrl: string, contracts: readonly unknown[]): Promise<Result[]> {
  const node = createPublicClient({
    transport: http(rpcUrl, { timeout: TIMEOUT_MS, retryCount: 0, fetchFn: gatedFetch }),
  });
  const results = (await node.multicall({
    contracts: contracts as Parameters<typeof node.multicall>[0]["contracts"],
    allowFailure: true,
    multicallAddress: MULTICALL3,
    batchSize: MULTICALL_BYTES,
  })) as Result[];
  // A failed `eth_call` (no node, no Multicall3) fails every call instead of throwing.
  if (results.length > 0 && results.every((r) => r.status === "failure")) {
    const probe = await node.getChainId().catch(() => null);
    if (probe === null) throw new Error("no node");
  }
  return results;
}

const value = (result: Result | undefined) => (result?.status === "success" ? result.result : null);

const tokenBalances: Handler = async (raw) => {
  const p = params(raw);
  const rpcUrl = url(p.rpcUrl);
  const asked = pairs(p.pairs);
  const contracts = asked.map(
    ({ owner, token }) =>
      ({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [owner] }) as const,
  );
  const results = await fromNetwork(() => multicall(rpcUrl, contracts));
  return { amounts: results.map((r) => (r.status === "success" ? String(r.result) : null)) };
};

function bytes32Text(hex: unknown): string | null {
  if (typeof hex !== "string") return null;
  const text = hexToString(hex as Address, { size: 32 }).replace(/\0+$/, "");
  return text === "" ? null : text;
}

const tokenMeta: Handler = async (raw) => {
  const p = params(raw);
  const rpcUrl = url(p.rpcUrl);
  const asked = tokens(p.tokens);
  const contracts = asked.flatMap((address) => [
    { address, abi: erc20Abi, functionName: "symbol" } as const,
    { address, abi: erc20Abi, functionName: "decimals" } as const,
  ]);
  const results = await fromNetwork(() => multicall(rpcUrl, contracts));
  const symbols = asked.map((_, i) => value(results[i * 2]) as string | null);
  const missing = asked.filter((_, i) => symbols[i] === null);
  if (missing.length > 0) {
    const old = missing.map(
      (address) => ({ address, abi: BYTES32_SYMBOL, functionName: "symbol" }) as const,
    );
    const again = await fromNetwork(() => multicall(rpcUrl, old));
    missing.forEach((address, j) => {
      symbols[asked.indexOf(address)] = bytes32Text(value(again[j]));
    });
  }
  return {
    tokens: asked.map((_, i) => {
      const decimals = value(results[i * 2 + 1]);
      return {
        symbol: symbols[i] ?? null,
        decimals: typeof decimals === "number" ? decimals : null,
      };
    }),
  };
};

export function evmFoundHandlers(): Record<string, Handler> {
  return { "evm.tokenBalances": tokenBalances, "evm.tokenMeta": tokenMeta };
}
