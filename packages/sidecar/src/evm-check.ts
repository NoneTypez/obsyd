// The dry run and the confirmations of a batch (B01, ADR 0067). `evm.check` asks the node whether a transfer would
// go through — its gas, the EIP-1559 fees and the sender's native balance — without signing or sending anything; a
// node that answers with a refusal (a revert, too little to pay) is told apart from a node that does not answer.
// `evm.receipt` reads what became of a sent transaction. Only public data goes out: addresses, amounts, a hash.
import { BaseError, RpcRequestError } from "viem";
import { callOf, client, fromNode, type Node, readTransfer, type Transfer } from "./evm-send.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

const HASH = /^0x[0-9a-fA-F]{64}$/;
const RPC_URL = /^https?:\/\//;

const invalid = () => new RpcFailure(ErrorCode.InvalidParams);

function chainIdOf(params: unknown): number {
  const chainId = (params as Record<string, unknown>).chainId;
  if (typeof chainId !== "number" || !Number.isSafeInteger(chainId) || chainId < 1) throw invalid();
  return chainId;
}

/** The node answered with an error of its own (as opposed to no answer at all). */
function answered(error: unknown): boolean {
  return error instanceof BaseError && error.walk((e) => e instanceof RpcRequestError) !== null;
}

/** The gas of the transfer, or `null` when the node refuses it. */
async function gasOf(node: Node, transfer: Transfer): Promise<bigint | null> {
  try {
    return await node.estimateGas({ account: transfer.from, ...callOf(transfer) });
  } catch (error) {
    if (answered(error)) return null;
    throw new RpcFailure(ErrorCode.NetworkUnavailable);
  }
}

async function check(params: unknown) {
  const transfer = readTransfer(params);
  const chainId = chainIdOf(params);
  const node = client(transfer.rpcUrl);
  const reported = await fromNode(() => node.getChainId());
  if (reported !== chainId) throw new RpcFailure(ErrorCode.NetworkUnavailable);
  const fees = await fromNode(() => node.estimateFeesPerGas({ chain: null, type: "eip1559" }));
  const gas = await gasOf(node, transfer);
  if (gas === null) return { refused: true };
  const balance = await fromNode(() => node.getBalance({ address: transfer.from }));
  return {
    gas: gas.toString(),
    maxFeePerGas: fees.maxFeePerGas.toString(),
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas.toString(),
    balance: balance.toString(),
  };
}

async function receipt(params: unknown) {
  if (typeof params !== "object" || params === null) throw invalid();
  const { rpcUrl, hash } = params as Record<string, unknown>;
  const valid = typeof rpcUrl === "string" && RPC_URL.test(rpcUrl);
  if (!valid || typeof hash !== "string" || !HASH.test(hash)) throw invalid();
  const node = client(rpcUrl);
  const found = await fromNode(() =>
    node.request({ method: "eth_getTransactionReceipt", params: [hash as `0x${string}`] }),
  );
  if (found === null) return { status: "pending" };
  const status = (found as { status?: unknown }).status;
  if (status === "0x1") return { status: "confirmed" };
  if (status === "0x0") return { status: "reverted" };
  throw new RpcFailure(ErrorCode.NetworkUnavailable);
}

export function evmCheckHandlers(): Record<string, Handler> {
  return { "evm.check": check, "evm.receipt": receipt };
}
