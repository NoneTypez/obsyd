// The shape of a plugin and the ways a `ctx` call fails (PL01, ADR 0080).
import type { PluginContext } from "./context.ts";

/**
 * A plugin's entry has one default export of this type. It runs once per target, in a process of its own:
 * nothing it keeps in memory reaches another target. A thrown error or a rejected promise fails the target.
 *
 * @example
 * import type { PluginContext } from "@obsyd/plugin-sdk";
 * export default async function run(ctx: PluginContext): Promise<void> {
 *   await ctx.log.step("check", "ok");
 * }
 */
export type PluginRun = (ctx: PluginContext) => Promise<void>;

/** Why the host refused a `ctx` call; the error of a refused call carries it as `code`. */
export type RefusalCode =
  /** The manifest does not request this capability (`network`, `browser`, `signing`, `exchange`). */
  | "notRequested"
  /** A host outside the manifest's `hosts`, or not https. */
  | "hostNotAllowed"
  /** A contract or recipient outside the run's allow list, or another network. */
  | "notAllowed"
  /** The run's spend, action or time limit is reached; the run stops. */
  | "limit"
  /** The run was stopped or paused (`ctx.signal` is aborted). */
  | "stopped"
  /** The target has no wallet of that network, no account of that service or no exchange account. */
  | "missing"
  /** The profile's proxy does not answer; the request was not sent. */
  | "proxy"
  /** The node, the site or the exchange did not answer, or answered with an error. */
  | "network"
  /** The request is malformed: a field, a size or a time-out out of its bounds. */
  | "invalid";

/** The error a refused or failed `ctx` call rejects with. */
export interface PluginCallError extends Error {
  readonly code: RefusalCode;
}
