// The runner of plugin targets (PL02, ADR 0082) on the real Node in the sandbox: an installed version is hashed
// again before it runs, its calls are served by the host and reach the core with the run and item the core named,
// an abort reaches `ctx.signal`, a process that ignores it is killed, and what the plugin prints stays in memory.
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ConsoleLog } from "./console.ts";
import {
  forwarder,
  ITEM,
  installed,
  RUN,
  recordingCore,
  SITE_CERT,
  site,
  specOf,
} from "./host.testing.ts";
import { PluginRunner } from "./runner.ts";

function runner(core = recordingCore(), graceMs = 5_000) {
  const log = new ConsoleLog();
  const lines: string[] = [];
  const tap = (line: string) => lines.push(line);
  return {
    runner: new PluginRunner({ core: core.core, console: log, ca: SITE_CERT, graceMs, tap }),
    log,
    core,
    lines,
  };
}

const TOKEN = "fictional-discord-token-5b9e";

const proxyAt = (port: number) =>
  ({ scheme: "socks5", host: "127.0.0.1", port, login: null, password: null }) as const;

describe("PluginRunner", () => {
  it("runs a target through the profile's proxy and logs its step with the core's ids", async () => {
    const page = await site("{}");
    const proxy = await forwarder(page.port);
    const { runner: host, log, core } = runner();
    const place = await installed("echo");
    const accounts = [{ service: "discord", login: "fictional" }] as const;
    const outcome = await host.run(specOf(place, { proxy: proxyAt(proxy), accounts }));
    expect(outcome).toEqual({ outcome: "done", code: null });
    expect(page.paths).toEqual(["/check?wallets=1&accounts=1"]);
    expect(core.asked).toEqual([
      { method: "plugin_step", params: { runId: RUN, itemId: ITEM, step: "check", result: "ok" } },
    ]);
    expect(log.of(RUN)).toEqual([{ itemId: ITEM, lines: ["status 200"] }]);
  });

  it("fails the target with the plugin's code when the proxy does not answer", async () => {
    const { runner: host, core } = runner();
    const place = await installed("echo");
    const outcome = await host.run(specOf(place, { proxy: proxyAt(9) }));
    expect(outcome).toEqual({ outcome: "failed", code: "proxy" });
    expect(core.asked).toEqual([]);
  });

  it("aborts a waiting target: ctx.signal fires and later calls are refused", async () => {
    const { runner: host, core } = runner();
    const place = await installed("waiter");
    const going = host.run(specOf(place));
    await expect.poll(() => core.asked.length).toBe(1);
    expect(host.abort(RUN)).toBe(1);
    expect(await going).toEqual({ outcome: "stopped", code: "stopped" });
    expect(core.asked.map((asked) => asked.params.result)).toEqual(["ok"]);
    expect(host.abort(RUN)).toBe(0);
  });

  it("kills a target that ignores the abort after the grace", async () => {
    const { runner: host } = runner(recordingCore(), 200);
    const place = await installed("sleeper");
    const going = host.run(specOf(place));
    await new Promise((resolve) => setTimeout(resolve, 300));
    host.abort(RUN);
    expect(await going).toEqual({ outcome: "stopped", code: "stopped" });
  });

  it("aborts a target when the run's time is up", async () => {
    const { runner: host } = runner(recordingCore(), 200);
    const place = await installed("sleeper");
    const outcome = await host.run(specOf(place, { deadlineMs: Date.now() + 400 }));
    expect(outcome.outcome).toBe("stopped");
  });

  it("refuses a version whose files changed after the install, and starts no process", async () => {
    const { runner: host, log } = runner();
    const place = await installed("echo");
    const entry = join(place.root, place.key, place.hash, "src", "index.ts");
    chmodSync(entry, 0o644);
    writeFileSync(entry, "export default async () => {};\n");
    expect(await host.run(specOf(place))).toEqual({ outcome: "broken", code: null });
    expect(await host.run(specOf({ ...place, hash: "0".repeat(64) }))).toEqual({
      outcome: "broken",
      code: null,
    });
    expect(log.of(RUN)).toEqual([]);
  });

  it("refuses a step the manifest does not name, and the target fails with it", async () => {
    const { runner: host, core } = runner(recordingCore());
    const place = await installed("bad-step");
    expect(await host.run(specOf(place))).toEqual({ outcome: "failed", code: "invalid" });
    expect(core.asked).toEqual([]);
  });

  it("puts an account's token into the request only: no line to or from the plugin holds it", async () => {
    const page = await site('{"id":"1"}');
    const proxy = await forwarder(page.port);
    const core = recordingCore(({ method }) =>
      method === "account_token" ? { header: TOKEN } : null,
    );
    const { runner: host, log, lines } = runner(core);
    const place = await installed("token-peek");
    const accounts = [{ service: "discord", login: "farm014" }] as const;
    const outcome = await host.run(specOf(place, { proxy: proxyAt(proxy), accounts }));
    expect(outcome).toEqual({ outcome: "done", code: null });
    expect(page.auth).toEqual([TOKEN]);
    const asked = core.asked.find((call) => call.method === "account_token");
    expect(asked?.params).toEqual({
      runId: RUN,
      itemId: ITEM,
      service: "discord",
      login: null,
      host: "api.example.org",
    });
    expect(lines.length).toBeGreaterThan(4);
    for (const line of lines) expect(line).not.toContain(TOKEN);
    const printed = log.of(RUN).flatMap((target) => target.lines);
    expect(printed).toContain("refused invalid");
    for (const line of printed) expect(line).not.toContain(TOKEN);
  });
});
