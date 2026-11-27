// The facts of the Example Drop (SPEC.md, sections 3 and 6). Made up: the host and the contract do not exist.
import type { Hex, HttpReply } from "@obsyd/plugin-sdk";

/** Ethereum, and the drop contract of manifest.json `contracts`. */
export const DROP = { chainId: 1, contract: "0x000000000000000000000000000000000000e0a1" } as const;

/** The call data of `claim()`: its 4-byte selector, no arguments. */
export const CLAIM_CALL: Hex = "0x4e71d92d";

export function eligibilityUrl(address: string): string {
  return `https://api.example.org/drop/eligibility?address=${encodeURIComponent(address)}`;
}

/** Only a 200 with `"eligible": true` is eligible; anything else is not. */
export function isEligible(reply: HttpReply): boolean {
  if (reply.status !== 200) return false;
  try {
    return (JSON.parse(reply.body) as { eligible?: unknown }).eligible === true;
  } catch {
    return false;
  }
}
