// `ctx.sign.evm` on the host (PL02, ADR 0082): the sidecar builds the EIP-1559 transaction from the target's EVM
// wallet (nonce and fees from the node, as W07), asks the core with the run and wallet the core named for this
// target — never ones the plugin passes — and sends exactly the signed bytes. A transaction without data is a
// transfer (`native`); with data it is a contract call (`call`), which the core checks against the run's contracts
// and counts its value into the spend. The key never comes here.
import type { SentTransaction } from "@obsyd/plugin-sdk";
import type { CoreRequest } from "../../core.ts";
import { SIGN_TIMEOUT_MS } from "../../core.ts";
import { buildCall, fromNode, signedOf } from "../../evm-send.ts";
import { ErrorCode, RpcFailure } from "../../rpc.ts";
import { addressOf, hexOf, nodeOf, type Rpc } from "./chain.ts";
import { fieldsOf, Refused, refuse } from "./refusal.ts";

const DIGITS = /^(0|[1-9][0-9]{0,77})$/;

export interface SignScope {
  readonly runId: string;
  /** The target's EVM wallet: its id in the core and its address; none when it has no EVM wallet. */
  readonly wallet: { readonly id: string; readonly address: string } | null;
  readonly rpc: Rpc;
  readonly core: CoreRequest;
}

/** A refusal of the core as the plugin's code. */
export function coreRefusal(error: unknown): Refused {
  if (error instanceof Refused) return error;
  const code = error instanceof RpcFailure ? error.code : undefined;
  switch (code) {
    case ErrorCode.RunStopped:
    case ErrorCode.RunPaused:
      return new Refused("stopped");
    case ErrorCode.RunLimit:
      return new Refused("limit");
    case ErrorCode.ClaimMismatch:
    case ErrorCode.NotAllowlisted:
    case ErrorCode.RunNotAllowed:
    case ErrorCode.NoPrice:
      return new Refused("notAllowed");
    default:
      return new Refused("network");
  }
}

function amountOf(value: unknown): bigint {
  if (value === undefined) return 0n;
  if (typeof value !== "string" || !DIGITS.test(value)) refuse("invalid");
  return BigInt(value as string);
}

export async function signEvm(params: unknown, scope: SignScope): Promise<SentTransaction> {
  const fields = fieldsOf(params);
  if (scope.wallet === null) return refuse("missing");
  const { chainId, node } = nodeOf(fields, scope.rpc);
  const to = addressOf(fields.to);
  const value = amountOf(fields.value);
  const data = fields.data === undefined ? "0x" : hexOf(fields.data);
  const from = addressOf(scope.wallet.address);
  try {
    const tx = await buildCall(node, from, { to, value, data }, chainId);
    const call = data === "0x" ? "native" : "call";
    const claim = {
      recipient: to,
      amount: value.toString(),
      ...(call === "call" ? { contract: to } : {}),
    };
    const reply = await scope.core(
      "sign_request",
      {
        runId: scope.runId,
        walletId: scope.wallet.id,
        network: `evm:${chainId}`,
        kind: call,
        tx,
        claim,
      },
      SIGN_TIMEOUT_MS,
    );
    const signed = signedOf(reply);
    const taken = await fromNode(() =>
      node.sendRawTransaction({ serializedTransaction: signed.raw }),
    );
    if (taken.toLowerCase() !== signed.hash.toLowerCase()) return refuse("network");
    return { hash: signed.hash, simulated: false };
  } catch (error) {
    throw coreRefusal(error);
  }
}
