// `ctx.sign.evmMessage` on the host (PL07): the text goes to the core with the run and the target the core named for
// this process (`sign_message`); the core finds the target's EVM wallet, signs EIP-191 with its held key and counts
// one action. The host only checks the text's size before asking. Typed data has no method at all.
import type { Hex } from "@obsyd/plugin-sdk";
import type { CoreRequest } from "../../core.ts";
import { SIGN_TIMEOUT_MS } from "../../core.ts";
import { coreRefusal, fieldsOf, refuse } from "./refusal.ts";

export const MAX_MESSAGE_BYTES = 2048;
const SIGNATURE = /^0x[0-9a-f]{128}(1b|1c)$/;

export interface MessageScope {
  readonly runId: string;
  readonly itemId: string;
  readonly core: CoreRequest;
}

function textOf(params: unknown): string {
  const { text, ...rest } = fieldsOf(params);
  const size = typeof text === "string" ? Buffer.byteLength(text, "utf8") : 0;
  if (Object.keys(rest).length > 0 || size === 0 || size > MAX_MESSAGE_BYTES) refuse("invalid");
  return text as string;
}

export async function signMessage(
  params: unknown,
  scope: MessageScope,
): Promise<{ signature: Hex }> {
  const text = textOf(params);
  let reply: unknown;
  try {
    reply = await scope.core(
      "sign_message",
      { runId: scope.runId, itemId: scope.itemId, text },
      SIGN_TIMEOUT_MS,
    );
  } catch (error) {
    throw coreRefusal(error);
  }
  const signature = (reply as { signature?: unknown } | null)?.signature;
  if (typeof signature !== "string" || !SIGNATURE.test(signature)) return refuse("network");
  return { signature: signature as Hex };
}
