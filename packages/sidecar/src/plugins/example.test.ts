// PL06 criterion 2: the plugin written from the filled SPEC.md of the example (two steps) runs in the sandbox of
// PL01 on the real Node. Until the runner of PL02 gives the real `ctx`, a test loader answers its calls from a
// scenario and prints each call; the plugin's code, files and flags are the ones a run will use.
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PluginManifest } from "@obsyd/plugin-sdk";
import { describe, expect, it } from "vitest";
import type { Scenario } from "../../test/plugin-harness.ts";
import { sandboxArgs, sandboxEnv } from "./sandbox.ts";

const EXAMPLE = fileURLToPath(new URL("../../test/fixtures/plugins/example/", import.meta.url));
const HARNESS = fileURLToPath(new URL("../../test/plugin-harness.ts", import.meta.url));
const MANIFEST = JSON.parse(readFileSync(join(EXAMPLE, "manifest.json"), "utf8")) as PluginManifest;
const WALLET = "0x00000000000000000000000000000000000000a1";

interface Call {
  readonly call: string;
  readonly [field: string]: unknown;
}

function runExample(scenario: Scenario): { status: number | null; calls: Call[]; stderr: string } {
  const dir = join(realpathSync(mkdtempSync(join(tmpdir(), "obsyd-example-"))), "plugin");
  cpSync(EXAMPLE, dir, { recursive: true });
  const args = sandboxArgs({ boot: HARNESS, dir, entry: MANIFEST.entry });
  const run = spawnSync(process.execPath, [...args, JSON.stringify(scenario)], {
    env: sandboxEnv(process.platform, process.env),
    encoding: "utf8",
    timeout: 20_000,
  });
  const calls = run.stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Call);
  return { status: run.status, calls, stderr: run.stderr };
}

function profile(wallets: Scenario["target"]["wallets"]): Scenario["target"] {
  return { kind: "profile", profile: { id: "p1", name: "Farm 001" }, wallets };
}

const steps = (calls: Call[]) => calls.filter((call) => call.call === "log.step");

describe("the example plugin in the sandbox", () => {
  it("checks the eligibility, then claims from the manifest's contract", () => {
    const run = runExample({
      target: profile([{ network: "evm", address: WALLET }]),
      http: [{ status: 200, headers: {}, body: '{"eligible":true}' }],
    });
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    const [fetch, eligibility, sign, claim] = run.calls;
    const request = fetch?.request as { readonly url: string } | undefined;
    const url = new URL(request?.url ?? "");
    expect(url.protocol).toBe("https:");
    expect(MANIFEST.hosts).toContain(url.hostname);
    expect(url.searchParams.get("address")).toBe(WALLET);
    expect(eligibility).toEqual({ call: "log.step", step: "eligibility", result: "ok" });
    expect(sign).toEqual({
      call: "sign.evm",
      transaction: { chainId: 1, to: MANIFEST.contracts?.["evm:1"]?.[0], data: "0x4e71d92d" },
    });
    expect(claim).toEqual({ call: "log.step", step: "claim", result: "ok" });
    expect(run.calls).toHaveLength(4);
  });

  it("skips the claim of a wallet that is not eligible", () => {
    const run = runExample({
      target: profile([{ network: "evm", address: WALLET }]),
      http: [{ status: 200, headers: {}, body: '{"eligible":false}' }],
    });
    expect(run.status).toBe(0);
    expect(run.calls.some((call) => call.call === "sign.evm")).toBe(false);
    expect(steps(run.calls).map((call) => call.result)).toEqual(["ok", "skipped"]);
  });

  it("fails the eligibility step when the site does not answer, and signs nothing", () => {
    const run = runExample({ target: profile([{ network: "evm", address: WALLET }]), http: [] });
    expect(run.status).toBe(0);
    expect(steps(run.calls).map((call) => call.result)).toEqual(["failed", "skipped"]);
    expect(run.calls.some((call) => call.call === "sign.evm")).toBe(false);
  });

  it("skips both steps for a target without an EVM wallet", () => {
    const run = runExample({ target: profile([]), http: [] });
    expect(run.status).toBe(0);
    expect(run.calls.map((call) => call.call)).toEqual(["log.step", "log.step"]);
    expect(steps(run.calls).map((call) => call.result)).toEqual(["skipped", "skipped"]);
  });

  it("fails the target when the core refuses the signature", () => {
    const run = runExample({
      target: profile([{ network: "evm", address: WALLET }]),
      http: [{ status: 200, headers: {}, body: '{"eligible":true}' }],
      refuseSign: "limit",
    });
    expect(run.status).not.toBe(0);
    expect(steps(run.calls).map((call) => call.result)).toEqual(["ok", "failed"]);
  });
});
