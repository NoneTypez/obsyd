import ccxt from "ccxt";
import { ErrorCode, RpcFailure } from "../rpc.ts";

/**
 * A failure of an exchange read as a protocol error (E01, ADR 0059): a refused key (bad key, bad signature, a
 * suspended account), a missing permission, a network that does not answer, or any other refusal. A refusal of
 * the core (locked vault, host or operation not allowed) keeps its code. ccxt's `PermissionDenied` is a kind of
 * `AuthenticationError`, so it is asked first.
 */
export function classify(error: unknown): RpcFailure {
  if (error instanceof RpcFailure) return error;
  if (error instanceof ccxt.PermissionDenied) return new RpcFailure(ErrorCode.ExchangePermission);
  if (error instanceof ccxt.AuthenticationError) return new RpcFailure(ErrorCode.ExchangeAuth);
  if (error instanceof ccxt.NetworkError) return new RpcFailure(ErrorCode.NetworkUnavailable);
  return new RpcFailure(ErrorCode.ExchangeRefused);
}
