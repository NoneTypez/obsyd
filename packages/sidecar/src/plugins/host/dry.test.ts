// The trial (RN03b, ADR 0088) on the host: `plugin.run` takes `mode: "dry"`; `ctx.sign.evm` builds the transaction
// and asks the core for an estimate — never a signature — and sends nothing; a message is not signed, a request
// other than GET or HEAD is not made, and a step is checked against the manifest but not written to a run log.
import type { PluginManifest } from "@obsyd/plugin-sdk";
import type { Hex } from "viem";
import { describe, expect, it } from "vitest";
import { ErrorCode } from "../../rpc.ts";
import { type CallScope, dispatch } from "./calls.ts";
import { type Asked, account, CONTRACT, core, node } from "./chain.testing.ts";
import { RUN, recordingCore, specOf, WALLET_ID } from "./host.testing.ts";
import { signEvm } from "./sign.ts";
import { readSpec } from "./spec.ts";

const MANIFEST: PluginManifest = {
  id: "dry",
  version: "1.0.0",
  description: "dry",
  entry: "src/index.ts",
  kind: "task",
  sdk: 1,
  requests: ["network", "signing"],
  hosts: ["api.example.org"],
  steps: ["check"],
};

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

function params(mode: unknown) {
  return {
    runId: RUN,
    itemId: "00000000-0000-4000-8000-000000000002",
    root: "/data",
    key: "dry",
    hash: "0".repeat(64),
    mode,
    deadlineMs: Date.now() + 60_000,
    target: { kind: "wallet", profile: null, wallets: [] },
    accounts: [],
    wallet: null,
    proxy: null,
    rpc: {},
    browser: null,
  };
}

describe("the spec of a trial", () => {
  it("takes dry and live and nothing else", () => {
    expect(readSpec(params("dry")).mode).toBe("dry");
    expect(readSpec(params("live")).mode).toBe("live");
    for (const mode of ["test", undefined, 1]) {
      expect(() => readSpec(params(mode))).toThrow();
    }
  });
});

describe("signEvm in a trial", () => {
  async function dryScope(asked: Asked[], sent: Hex[], refuse?: number) {
    return {
      runId: RUN,
      mode: "dry" as const,
      wallet: { id: WALLET_ID, address: account.address },
      rpc: { "evm:1": await node(sent) },
      core: core(asked, refuse),
    };
  }

  it("asks the core for an estimate of the built transaction and sends nothing", async () => {
    const asked: Asked[] = [];
    const sent: Hex[] = [];
    const reply = await signEvm(
      { chainId: 1, to: CONTRACT, data: "0x4e71d92d", value: "5" },
      await dryScope(asked, sent),
    );
    expect(reply).toEqual({ hash: null, simulated: true });
    expect(asked.map((call) => call.method)).toEqual(["estimate_request"]);
    expect(asked[0]?.params).toMatchObject({
      runId: RUN,
      walletId: WALLET_ID,
      network: "evm:1",
      kind: "call",
      claim: { recipient: CONTRACT, amount: "5", contract: CONTRACT },
    });
    expect((asked[0]?.params as { tx?: unknown } | undefined)?.tx).toMatchObject({
      chainId: 1,
      to: CONTRACT,
      value: "5",
    });
    expect(sent).toEqual([]);
  });

  it("turns the core's refusal of an estimate into the plugin's code", async () => {
    const sent: Hex[] = [];
    const call = signEvm(
      { chainId: 1, to: CONTRACT, data: "0x00" },
      await dryScope([], sent, ErrorCode.NotAllowlisted),
    );
    expect(await codeOf(call)).toBe("notAllowed");
    expect(sent).toEqual([]);
  });
});

describe("dispatch in a trial", () => {
  function scope() {
    const recorded = recordingCore();
    const value: CallScope = {
      spec: specOf({ root: "/data", key: "dry", hash: "0".repeat(64) }, { mode: "dry" }),
      manifest: MANIFEST,
      dir: "/data/dry",
      signal: new AbortController().signal,
      core: recorded.core,
    };
    return { value, asked: recorded.asked };
  }

  it("signs no message and asks the core nothing", async () => {
    const { value, asked } = scope();
    expect(await codeOf(dispatch("sign.evmMessage", { text: "hello" }, value))).toBe("notAllowed");
    expect(asked).toEqual([]);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])("makes no %s request", async (method) => {
    const { value, asked } = scope();
    const fetch = dispatch(
      "http.fetch",
      { url: "https://api.example.org/claim", method, body: "{}" },
      value,
    );
    expect(await codeOf(fetch)).toBe("notAllowed");
    expect(asked).toEqual([]);
  });

  it("checks a step against the manifest and writes it to no run log", async () => {
    const { value, asked } = scope();
    expect(await dispatch("log.step", { step: "check", result: "ok" }, value)).toBeNull();
    expect(await codeOf(dispatch("log.step", { step: "claim", result: "ok" }, value))).toBe(
      "invalid",
    );
    expect(asked).toEqual([]);
  });
});
