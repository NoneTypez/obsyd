// One operation of an own exchange adapter (E09, ADR 0091): `adapter.call` names the installed version and the
// operation, outside any run. The adapter's one call is `exchange.request`: the core signs the read (it checks the
// path against the manifest and adds the time, the key and the signature) and the host sends the signed request
// to the manifest's one host. The adapter gets the status and the body; what the core signed with stays here.
import type { PluginManifest } from "@obsyd/plugin-sdk";
import type { CoreRequest } from "../../core.ts";
import type { ProxySpec } from "../../proxy/tunnel.ts";
import { ErrorCode, RpcFailure } from "../../rpc.ts";
import { httpFetch } from "./http.ts";
import { coreRefusal, fieldsOf, refuse } from "./refusal.ts";
import { proxyOf } from "./spec.ts";

export const SIGN_TIMEOUT_MS = 30_000;
/** How long an operation may take: a few reads of the exchange. */
export const ADAPTER_DEADLINE_MS = 60_000;
const OPERATIONS = ["checkKey", "balances"] as const;
const ID = /^[0-9a-f-]{36}$/;
const KEY = /^[a-z0-9][a-z0-9-]{0,63}$/;
const HASH = /^[0-9a-f]{64}$/;
const MAX_PAIRS = 32;

export type AdapterOperation = (typeof OPERATIONS)[number];

export interface AdapterCallSpec {
  readonly callId: string;
  readonly root: string;
  readonly key: string;
  readonly hash: string;
  readonly operation: AdapterOperation;
  /** Test seam of the core's integration tests: a forwarding proxy to the loopback. */
  readonly via: ProxySpec | null;
}

export interface AdapterScope {
  readonly callId: string;
  readonly manifest: PluginManifest;
  readonly core: CoreRequest;
  readonly ca?: string | undefined;
  /** Test seam: the way to the manifest's host (the loopback in tests); production goes straight. */
  readonly via?: ProxySpec | undefined;
}

function text(value: unknown, form: RegExp): string {
  if (typeof value !== "string" || !form.test(value)) throw new RpcFailure(ErrorCode.InvalidParams);
  return value;
}

export function readAdapterSpec(params: unknown): AdapterCallSpec {
  const fields = (params ?? {}) as Record<string, unknown>;
  const operation = fields.operation as AdapterOperation;
  if (!OPERATIONS.includes(operation)) throw new RpcFailure(ErrorCode.InvalidParams);
  if (typeof fields.root !== "string") throw new RpcFailure(ErrorCode.InvalidParams);
  return {
    callId: text(fields.callId, ID),
    root: fields.root,
    key: text(fields.key, KEY),
    hash: text(fields.hash, HASH),
    operation,
    via: fields.via === undefined ? null : proxyOf(fields.via),
  };
}

/** The read the adapter asks for, as the core is asked to sign it. */
function readOf(params: unknown) {
  const { method, path, query = [] } = fieldsOf(params);
  if (method !== "GET" || typeof path !== "string" || path.length > 256) refuse("invalid");
  const pairs = Array.isArray(query) ? query : refuse("invalid");
  const fine = (pair: unknown) =>
    Array.isArray(pair) &&
    pair.length === 2 &&
    pair.every((part) => typeof part === "string" && part.length <= 1024);
  if (pairs.length > MAX_PAIRS || !pairs.every(fine)) refuse("invalid");
  return { method, path, query: pairs as [string, string][] };
}

function signedOf(reply: unknown): { url: string; headers: Record<string, string> } {
  const { url, headers } = (reply ?? {}) as { url?: unknown; headers?: unknown };
  const fine =
    typeof url === "string" &&
    typeof headers === "object" &&
    headers !== null &&
    Object.values(headers).every((value) => typeof value === "string");
  return fine ? { url, headers: headers as Record<string, string> } : refuse("network");
}

/** Serves one call of an adapter process. */
export async function serveAdapter(
  method: string,
  params: unknown,
  signal: AbortSignal,
  scope: AdapterScope,
): Promise<unknown> {
  if (signal.aborted) refuse("stopped");
  if (method !== "adapter.request") return refuse("invalid");
  const read = readOf(params);
  let reply: unknown;
  try {
    reply = await scope.core(
      "adapter_sign_request",
      { callId: scope.callId, ...read },
      SIGN_TIMEOUT_MS,
    );
  } catch (error) {
    throw coreRefusal(error);
  }
  const signed = signedOf(reply);
  const hosts = scope.manifest.hosts ?? [];
  const request = { url: signed.url, method: "GET", headers: signed.headers };
  const answer = await httpFetch(request, {
    hosts,
    proxy: scope.via ?? null,
    signal,
    ca: scope.ca,
  });
  return { status: answer.status, body: answer.body };
}
