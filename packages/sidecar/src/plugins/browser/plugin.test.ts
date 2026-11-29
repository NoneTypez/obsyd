// A plugin with the browser on the real runner (PL03, criteria 1 and 2): the `browser-form` fixture runs in its
// sandbox against the system Chrome, signs in on a form page with the target's Twitter account, sends the form and
// plays a video. The password the core gives reaches the site and nothing else: no line of the plugin's channel, no
// line it printed. In the trial no browser starts and the core is never asked for a password.
import { describe, expect, it } from "vitest";
import { ConsoleLog } from "../host/console.ts";
import { forwarder, ITEM, installed, RUN, recordingCore, specOf } from "../host/host.testing.ts";
import { PluginRunner } from "../host/runner.ts";
import { browserSite, profileDir, testPool } from "./browser.testing.ts";

const PASSWORD = "fictional-twitter-pass-7Qw!";
const SLOW = { timeout: 120_000 };

async function setup() {
  const site = await browserSite();
  const proxy = await forwarder(site.port);
  const core = recordingCore((asked) =>
    asked.method === "account_password" ? { password: PASSWORD } : null,
  );
  const log = new ConsoleLog();
  const lines: string[] = [];
  const browsers = testPool();
  const runner = new PluginRunner({
    core: core.core,
    console: log,
    browsers,
    tap: (line) => lines.push(line),
  });
  const place = await installed("browser-form");
  const spec = specOf(place, {
    target: { kind: "profile", profile: { id: "p1", name: "Farm 014" }, wallets: [] },
    accounts: [{ service: "twitter", login: "farm014" }],
    proxy: { scheme: "socks5", host: "127.0.0.1", port: proxy, login: null, password: null },
    browser: { dir: profileDir() },
  });
  return { site, core, log, lines, runner, spec, browsers };
}

describe("a plugin with the browser", () => {
  it(
    "signs in, sends the form and plays the video; the password reaches the site only",
    SLOW,
    async () => {
      const { site, core, log, lines, runner, spec, browsers } = await setup();
      const outcome = await runner.run(spec);
      expect(outcome).toEqual({ outcome: "done", code: null });
      expect(site.seen.forms).toEqual([
        { name: "Farm 014", login: "farm014", password: PASSWORD, plain: "" },
      ]);
      expect(core.asked.map((call) => [call.method, call.params.step ?? call.params.host])).toEqual(
        [
          ["account_password", "x.com"],
          ["plugin_step", "form"],
          ["plugin_step", "video"],
        ],
      );
      expect(core.asked[0]?.params).toEqual({
        runId: RUN,
        itemId: ITEM,
        service: "twitter",
        login: null,
        host: "x.com",
      });
      const printed = log.of(RUN).flatMap((target) => target.lines);
      expect(printed.join("\n")).toContain("password field []");
      expect(printed.join("\n")).toContain("refused invalid");
      expect(printed.join("\n")).toContain("thanks Farm 014");
      expect(lines.length).toBeGreaterThan(20);
      for (const line of [...lines, ...printed]) expect(line).not.toContain(PASSWORD);
      expect(browsers.open).toBe(0);
    },
  );

  it("starts no browser in the trial and never asks the core for a password", SLOW, async () => {
    const { site, core, runner, spec, browsers } = await setup();
    const outcome = await runner.run({ ...spec, mode: "dry" });
    expect(outcome).toEqual({ outcome: "done", code: null });
    expect(browsers.open).toBe(0);
    expect(site.seen.requests).toEqual([]);
    expect(core.asked).toEqual([]);
  });
});
