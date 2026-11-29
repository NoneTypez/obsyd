// The plugin methods of protocol v1 (PL02, ADR 0082): the install and removal of versions, one target of a run, the
// abort of a run's targets and the short log. The core calls them; the plugins never see this side.
import type { CoreRequest } from "../../core.ts";
import { ErrorCode, type Handler, RpcFailure } from "../../rpc.ts";
import { installHandlers } from "../install.ts";
import { readAdapterSpec } from "./adapter.ts";
import { ConsoleLog } from "./console.ts";
import { PluginRunner, type RunnerOptions } from "./runner.ts";
import { readSpec } from "./spec.ts";

const ID = /^[0-9a-f-]{36}$/;

function runIdOf(params: unknown): string {
  const runId = (params as { runId?: unknown } | null)?.runId;
  if (typeof runId !== "string" || !ID.test(runId)) throw new RpcFailure(ErrorCode.InvalidParams);
  return runId;
}

export function pluginHandlers(
  core: CoreRequest,
  options: Partial<Omit<RunnerOptions, "core">> = {},
): Record<string, Handler> {
  const log = options.console ?? new ConsoleLog();
  const runner = new PluginRunner({ ...options, core, console: log });
  return {
    ...installHandlers(),
    "plugin.run": (params) => runner.run(readSpec(params)),
    "plugin.abort": async (params) => ({ aborted: runner.abort(runIdOf(params)) }),
    "plugin.console": async (params) => ({ targets: log.of(runIdOf(params)) }),
    "adapter.call": (params) => runner.call(readAdapterSpec(params)),
  };
}
