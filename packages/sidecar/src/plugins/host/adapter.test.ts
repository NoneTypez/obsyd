// An own exchange adapter on the real Node in the sandbox (E09, ADR 0091): `adapter.call` runs the installed
// version for one operation outside any run; each `ctx.exchange.request` is signed by the core and sent by the
// host to the manifest's one host; the adapter answers a value and never sees what the core signed with.
import { describe, expect, it } from "vitest";
import { ConsoleLog } from "./console.ts";
import { forwarder, installed, recordingCore, SITE_CERT, site } from "./host.testing.ts";
import { PluginRunner } from "./runner.ts";

const CALL = "00000000-0000-4000-8000-0000000000c1";
const KEY = "fictional-adapter-api-key-7d2";
const SIGNATURE = "fictional-signature-91c4";

const RIGHTS = '{"read":true,"spot":true,"withdraw":false}';
const HELD =
  '{"balances":[{"coin":"usdt","available":"1250.75","frozen":"0"},{"coin":"ETH","available":"0.000000000000000001","frozen":"2.5"}]}';

async function bench(answerUrl = "https://api.example.org/api/v1/key?scope=spot", body = RIGHTS) {
  const page = await site(body);
  const proxy = await forwarder(page.port);
  const core = recordingCore(({ method }) =>
    method === "adapter_sign_request"
      ? { url: answerUrl, headers: { "X-KEY": KEY, "X-SIGN": SIGNATURE, "X-TS": "1" } }
      : null,
  );
  const lines: string[] = [];
  const runner = new PluginRunner({
    core: core.core,
    console: new ConsoleLog(),
    ca: SITE_CERT,
    tap: (line) => lines.push(line),
    adapterVia: { scheme: "socks5", host: "127.0.0.1", port: proxy, login: null, password: null },
  });
  return { page, core, lines, runner };
}

describe("adapter.call", () => {
  it("checks a key: the core signs, the host sends, the adapter answers the rights", async () => {
    const { page, core, lines, runner } = await bench();
    const place = await installed("adapter-sample");
    const outcome = await runner.call({ callId: CALL, ...place, operation: "checkKey", via: null });
    expect(outcome).toEqual({
      outcome: "done",
      code: null,
      value: { read: true, spot: true, withdraw: false },
    });
    expect(core.asked).toEqual([
      {
        method: "adapter_sign_request",
        params: { callId: CALL, method: "GET", path: "/api/v1/key", query: [["scope", "spot"]] },
      },
    ]);
    expect(page.paths).toEqual(["/api/v1/key?scope=spot"]);
    const traffic = lines.join("\n");
    expect(traffic).not.toContain(KEY);
    expect(traffic).not.toContain(SIGNATURE);
  });

  it("reads the balances: the adapter turns the exchange's answer into exact amounts", async () => {
    const { page, core, runner } = await bench("https://api.example.org/api/v1/balances", HELD);
    const place = await installed("adapter-sample");
    const outcome = await runner.call({ callId: CALL, ...place, operation: "balances", via: null });
    expect(outcome).toEqual({
      outcome: "done",
      code: null,
      value: [
        { asset: "USDT", free: "1250.75", locked: "0" },
        { asset: "ETH", free: "0.000000000000000001", locked: "2.5" },
      ],
    });
    expect(core.asked).toEqual([
      {
        method: "adapter_sign_request",
        params: { callId: CALL, method: "GET", path: "/api/v1/balances", query: [] },
      },
    ]);
    expect(page.paths).toEqual(["/api/v1/balances"]);
  });

  it("does not send a request the core signed for another host", async () => {
    const { page, runner } = await bench("https://api.example.net/api/v1/key");
    const place = await installed("adapter-sample");
    const outcome = await runner.call({ callId: CALL, ...place, operation: "checkKey", via: null });
    expect(outcome.outcome).toBe("failed");
    expect(page.paths).toEqual([]);
  });

  it("runs only an adapter: a task plugin is broken here", async () => {
    const { runner } = await bench();
    const place = await installed("echo");
    const outcome = await runner.call({ callId: CALL, ...place, operation: "checkKey", via: null });
    expect(outcome).toEqual({ outcome: "broken", code: null, value: null });
  });
});
