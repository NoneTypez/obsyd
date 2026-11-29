// The browser of one target (PL03, ADR 0093), as the runner gives it to the target's `ctx` calls: none when the
// manifest does not request one, a judge of calls in the trial, the profile's real browser in a run. Its scope is the
// core's: the folder, the proxy and the accounts come from `plugin.run`, the hosts from the pinned manifest.
import type { PluginManifest } from "@obsyd/plugin-sdk";
import type { CoreRequest } from "../../core.ts";
import { type BrowserCalls, passwordOf } from "../host/calls.ts";
import type { TargetSpec } from "../host/spec.ts";
import { DryBrowser } from "./dry.ts";
import type { BrowserPool } from "./pool.ts";
import { BrowserSession } from "./session.ts";

const TRUST = Symbol.for("obsyd.test.browserTrust");

/**
 * Test seam: public keys a test preload (`test/trust-test-ca.ts`) lets the browser trust besides the system's
 * certificates. The product never sets it, and a plugin, in a process of its own, cannot.
 */
export function testTrust(): string[] {
  const keys = (globalThis as Record<symbol, unknown>)[TRUST];
  return Array.isArray(keys) && keys.every((key) => typeof key === "string") ? keys : [];
}

export function browserOfTarget(
  spec: TargetSpec,
  manifest: PluginManifest,
  pool: BrowserPool,
  core: CoreRequest,
): BrowserCalls | undefined {
  if (!(manifest.requests ?? []).includes("browser")) return undefined;
  const scope = {
    dir: spec.browser?.dir ?? null,
    hosts: manifest.hosts ?? [],
    accounts: spec.accounts,
    deadlineMs: spec.deadlineMs,
  };
  if (spec.mode === "dry") return new DryBrowser(scope);
  return new BrowserSession({
    ...scope,
    pool,
    proxy: spec.proxy,
    password: passwordOf({ spec, core }),
  });
}
