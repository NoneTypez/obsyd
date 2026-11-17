import type { CoreSign, SignedRequest } from "./exchange/delegate.ts";
import { ErrorCode, RpcFailure } from "./rpc.ts";

/** How the sidecar sends a request to the core. */
export type CoreRequest = (method: string, params: unknown, timeoutMs: number) => Promise<unknown>;

export const SIGN_TIMEOUT_MS = 30_000;

function isSignedRequest(value: unknown): value is SignedRequest {
  if (typeof value !== "object" || value === null) return false;
  const { url, headers, body } = value as Record<string, unknown>;
  const headersOk =
    typeof headers === "object" &&
    headers !== null &&
    Object.values(headers).every((header) => typeof header === "string");
  return typeof url === "string" && headersOk && (body === null || typeof body === "string");
}

/** `sign_exchange_request` of protocol v1: the core signs and fills the request (ADR 0028). */
export function coreSign(request: CoreRequest): CoreSign {
  return async (call) => {
    const reply = await request("sign_exchange_request", call, SIGN_TIMEOUT_MS);
    if (!isSignedRequest(reply)) throw new RpcFailure(ErrorCode.Internal);
    return reply;
  };
}
