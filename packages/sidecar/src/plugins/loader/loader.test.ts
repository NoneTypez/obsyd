// The loader of a plugin process (PL02, ADR 0082) on the real Node in the sandbox of PL01: the test plays the host.
// It sends `start`, answers each `ctx` call the plugin makes and reads the `end` the loader sends before it exits.
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { cpSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BOOT_PATH, sandboxArgs, sandboxEnv } from "../sandbox.ts";

const FIXTURES = fileURLToPath(new URL("../../../test/fixtures/plugins/", import.meta.url));

interface Message {
  readonly id?: number;
  readonly method?: string;
  readonly params?: Record<string, unknown>;
}

type Answer = (message: Message) => { result?: unknown; refusal?: string } | undefined;

interface Run {
  readonly status: number | null;
  readonly messages: Message[];
  readonly stderr: string;
}

const START = {
  target: { kind: "wallet", profile: null, wallets: [{ network: "evm", address: "0x00a1" }] },
  accounts: [{ service: "discord", login: "fictional" }],
  mode: "live",
};

function launch(fixture: string): ChildProcessWithoutNullStreams {
  const dir = join(realpathSync(mkdtempSync(join(tmpdir(), "obsyd-loader-"))), "plugin");
  cpSync(join(FIXTURES, fixture), dir, { recursive: true });
  const args = sandboxArgs({ boot: BOOT_PATH, dir, entry: "src/index.ts" });
  return spawn(process.execPath, args, { env: sandboxEnv(process.platform, process.env) });
}

function reply(child: ChildProcessWithoutNullStreams, id: number, answer: ReturnType<Answer>) {
  const body =
    answer?.refusal === undefined
      ? { result: answer?.result ?? null }
      : { error: { code: -32000, message: "refused", data: { refusal: answer.refusal } } };
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, ...body })}\n`);
}

function drive(fixture: string, answer: Answer, start: object = START): Promise<Run> {
  const child = launch(fixture);
  const messages: Message[] = [];
  let stdout = "";
  let stderr = "";
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  child.stdout.on("data", (chunk: Buffer) => {
    stdout += chunk.toString();
    const lines = stdout.split("\n");
    stdout = lines.pop() ?? "";
    for (const line of lines.filter(Boolean)) {
      const message = JSON.parse(line) as Message;
      messages.push(message);
      if (message.id !== undefined) reply(child, message.id, answer(message));
      if (message.method === "log.step" && message.params?.step === "wait") {
        child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "abort", params: {} })}\n`);
      }
    }
  });
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "start", params: start })}\n`);
  return new Promise((resolve) => {
    child.on("close", (status) => resolve({ status, messages, stderr }));
  });
}

const methods = (run: Run) => run.messages.map((message) => message.method);
const ended = (run: Run) => run.messages.find((message) => message.method === "end")?.params;

describe("the plugin loader", () => {
  it("serves ctx through the host and ends with ok", async () => {
    const run = await drive("echo", (message) =>
      message.method === "http.fetch"
        ? { result: { status: 200, headers: {}, body: "{}" } }
        : undefined,
    );
    expect(run.status).toBe(0);
    expect(methods(run)).toEqual(["http.fetch", "log.step", "end"]);
    expect(run.messages[0]?.params).toEqual({
      url: "https://api.example.org/check?wallets=1&accounts=1",
    });
    expect(run.messages[1]?.params).toEqual({ step: "check", result: "ok" });
    expect(ended(run)).toEqual({ ok: true, code: null });
  });

  it("keeps console output off the channel", async () => {
    const run = await drive("echo", () => ({ result: { status: 200, headers: {}, body: "" } }));
    expect(run.stderr).toContain("status 200");
    expect(run.messages.every((message) => typeof message.method === "string")).toBe(true);
  });

  it("rejects a refused call with its code, and the target fails with it", async () => {
    const run = await drive("echo", (message) =>
      message.method === "http.fetch" ? { refusal: "hostNotAllowed" } : undefined,
    );
    expect(run.status).toBe(4);
    expect(methods(run)).toEqual(["http.fetch", "end"]);
    expect(ended(run)).toEqual({ ok: false, code: "hostNotAllowed" });
  });

  it("aborts ctx.signal on abort and refuses every later call without asking the host", async () => {
    const run = await drive("waiter", () => undefined);
    expect(methods(run)).toEqual(["log.step", "end"]);
    expect(ended(run)).toEqual({ ok: false, code: "stopped" });
  });

  it("refuses an entry without a default function", async () => {
    const run = await drive("no-default", () => undefined);
    expect(run.status).toBe(3);
    expect(methods(run)).toEqual([]);
  });

  it("refuses a start that is not one", async () => {
    const run = await drive("echo", () => undefined, { target: null });
    expect(run.status).toBe(2);
    expect(methods(run)).toEqual([]);
  });

  it("gives a page of the browser whose every method is one host call naming that page (PL03)", async () => {
    const run = await drive("browser-form", (message) => {
      if (message.method === "browser.open") return { result: { page: 3 } };
      if (message.method === "browser.text") return { result: "" };
      if (message.method === "browser.fillAccount" && message.params?.selector === "#plain")
        return { refusal: "invalid" };
      return undefined;
    });
    expect(run.status).toBe(0);
    const calls = run.messages.filter((message) => message.method?.startsWith("browser."));
    expect(calls.map((message) => [message.method, message.params])).toEqual([
      ["browser.open", {}],
      ["browser.goto", { page: 3, url: "https://x.com/login" }],
      ["browser.fillAccount", { page: 3, selector: "#login", account: "twitter", field: "login" }],
      [
        "browser.fillAccount",
        { page: 3, selector: "#password", account: "twitter", field: "password" },
      ],
      ["browser.fill", { page: 3, selector: "#name", text: "Farm 014" }],
      ["browser.text", { page: 3, selector: "#password" }],
      ["browser.text", { page: 3, selector: "form" }],
      [
        "browser.fillAccount",
        { page: 3, selector: "#plain", account: "twitter", field: "password" },
      ],
      ["browser.click", { page: 3, selector: "#send" }],
      ["browser.waitFor", { page: 3, selector: "#result" }],
      ["browser.text", { page: 3, selector: "body" }],
      ["browser.goto", { page: 3, url: "https://forms.example.org/video" }],
      ["browser.play", { page: 3, selector: "#clip", seconds: 2 }],
      ["browser.close", { page: 3 }],
    ]);
    expect(run.stderr).toContain("refused invalid");
  });
});
