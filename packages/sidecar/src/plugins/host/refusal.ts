// How the host refuses a `ctx` call (PL02, ADR 0082): an error with a `RefusalCode` of the SDK, which the plugin's
// side of the channel turns into `PluginCallError.code`. The message is fixed; it never repeats a value of the call.
import type { RefusalCode } from "@obsyd/plugin-sdk";

export class Refused extends Error {
  readonly code: RefusalCode;
  constructor(code: RefusalCode) {
    super(`the host refused the call: ${code}`);
    this.code = code;
  }
}

export const refuse = (code: RefusalCode): never => {
  throw new Refused(code);
};

/** The code of an error a host call ended with; anything that is not a refusal is `network`. */
export function refusalCode(error: unknown): RefusalCode {
  return error instanceof Refused ? error.code : "network";
}

export function fieldsOf(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) refuse("invalid");
  return value as Record<string, unknown>;
}
