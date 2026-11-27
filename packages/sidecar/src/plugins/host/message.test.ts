// `ctx.sign.evmMessage` on the host (PL07): the text goes to the core with the run and the target the core named —
// never a wallet — and the core's signature comes back. Text that is not 1 to 2048 bytes of UTF-8 is refused before
// the core is asked; the core's refusals keep their meaning for the plugin.
import type { PluginManifest } from "@obsyd/plugin-sdk";
import { describe, expect, it } from "vitest";
import { ErrorCode, RpcFailure } from "../../rpc.ts";
import { type CallScope, dispatch } from "./calls.ts";
import { ITEM, RUN, recordingCore, specOf } from "./host.testing.ts";

const MANIFEST: PluginManifest = {
  id: "signer",
  version: "1.0.0",
  description: "signs in",
  entry: "src/index.ts",
  kind: "task",
  sdk: 1,
  requests: ["signing"],
};
const SIGNATURE = `0x${"ab".repeat(64)}1b`;

function scope(answer: () => unknown = () => ({ signature: SIGNATURE })) {
  const core = recordingCore(answer);
  const wallet = { id: "00000000-0000-4000-8000-000000000003", address: "0x00a1" };
  const value: CallScope = {
    spec: specOf({ root: "/data", key: "signer", hash: "0".repeat(64) }, { wallet }),
    manifest: MANIFEST,
    dir: "/data/signer",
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

describe("sign.evmMessage", () => {
  it("asks the core with the run and the target only and gives the signature back", async () => {
    const { value, asked } = scope();
    const answer = await dispatch("sign.evmMessage", { text: "Sign in to example" }, value);
    expect(answer).toEqual({ signature: SIGNATURE });
    expect(asked).toEqual([
      {
        method: "sign_message",
        params: { runId: RUN, itemId: ITEM, text: "Sign in to example" },
      },
    ]);
  });

  it.each([
    ["an empty text", { text: "" }],
    ["a longer text", { text: "ж".repeat(1025) }],
    ["no text", {}],
    ["typed data", { text: "x", typedData: { primaryType: "Permit" } }],
    ["a number", { text: 7 }],
  ])("refuses %s without asking the core", async (_, params) => {
    const { value, asked } = scope();
    expect(await codeOf(dispatch("sign.evmMessage", params, value))).toBe("invalid");
    expect(asked).toEqual([]);
  });

  it("is not served without `signing` in the manifest", async () => {
    const { value } = scope();
    const bare = { ...value, manifest: { ...MANIFEST, requests: [] } };
    expect(await codeOf(dispatch("sign.evmMessage", { text: "x" }, bare))).toBe("notRequested");
  });

  it.each([
    [ErrorCode.RunLimit, "limit"],
    [ErrorCode.RunStopped, "stopped"],
    [ErrorCode.RunPaused, "stopped"],
    [ErrorCode.RunNotAllowed, "notAllowed"],
    [ErrorCode.InvalidParams, "invalid"],
  ])("turns the core's code %i into %s", async (code, refusal) => {
    const { value } = scope(() => {
      throw new RpcFailure(code);
    });
    expect(await codeOf(dispatch("sign.evmMessage", { text: "x" }, value))).toBe(refusal);
  });

  it("refuses an answer that is not a signature", async () => {
    const { value } = scope(() => ({ signature: "0x12" }));
    expect(await codeOf(dispatch("sign.evmMessage", { text: "x" }, value))).toBe("network");
  });
});
