// How the host refuses a `ctx` call (PL02, ADR 0082): an error with a `RefusalCode` of the SDK, which the plugin's
// side of the channel turns into `PluginCallError.code`. The message is fixed; it never repeats a value of the call.
import type { RefusalCode } from "@obsyd/plugin-sdk";
import { ErrorCode, RpcFailure } from "../../rpc.ts";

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
    case ErrorCode.ExchangeAuth:
    case ErrorCode.ExchangePermission:
    case ErrorCode.OperationNotAllowed:
    case ErrorCode.HostNotAllowed:
      return new Refused("notAllowed");
    case ErrorCode.NotFound:
      return new Refused("missing");
    case ErrorCode.InvalidParams:
      return new Refused("invalid");
    default:
      return new Refused("network");
  }
}
