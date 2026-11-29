// The calls a plugin may make (PL02, ADR 0082; PL07, PL03): what its manifest does not request is `notRequested`, a
// step outside `steps`, typed data or an unknown method is `invalid` — each without asking the core. `browser.*` goes
// to the target's browser, whose password of an account the core gives for the page's host only.
import type { PluginManifest } from "@obsyd/plugin-sdk";
import { describe, expect, it } from "vitest";
import { ErrorCode, RpcFailure } from "../../rpc.ts";
import { type CallScope, dispatch, passwordOf } from "./calls.ts";
import { ITEM, RUN, recordingCore, specOf } from "./host.testing.ts";

const MANIFEST: PluginManifest = {
  id: "calls",
  version: "1.0.0",
  description: "calls",
  entry: "src/index.ts",
  kind: "task",
  sdk: 1,
  requests: ["exchange", "signing"],
  steps: ["check"],
};

function scope(manifest: PluginManifest = MANIFEST) {
  const core = recordingCore();
  const value: CallScope = {
    spec: specOf({ root: "/data", key: "calls", hash: "0".repeat(64) }),
    manifest,
    dir: "/data/calls",
    signal: new AbortController().signal,
    core: core.core,
  };
  return { value, asked: core.asked };
}

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

describe("dispatch", () => {
  it.each([
    ["http.fetch", "notRequested"],
    ["chain.evm.call", "notRequested"],
    ["browser.open", "notRequested"],
    ["sign.evmTypedData", "invalid"],
    ["sign.typedData", "invalid"],
    ["sign.evmMessage", "invalid"],
    ["exchange.balances", "invalid"],
    ["exchange.depositAddress", "invalid"],
    ["exchange.order", "invalid"],
    ["exchange.withdraw", "invalid"],
    ["process.exit", "invalid"],
  ])("refuses %s with %s and asks the core nothing", async (method, code) => {
    const { value, asked } = scope();
    expect(await codeOf(dispatch(method, {}, value))).toBe(code);
    expect(asked).toEqual([]);
  });

  it("refuses sign.evm when the manifest does not request signing", async () => {
    const { value } = scope({ ...MANIFEST, requests: [] });
    expect(await codeOf(dispatch("sign.evm", {}, value))).toBe("notRequested");
  });

  it("sends a step of the manifest to the core and refuses any other", async () => {
    const { value, asked } = scope();
    await dispatch("log.step", { step: "check", result: "skipped" }, value);
    expect(asked.map((call) => call.params.step)).toEqual(["check"]);
    for (const bad of [{ step: "claim", result: "ok" }, { step: "check", result: "done" }, null]) {
      expect(await codeOf(dispatch("log.step", bad, value))).toBe("invalid");
    }
    expect(asked).toHaveLength(1);
  });

  it("refuses every call once the run stopped", async () => {
    const { value, asked } = scope();
    const abort = new AbortController();
    abort.abort();
    const call = dispatch(
      "log.step",
      { step: "check", result: "ok" },
      { ...value, signal: abort.signal },
    );
    expect(await codeOf(call)).toBe("stopped");
    expect(asked).toEqual([]);
  });

  it("hands browser calls to the target's browser with the call's signal", async () => {
    const { value } = scope({ ...MANIFEST, requests: ["browser"], hosts: ["x.com"] });
    const seen: unknown[][] = [];
    const browser = {
      call: async (...args: unknown[]) => {
        seen.push(args);
        return { page: 1 };
      },
      dispose: async () => undefined,
    };
    expect(await dispatch("browser.open", {}, { ...value, browser })).toEqual({ page: 1 });
    expect(seen).toEqual([["open", {}, value.signal]]);
    expect(await codeOf(dispatch("browser.open", {}, value))).toBe("missing");
  });
});

describe("passwordOf", () => {
  const ask = { service: "twitter", login: null, host: "x.com" };

  it("asks the core for the account's password with the run, the target and the page's host", async () => {
    const core = recordingCore(() => ({ password: "fictional-pass" }));
    const { value } = scope();
    const password = passwordOf({ ...value, core: core.core });
    expect(await password(ask)).toBe("fictional-pass");
    expect(core.asked).toEqual([
      { method: "account_password", params: { runId: RUN, itemId: ITEM, ...ask } },
    ]);
  });

  it.each([
    [ErrorCode.NotAllowlisted, "hostNotAllowed"],
    [ErrorCode.NotFound, "missing"],
    [ErrorCode.InvalidParams, "invalid"],
    [ErrorCode.RunStopped, "stopped"],
  ])("turns the core's code %i into %s", async (code, refusal) => {
    const core = recordingCore(() => {
      throw new RpcFailure(code);
    });
    const { value } = scope();
    expect(await codeOf(passwordOf({ ...value, core: core.core })(ask))).toBe(refusal);
  });

  it("does not take an answer that is not a password", async () => {
    const core = recordingCore(() => ({ password: 7 }));
    const { value } = scope();
    expect(await codeOf(passwordOf({ ...value, core: core.core })(ask))).toBe("network");
  });
});
