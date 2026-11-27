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

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const QUANTITY = /^0x[0-9a-fA-F]{1,64}$/;

/** A JSON-RPC quantity as decimal digits, exactly (never a float); anything else is a node failure. */
function digitsOf(value: unknown): string {
  if (typeof value !== "string" || !QUANTITY.test(value)) {
    throw new RpcFailure(ErrorCode.NetworkUnavailable);
  }
  return BigInt(value).toString();
}

/** What a mined receipt says: the status, the gas used, its price and, on an OP-stack chain, the L1 data fee. */
function minedOf(found: Record<string, unknown>) {
  const status = { "0x1": "confirmed", "0x0": "reverted" }[String(found.status)];
  if (!status) throw new RpcFailure(ErrorCode.NetworkUnavailable);
  const paid = {
    status,
    gasUsed: digitsOf(found.gasUsed),
    effectiveGasPrice: digitsOf(found.effectiveGasPrice),
  };
  return found.l1Fee === undefined || found.l1Fee === null
    ? paid
    : { ...paid, l1Fee: digitsOf(found.l1Fee) };
}

function readReceipt(params: unknown) {
  if (typeof params !== "object" || params === null) throw invalid();
  const { rpcUrl, hash, from } = params as Record<string, unknown>;
  const valid = typeof rpcUrl === "string" && RPC_URL.test(rpcUrl);
  if (!valid || typeof hash !== "string" || !HASH.test(hash)) throw invalid();
  if (from !== undefined && (typeof from !== "string" || !ADDRESS.test(from))) throw invalid();
  return { rpcUrl, hash: hash as `0x${string}`, from: from as `0x${string}` | undefined };
}

// What became of a sent transaction (B01; W07b, ADR 0079). Pending with the sender asked: its mined nonce too, so
// the core can tell a transaction the network may still take from one another transaction replaced.
async function receipt(params: unknown) {
  const { rpcUrl, hash, from } = readReceipt(params);
  const node = client(rpcUrl);
  const found = await fromNode(() =>
    node.request({ method: "eth_getTransactionReceipt", params: [hash] }),
  );
  if (found !== null && typeof found === "object") {
    return minedOf(found as Record<string, unknown>);
  }
  if (found !== null) throw new RpcFailure(ErrorCode.NetworkUnavailable);
  if (from === undefined) return { status: "pending" };
  const count = await fromNode(() =>
    node.request({ method: "eth_getTransactionCount", params: [from, "latest"] }),
  );
  return { status: "pending", nonce: digitsOf(count) };
}

export function evmCheckHandlers(): Record<string, Handler> {
  return { "evm.check": check, "evm.receipt": receipt };
}
