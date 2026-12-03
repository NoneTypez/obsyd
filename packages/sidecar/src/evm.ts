// The EVM methods of protocol v1 (N01, ADR 0036). The core sends public data only: a public key, an RPC
// address, a wallet address. The core computes the stored address itself; `evm.address` is its cross-check.
import { createPublicClient, http, isAddress } from "viem";
import { publicKeyToAddress } from "viem/accounts";
import { gatedFetch } from "./net/gate.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

const PUBLIC_KEY = /^0x04[0-9a-fA-F]{128}$/;
const RPC_URL = /^https?:\/\//;
/** How long one node may take; the core waits a little longer. */
const NODE_TIMEOUT_MS = 10_000;

function field(params: unknown, name: string): string {
  if (typeof params !== "object" || params === null) throw new RpcFailure(ErrorCode.InvalidParams);
  const value = (params as Record<string, unknown>)[name];
  if (typeof value !== "string") throw new RpcFailure(ErrorCode.InvalidParams);
  return value;
}

function client(params: unknown) {
  const rpcUrl = field(params, "rpcUrl");
  if (!RPC_URL.test(rpcUrl)) throw new RpcFailure(ErrorCode.InvalidParams);
  return createPublicClient({
    transport: http(rpcUrl, { timeout: NODE_TIMEOUT_MS, retryCount: 0, fetchFn: gatedFetch }),
  });
}

/** Any failure of the node itself (no answer, an error answer, a malformed answer) has one code. */
async function fromNode<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch {
    throw new RpcFailure(ErrorCode.NetworkUnavailable);
  }
}

export function evmHandlers(): Record<string, Handler> {
  return {
    "evm.address": async (params) => {
      const publicKey = field(params, "publicKey");
      if (!PUBLIC_KEY.test(publicKey)) throw new RpcFailure(ErrorCode.InvalidParams);
      return { address: publicKeyToAddress(publicKey as `0x${string}`) };
    },
    "evm.chainId": async (params) => {
      const node = client(params);
      return { chainId: await fromNode(() => node.getChainId()) };
    },
    "evm.balance": async (params) => {
      const node = client(params);
      const address = field(params, "address");
      if (!isAddress(address, { strict: true })) throw new RpcFailure(ErrorCode.InvalidParams);
      const wei = await fromNode(() => node.getBalance({ address }));
      return { amountRaw: wei.toString() };
    },
  };
}
