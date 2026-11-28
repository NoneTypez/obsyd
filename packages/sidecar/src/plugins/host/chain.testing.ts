// A local JSON-RPC node of chain 1 and a stand-in core that signs with a fictional key, for the host tests of PL02
// (`ctx.sign.evm`, `ctx.chain.evm`, the example plugin): the node takes any signed transaction, the core answers
// `plugin_step` with null and `sign_request` with the signed bytes, or refuses with `refuse`.
import { type Hex, keccak256 } from "viem";
// check:secrets-allow: the stand-in core signs with a fictional key (repeated bytes), in tests only
import { privateKeyToAccount } from "viem/accounts";
import type { CoreRequest } from "../../core.ts";
import { serve } from "../../evm-data.testing.ts";
import { RpcFailure } from "../../rpc.ts";

// check:secrets-allow: a fictional key of the stand-in core, in this test only
export const account = privateKeyToAccount(`0x${"11".repeat(32)}`);
export const CONTRACT = "0x000000000000000000000000000000000000e0a1";
const GWEI = 1_000_000_000n;

export function node(sent: Hex[]) {
  return serve((_request, body) => {
    const message = JSON.parse(body) as { id: number; method: string; params: unknown[] };
    const answers: Record<string, unknown> = {
      eth_chainId: "0x1",
      eth_getTransactionCount: "0x5",
      eth_getBlockByNumber: {
        number: "0x10",
        hash: `0x${"ab".repeat(32)}`,
        parentHash: `0x${"cd".repeat(32)}`,
        baseFeePerGas: `0x${(10n * GWEI).toString(16)}`,
        gasLimit: "0x1c9c380",
        gasUsed: "0x0",
        timestamp: "0x6553f100",
        transactions: [],
      },
      eth_maxPriorityFeePerGas: `0x${GWEI.toString(16)}`,
      eth_estimateGas: "0xc350",
      eth_call: "0x2a",
      eth_getBalance: "0xde0b6b3a7640000",
      eth_getTransactionReceipt: null,
    };
    if (message.method === "eth_sendRawTransaction") {
      sent.push(message.params[0] as Hex);
      answers.eth_sendRawTransaction = keccak256(message.params[0] as Hex);
    }
    return [
      200,
      JSON.stringify({ jsonrpc: "2.0", id: message.id, result: answers[message.method] }),
    ];
  });
}

export interface Asked {
  method: string;
  params: {
    kind: string;
    runId: string;
    walletId: string;
    network: string;
    claim: object;
    step?: string;
    result?: string;
  };
}

export function core(asked: Asked[], refuse?: number): CoreRequest {
  return async (method, params) => {
    const call = { method, params } as Asked & { params: { tx: Record<string, string> } };
    asked.push(call);
    const judged = method === "sign_request" || method === "estimate_request";
    if (judged && refuse !== undefined) throw new RpcFailure(refuse);
    if (method !== "sign_request") return null;
    const tx = call.params.tx;
    const raw = await account.signTransaction({
      type: "eip1559",
      chainId: Number(tx.chainId),
      nonce: Number(tx.nonce),
      maxPriorityFeePerGas: BigInt(tx.maxPriorityFeePerGas as string),
      maxFeePerGas: BigInt(tx.maxFeePerGas as string),
      gas: BigInt(tx.gas as string),
      to: tx.to as Hex,
      value: BigInt(tx.value as string),
      data: tx.data as Hex,
    });
    return { raw, hash: keccak256(raw) };
  };
}
