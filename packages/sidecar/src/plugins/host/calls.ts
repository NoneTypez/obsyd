// The `ctx` calls of one plugin process (PL02, ADR 0082): each method of the channel is judged against the manifest
// (`requests`, `hosts`, `steps`) before anything happens, then served by the host: steps go to the core's run log,
// requests and chain reads leave from the sidecar, signatures are asked from the core. PL07 adds message signatures,
// the token of an account in a request and the exchange reads, each served by the core for the target it named.
// PL03 adds `browser.*`, served by the target's browser (`../browser/`), which asks the core for an account's password
// for the page's host only. In the trial (`dry`, RN03b) only reads leave: a signature is estimated, a message is not
// signed, a request is GET or HEAD, a step is checked and not logged, and the browser only judges its calls.
import type { PluginRequest } from "@obsyd/plugin-sdk";
import type { CoreRequest } from "../../core.ts";
import { ErrorCode, RpcFailure } from "../../rpc.ts";
import type { PasswordAsk } from "../browser/session.ts";
import { chainRead } from "./chain.ts";
import { depositAddress, exchangeBalances, type ReadBalances } from "./exchange.ts";
import { httpFetch, type TokenAsk } from "./http.ts";
import { signMessage } from "./message.ts";
import { coreRefusal, fieldsOf, Refused, refuse } from "./refusal.ts";
import { signEvm } from "./sign.ts";
import type { Installed } from "./spec.ts";

export const STEP_TIMEOUT_MS = 10_000;
const RESULTS = ["ok", "failed", "skipped"];

export interface CallScope extends Installed {
  readonly signal: AbortSignal;
  readonly core: CoreRequest;
  /** Test seam: a certificate the requests trust besides the system ones. */
  readonly ca?: string | undefined;
  /** Test seam: the read of an exchange account's balances. */
  readonly readBalances?: ReadBalances | undefined;
  /** The target's browser (PL03), when the manifest requests one. */
  readonly browser?: BrowserCalls | undefined;
}

/** The browser of one target: a real one in a run, a judge of calls in the trial. */
export interface BrowserCalls {
  call(method: string, params: unknown, signal: AbortSignal): Promise<unknown>;
  dispose(): Promise<void>;
}

function needs(scope: CallScope, request: PluginRequest): void {
  if (!(scope.manifest.requests ?? []).includes(request)) refuse("notRequested");
}

async function step(params: unknown, scope: CallScope): Promise<null> {
  const { step: name, result } = fieldsOf(params);
  const known = typeof name === "string" && (scope.manifest.steps ?? []).includes(name);
  if (!known || typeof result !== "string" || !RESULTS.includes(result)) refuse("invalid");
  // A trial keeps no run log (RN03b).
  if (scope.spec.mode === "dry") return null;
  try {
    await scope.core(
      "plugin_step",
      { runId: scope.spec.runId, itemId: scope.spec.itemId, step: name, result },
      STEP_TIMEOUT_MS,
    );
  } catch (error) {
    const code = error instanceof RpcFailure ? error.code : undefined;
    const stopped = code === ErrorCode.RunStopped || code === ErrorCode.RunPaused;
    throw new Refused(stopped ? "stopped" : "invalid");
  }
  return null;
}

/** In the trial only reads leave (RN03b): a request that could change something on a site is not made. */
function readsOnly(params: unknown): void {
  const method = (params as { method?: unknown } | null)?.method ?? "GET";
  if (method !== "GET" && method !== "HEAD") refuse("notAllowed");
}

const HEADER = /^[\x21-\x7e]+( [\x21-\x7e]+)?$/;

/** The `Authorization` of an account's token, asked from the core for one request. */
function tokenOf(scope: CallScope) {
  return async (ask: TokenAsk): Promise<string> => {
    const { runId, itemId } = scope.spec;
    const reply = await scope.core("account_token", { runId, itemId, ...ask }, STEP_TIMEOUT_MS);
    const header = (reply as { header?: unknown } | null)?.header;
    if (typeof header !== "string" || !HEADER.test(header)) throw new Refused("network");
    return header;
  };
}

/** The password of the target's account for the page's host, from the core (PL03); the core judges the host. */
export function passwordOf(scope: Pick<CallScope, "spec" | "core">) {
  return async (ask: PasswordAsk): Promise<string> => {
    const { runId, itemId } = scope.spec;
    let reply: unknown;
    try {
      reply = await scope.core("account_password", { runId, itemId, ...ask }, STEP_TIMEOUT_MS);
    } catch (error) {
      const outside = error instanceof RpcFailure && error.code === ErrorCode.NotAllowlisted;
      throw outside ? new Refused("hostNotAllowed") : coreRefusal(error);
    }
    const password = (reply as { password?: unknown } | null)?.password;
    if (typeof password !== "string" || password === "") throw new Refused("network");
    return password;
  };
}

function exchangeCall(method: string, params: unknown, scope: CallScope): Promise<unknown> {
  needs(scope, "exchange");
  const { runId, itemId } = scope.spec;
  const place = { runId, itemId, core: scope.core, readBalances: scope.readBalances };
  if (method === "exchange.balances") return exchangeBalances(params, place);
  if (method === "exchange.depositAddress") return depositAddress(params, place);
  return refuse("invalid");
}

/** Serves one call of the plugin; resolves with its answer or rejects with a `Refused`. */
export async function dispatch(
  method: string,
  params: unknown,
  scope: CallScope,
): Promise<unknown> {
  if (scope.signal.aborted) refuse("stopped");
  if (method === "log.step") return step(params, scope);
  if (method === "http.fetch") {
    needs(scope, "network");
    if (scope.spec.mode === "dry") readsOnly(params);
    const hosts = scope.manifest.hosts ?? [];
    return httpFetch(params, {
      hosts,
      proxy: scope.spec.proxy,
      signal: scope.signal,
      ca: scope.ca,
      token: tokenOf(scope),
    });
  }
  if (method.startsWith("chain.evm.")) {
    needs(scope, "network");
    return chainRead(method.slice("chain.evm.".length), params, scope.spec.rpc);
  }
  if (method === "sign.evm") {
    needs(scope, "signing");
    const { runId, mode, wallet, rpc } = scope.spec;
    return signEvm(params, { runId, mode, wallet, rpc, core: scope.core });
  }
  if (method === "sign.evmMessage") {
    needs(scope, "signing");
    // A signature is a signature: the trial signs nothing (RN03b).
    if (scope.spec.mode === "dry") refuse("notAllowed");
    const { runId, itemId } = scope.spec;
    return signMessage(params, { runId, itemId, core: scope.core });
  }
  if (method.startsWith("exchange.")) return exchangeCall(method, params, scope);
  if (method.startsWith("browser.")) {
    needs(scope, "browser");
    const browser = scope.browser ?? refuse("missing");
    return browser.call(method.slice("browser.".length), params, scope.signal);
  }
  return refuse("invalid");
}
