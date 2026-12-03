// A single transfer (W07, ADR 0052): `evm.quote` estimates the gas and the EIP-1559 fees of a transfer, `evm.send`
// builds the transaction, asks the core to sign it (`sign_request`: the core reads the bytes itself and checks them
// against the claim and the run) and sends exactly the signed bytes. The key never comes here: only `{raw, hash}`.
import {
  createPublicClient,
  encodeFunctionData,
  erc20Abi,
  type Hex,
  http,
  isAddress,
  keccak256,
} from "viem";
import { type CoreRequest, SIGN_TIMEOUT_MS } from "./core.ts";
import { gatedFetch } from "./net/gate.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";

const RPC_URL = /^https?:\/\//;
const DIGITS = /^(0|[1-9][0-9]*)$/;
const NETWORK = /^evm:([1-9][0-9]*)$/;
const HEX = /^0x([0-9a-fA-F]{2})*$/;
/** How long one node may take; the core waits a little longer. */
const NODE_TIMEOUT_MS = 10_000;

export interface Transfer {
  rpcUrl: string;
  from: Hex;
  kind: "native" | "token";
  recipient: Hex;
  /** Integer base units as decimal text. */
  amount: string;
  contract?: Hex;
}

const invalid = () => new RpcFailure(ErrorCode.InvalidParams);

function text(params: Record<string, unknown>, name: string): string {
  const value = params[name];
  if (typeof value !== "string") throw invalid();
  return value;
}

function address(params: Record<string, unknown>, name: string): Hex {
  const value = text(params, name);
  if (!isAddress(value)) throw invalid();
  return value;
}

export function readTransfer(params: unknown): Transfer {
  if (typeof params !== "object" || params === null) throw invalid();
  const fields = params as Record<string, unknown>;
  const rpcUrl = text(fields, "rpcUrl");
  const kind = text(fields, "kind");
  const amount = text(fields, "amount");
  if (!RPC_URL.test(rpcUrl) || !DIGITS.test(amount)) throw invalid();
  const base = {
    rpcUrl,
    from: address(fields, "from"),
    recipient: address(fields, "recipient"),
    amount,
  };
  if (kind === "native") return { ...base, kind };
  if (kind === "token") return { ...base, kind, contract: address(fields, "contract") };
  throw invalid();
}

/** What the transaction calls: the recipient with the value, or the token contract with `transfer` data. */
export function callOf(transfer: Transfer): { to: Hex; value: bigint; data: Hex } {
  if (transfer.kind === "native" || !transfer.contract) {
    return { to: transfer.recipient, value: BigInt(transfer.amount), data: "0x" };
  }
  const data = encodeFunctionData({
    abi: erc20Abi,
    functionName: "transfer",
    args: [transfer.recipient, BigInt(transfer.amount)],
  });
  return { to: transfer.contract, value: 0n, data };
}

export function client(rpcUrl: string) {
  return createPublicClient({
    transport: http(rpcUrl, { timeout: NODE_TIMEOUT_MS, retryCount: 0, fetchFn: gatedFetch }),
  });
}
export type Node = ReturnType<typeof client>;

/** Any failure of the node itself (no answer, an error answer, a malformed answer) has one code. */
export async function fromNode<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch {
    throw new RpcFailure(ErrorCode.NetworkUnavailable);
  }
}

/** What a transaction calls: the address, the native value and the data. */
export interface EvmCall {
  to: Hex;
  value: bigint;
  data: Hex;
}

async function estimateCall(node: Node, from: Hex, call: EvmCall) {
  const [fees, gas] = await fromNode(() =>
    Promise.all([
      node.estimateFeesPerGas({ chain: null, type: "eip1559" }),
      node.estimateGas({ account: from, ...call }),
    ]),
  );
  return { call, gas, fees };
}

const estimate = (node: Node, transfer: Transfer) =>
  estimateCall(node, transfer.from, callOf(transfer));

async function quote(params: unknown) {
  const transfer = readTransfer(params);
  const { gas, fees } = await estimate(client(transfer.rpcUrl), transfer);
  return {
    gas: gas.toString(),
    maxFeePerGas: fees.maxFeePerGas.toString(),
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas.toString(),
  };
}

interface RunOf {
  runId: string;
  walletId: string;
  network: string;
  chainId: number;
}

function readRun(params: unknown): RunOf {
  const fields = params as Record<string, unknown>;
  const network = text(fields, "network");
  const chainId = Number(NETWORK.exec(network)?.[1] ?? Number.NaN);
  if (!Number.isSafeInteger(chainId)) throw invalid();
  return { runId: text(fields, "runId"), walletId: text(fields, "walletId"), network, chainId };
}

/** The unsigned transaction on chain `chainId`, as `sign_request` carries it: numbers as decimal text. */
export async function buildCall(node: Node, from: Hex, wanted: EvmCall, chainId: number) {
  const reported = await fromNode(() => node.getChainId());
  if (reported !== chainId) throw new RpcFailure(ErrorCode.NetworkUnavailable);
  const nonce = await fromNode(() =>
    node.getTransactionCount({ address: from, blockTag: "pending" }),
  );
  const { call, gas, fees } = await estimateCall(node, from, wanted);
  return {
    chainId,
    nonce,
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas.toString(),
    maxFeePerGas: fees.maxFeePerGas.toString(),
    gas: gas.toString(),
    to: call.to,
    value: call.value.toString(),
    data: call.data,
  };
}

/** The core's answer: signed bytes and their own hash, or the transaction is not sent. */
export function signedOf(reply: unknown): { raw: Hex; hash: Hex } {
  const { raw, hash } = (reply ?? {}) as Record<string, unknown>;
  const valid = typeof raw === "string" && HEX.test(raw) && typeof hash === "string";
  if (!valid || keccak256(raw as Hex) !== hash.toLowerCase()) {
    throw new RpcFailure(ErrorCode.SigningFailed);
  }
  return { raw: raw as Hex, hash: hash as Hex };
}

function send(core: CoreRequest): Handler {
  return async (params) => {
    const transfer = readTransfer(params);
    const run = readRun(params);
    const node = client(transfer.rpcUrl);
    const tx = await buildCall(node, transfer.from, callOf(transfer), run.chainId);
    const claim = {
      recipient: transfer.recipient,
      amount: transfer.amount,
      ...(transfer.contract ? { contract: transfer.contract } : {}),
    };
    const { chainId: _, ...request } = run;
    const reply = await core(
      "sign_request",
      { ...request, kind: transfer.kind, tx, claim },
      SIGN_TIMEOUT_MS,
    );
    const signed = signedOf(reply);
    const taken = await fromNode(() =>
      node.sendRawTransaction({ serializedTransaction: signed.raw }),
    );
    if (taken.toLowerCase() !== signed.hash.toLowerCase()) {
      throw new RpcFailure(ErrorCode.NetworkUnavailable);
    }
    return { hash: signed.hash };
  };
}

export function evmSendHandlers(core: CoreRequest): Record<string, Handler> {
  return { "evm.quote": quote, "evm.send": send(core) };
}
