// The `ctx` calls of one plugin process (PL02, ADR 0082): each method of the channel is judged against the manifest
// (`requests`, `hosts`, `steps`) before anything happens, then served by the host: steps go to the core's run log,
// requests and chain reads leave from the sidecar, signatures are asked from the core. What v1 does not serve is
// refused: `sign.evmMessage`, `exchange.*` and `http` with `auth` wait for PL07, `browser.*` for PL03.
import type { PluginRequest } from "@obsyd/plugin-sdk";
import type { CoreRequest } from "../../core.ts";
import { ErrorCode, RpcFailure } from "../../rpc.ts";
import { chainRead } from "./chain.ts";
import { httpFetch } from "./http.ts";
import { fieldsOf, Refused, refuse } from "./refusal.ts";
import { signEvm } from "./sign.ts";
import type { Installed } from "./spec.ts";

export const STEP_TIMEOUT_MS = 10_000;
const RESULTS = ["ok", "failed", "skipped"];

export interface CallScope extends Installed {
  readonly signal: AbortSignal;
  readonly core: CoreRequest;
  /** Test seam: a certificate the requests trust besides the system ones. */
  readonly ca?: string | undefined;
}

function needs(scope: CallScope, request: PluginRequest): void {
  if (!(scope.manifest.requests ?? []).includes(request)) refuse("notRequested");
}

async function step(params: unknown, scope: CallScope): Promise<null> {
  const { step: name, result } = fieldsOf(params);
  const known = typeof name === "string" && (scope.manifest.steps ?? []).includes(name);
  if (!known || typeof result !== "string" || !RESULTS.includes(result)) refuse("invalid");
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

function later(scope: CallScope, request: PluginRequest): never {
  needs(scope, request);
  return refuse("notAllowed");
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
    const hosts = scope.manifest.hosts ?? [];
    return httpFetch(params, {
      hosts,
      proxy: scope.spec.proxy,
      signal: scope.signal,
      ca: scope.ca,
    });
  }
  if (method.startsWith("chain.evm.")) {
    needs(scope, "network");
    return chainRead(method.slice("chain.evm.".length), params, scope.spec.rpc);
  }
  if (method === "sign.evm") {
    needs(scope, "signing");
    const { runId, wallet, rpc } = scope.spec;
    return signEvm(params, { runId, wallet, rpc, core: scope.core });
  }
  if (method === "sign.evmMessage") return later(scope, "signing");
  if (method.startsWith("exchange.")) return later(scope, "exchange");
  if (method.startsWith("browser.")) return later(scope, "browser");
  return refuse("invalid");
}
