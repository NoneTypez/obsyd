// The loader of a plugin process (PL01, PL02; ADR 0080, 0082). The permission model of Node leaves a few process
// functions open (`process.kill` reaches any process of the user); they go before any plugin code runs. Then the
// loader waits for the host's `start`, imports the entry, runs its default function with `ctx` and tells the host
// how it ended (`end`). stdout carries the channel only: `console.*` goes to stderr, the host's short log.
// The loader is a convenience, not the boundary: the process and the host's checks are.
import { pathToFileURL } from "node:url";
import { Channel, codeOf } from "./channel.ts";
import { contextOf, readStart, type Start } from "./context.ts";

/** Process functions a plugin never needs: signals, native bindings and addons, the working folder, ids. */
export const HIDDEN = [
  "kill",
  "_kill",
  "binding",
  "_linkedBinding",
  "dlopen",
  "chdir",
  "abort",
  "setuid",
  "setgid",
  "seteuid",
  "setegid",
  "setgroups",
  "initgroups",
] as const;

/** Exit codes: 0 done, 2 no start, 3 no default function, 4 failed. */
const EXIT = { done: 0, noStart: 2, noDefault: 3, failed: 4 } as const;

const exit = process.exit.bind(process);
const stdout = process.stdout;
const stderr = process.stderr;

function hide(): void {
  for (const name of HIDDEN) {
    Object.defineProperty(process, name, {
      value: undefined,
      writable: false,
      configurable: false,
    });
  }
}

function quiet(): void {
  const toStderr = (...parts: unknown[]) => {
    stderr.write(`${parts.map(String).join(" ")}\n`);
  };
  for (const name of ["log", "info", "debug", "warn", "error", "trace"] as const) {
    console[name] = toStderr;
  }
}

async function entryRun(entry: string): Promise<((ctx: unknown) => Promise<void>) | null> {
  const plugin = (await import(pathToFileURL(entry).href)) as { default?: unknown };
  return typeof plugin.default === "function"
    ? (plugin.default as (ctx: unknown) => Promise<void>)
    : null;
}

async function main(entry: string, channel: Channel, start: Start, abort: AbortController) {
  const run = await entryRun(entry);
  if (run === null) {
    stderr.write("the plugin entry has no default function\n");
    exit(EXIT.noDefault);
  }
  try {
    await run?.(contextOf(start, channel, abort.signal));
    channel.notify("end", { ok: true, code: null }, () => exit(EXIT.done));
  } catch (error) {
    const code = abort.signal.aborted ? "stopped" : codeOf(error);
    channel.notify("end", { ok: false, code }, () => exit(EXIT.failed));
  }
}

function listen(entry: string): void {
  const abort = new AbortController();
  let started = false;
  const channel = new Channel(
    (line, done) => stdout.write(line, done),
    (method, params) => {
      if (method === "abort") {
        channel.close();
        abort.abort(new Error("the run stopped"));
      }
      if (method !== "start" || started) return;
      started = true;
      const start = readStart(params);
      if (start === null) exit(EXIT.noStart);
      else void main(entry, channel, start, abort);
    },
  );
  let rest = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk: string) => {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) channel.receive(line);
  });
  process.stdin.on("end", () => {
    if (!started) exit(EXIT.noStart);
  });
}

const entry = process.argv[2];
if (entry === undefined) {
  stderr.write("the loader needs the plugin entry\n");
  process.exitCode = EXIT.noStart;
} else {
  hide();
  quiet();
  listen(entry);
}
