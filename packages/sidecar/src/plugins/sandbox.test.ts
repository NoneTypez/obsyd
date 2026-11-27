// The plugin sandbox on the real Node (PL01, ADR 0080): the flags of `sandboxArgs` let a plugin read its own
// TypeScript folder and nothing else; the loader takes away what the permission model of Node leaves open.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BOOT_PATH, sandboxArgs, sandboxEnv } from "./sandbox.ts";

const FIXTURES = fileURLToPath(new URL("../../test/fixtures/plugins/", import.meta.url));
const SECRET = "fictional-vault-file";
/** The host's first message (PL02): the loader runs the plugin only after it. */
const START = `${JSON.stringify({
  jsonrpc: "2.0",
  method: "start",
  params: { target: { kind: "wallet", profile: null, wallets: [] }, accounts: [], mode: "live" },
})}\n`;

/** Lays out <root>/secret.txt, <root>/plugin (a copy of the fixture) and <root>/plugin-evil/x.txt. */
function install(fixture: string): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "obsyd-plugin-")));
  writeFileSync(join(root, "secret.txt"), SECRET);
  mkdirSync(join(root, "plugin-evil"));
  writeFileSync(join(root, "plugin-evil", "x.txt"), SECRET);
  cpSync(join(FIXTURES, fixture), join(root, "plugin"), { recursive: true });
  return join(root, "plugin");
}

function launch(fixture: string) {
  const dir = install(fixture);
  const args = sandboxArgs({ boot: BOOT_PATH, dir, entry: "src/index.ts" });
  const run = spawnSync(process.execPath, args, {
    env: sandboxEnv(process.platform, process.env),
    encoding: "utf8",
    input: START,
    timeout: 20_000,
  });
  return { ...run, dir };
}

/** The probes the hostile plugin printed: `console.*` of a plugin goes to stderr (stdout is the channel). */
function probes(output: string): Record<string, string> {
  const lines = output.split("\n").filter((line) => line.startsWith('{"probe"'));
  const parsed = lines.map((line) => JSON.parse(line) as { probe: string; result: string });
  return Object.fromEntries(parsed.map(({ probe, result }) => [probe, result]));
}

describe("the plugin sandbox", () => {
  it("runs the TypeScript of a plugin folder as is, with its own imports", () => {
    const run = launch("sample");
    expect(run.stderr).not.toMatch(/Error/);
    expect(run.status).toBe(0);
  });

  it("refuses an entry without a default function", () => {
    const run = launch("no-default");
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain("default");
  });

  it("denies the plugin files outside its folder, writing, the network, processes and eval", () => {
    const run = launch("hostile");
    expect(run.status).toBe(0);
    const { env, ...rest } = probes(run.stderr);
    expect(Object.keys(rest).length).toBe(14);
    expect(Object.entries(rest).filter(([, result]) => result !== "denied")).toEqual([]);
    expect(run.stdout + run.stderr).not.toContain(SECRET);
  });

  it("gives the plugin no environment of the parent", () => {
    const run = launch("hostile");
    const keys = (probes(run.stderr).env ?? "").split(",").filter(Boolean);
    // macOS CoreFoundation adds its text encoding to every process; Windows needs SystemRoot.
    expect(keys.filter((key) => !["__CF_USER_TEXT_ENCODING", "SystemRoot"].includes(key))).toEqual(
      [],
    );
  });
});

describe("sandboxArgs", () => {
  const place = { boot: "/app/loader/boot.mjs", dir: "/data/plugins/a/h", entry: "src/index.ts" };

  it("enables the permission model and allows reading only the loader folder and the plugin folder", () => {
    const args = sandboxArgs(place);
    expect(args).toContain("--permission");
    expect(args.filter((arg) => arg.startsWith("--allow-"))).toEqual([
      "--allow-fs-read=/app/loader",
      "--allow-fs-read=/data/plugins/a/h",
    ]);
    expect(args).toContain("--disallow-code-generation-from-strings");
    expect(args.slice(-2)).toEqual([
      "/app/loader/boot.mjs",
      join("/data/plugins/a/h", "src/index.ts"),
    ]);
  });

  it.each(["../x.ts", "/etc/x.ts", "src/../../x.ts"])(
    "refuses an entry outside the folder: %s",
    (entry) => {
      expect(() => sandboxArgs({ ...place, entry })).toThrow("outside");
    },
  );

  it("passes no environment on macOS and Linux, only SystemRoot on Windows", () => {
    const parent = { HOME: "/home/x", SystemRoot: "C:\\Windows", TOKEN: "fictional" };
    expect(sandboxEnv("darwin", parent)).toEqual({});
    expect(sandboxEnv("win32", parent)).toEqual({ SystemRoot: "C:\\Windows" });
  });
});
