// PL06 criterion 2 on the real runner (PL02, ADR 0082): the control example, written from its filled SPEC.md (two
// steps), is installed by the install method and run by the runner with the real `ctx` — its request reaches the
// fictional site through the profile's proxy, its claim is signed by the core and sent to the node, and both steps go
// to the core's run log with the run and item the core named. Tests/plugin_example_flow.rs does it with the real core.
import type { Hex } from "viem";
import { describe, expect, it } from "vitest";
import { ErrorCode } from "../rpc.ts";
import { type Asked, account, core, node } from "./host/chain.testing.ts";
import { ConsoleLog } from "./host/console.ts";
import {
  forwarder,
  ITEM,
  installed,
  RUN,
  SITE_CERT,
  site,
  specOf,
  WALLET_ID,
} from "./host/host.testing.ts";
import { PluginRunner } from "./host/runner.ts";

const DROP = "0x000000000000000000000000000000000000e0a1";

async function runExample(answer: string, options: { refuse?: number; evm?: boolean } = {}) {
  const page = await site(answer);
  const proxy = await forwarder(page.port);
  const asked: Asked[] = [];
  const sent: Hex[] = [];
  const runner = new PluginRunner({
    core: core(asked, options.refuse),
    console: new ConsoleLog(),
    ca: SITE_CERT,
  });
  const evm = options.evm ?? true;
  const outcome = await runner.run(
    specOf(await installed("example"), {
      target: {
        kind: "profile",
        profile: { id: "p1", name: "Farm 001" },
        wallets: evm ? [{ network: "evm", address: account.address }] : [],
      },
      wallet: evm ? { id: WALLET_ID, address: account.address } : null,
      proxy: { scheme: "socks5", host: "127.0.0.1", port: proxy, login: null, password: null },
      rpc: { "evm:1": await node(sent) },
    }),
  );
  const steps = asked.filter((call) => call.method === "plugin_step").map((call) => call.params);
  const signs = asked.filter((call) => call.method === "sign_request").map((call) => call.params);
  return { outcome, steps, signs, sent, paths: page.paths };
}

describe("the example plugin on the runner", () => {
  it("checks the eligibility through the proxy, then has the core sign the claim of the manifest's contract", async () => {
    const run = await runExample('{"eligible":true}');
    expect(run.outcome).toEqual({ outcome: "done", code: null });
    expect(run.paths).toEqual([`/drop/eligibility?address=${account.address}`]);
    expect(run.steps).toEqual([
      { runId: RUN, itemId: ITEM, step: "eligibility", result: "ok" },
      { runId: RUN, itemId: ITEM, step: "claim", result: "ok" },
    ]);
    expect(run.signs).toHaveLength(1);
    expect(run.signs[0]).toMatchObject({
      runId: RUN,
      walletId: WALLET_ID,
      kind: "call",
      claim: { recipient: DROP, amount: "0", contract: DROP },
    });
    expect(run.sent).toHaveLength(1);
  });

  it("skips the claim of a wallet that is not eligible", async () => {
    const run = await runExample('{"eligible":false}');
    expect(run.outcome.outcome).toBe("done");
    expect(run.steps.map((step) => step.result)).toEqual(["ok", "skipped"]);
    expect(run.signs).toEqual([]);
  });

  it("skips both steps for a target without an EVM wallet", async () => {
    const run = await runExample('{"eligible":true}', { evm: false });
    expect(run.steps.map((step) => step.result)).toEqual(["skipped", "skipped"]);
    expect(run.paths).toEqual([]);
  });

  it("fails the target when the core refuses the signature at the limit", async () => {
    const run = await runExample('{"eligible":true}', { refuse: ErrorCode.RunLimit });
    expect(run.outcome).toEqual({ outcome: "failed", code: "limit" });
    expect(run.steps.map((step) => step.result)).toEqual(["ok", "failed"]);
    expect(run.sent).toEqual([]);
  });
});
