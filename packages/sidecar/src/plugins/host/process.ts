// One plugin process of one target (PL02, ADR 0082): its channel on stdin/stdout (one JSON message per line, at most
// 1 MiB, at most 16 calls in flight), its short log, its abort and deadline. A process that writes a longer line is
// killed; one that ends without `end` crashed, unless the loader refused the package (exit 2 or 3: the plugin is
// broken for every target).
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { RefusalCode } from "@obsyd/plugin-sdk";
import { LineSplitter } from "../../rpc.ts";
import { type CallScope, dispatch } from "./calls.ts";
import { refusalCode } from "./refusal.ts";
import type { Outcome, RunnerOptions } from "./runner.ts";
import type { Installed } from "./spec.ts";

const MAX_IN_FLIGHT = 16;
const GRACE_MS = 5_000;
/** Exit codes of the loader that mean the package itself cannot run. */
const LOADER_REFUSED = [2, 3];

interface Message {
  id?: unknown;
  method?: unknown;
  params?: unknown;
}

interface End {
  ok: boolean;
  code: RefusalCode | null;
}

function endOf(params: unknown): End {
  const { ok, code } = (params ?? {}) as { ok?: unknown; code?: unknown };
  return { ok: ok === true, code: typeof code === "string" ? (code as RefusalCode) : null };
}

export class Target {
  readonly ended: Promise<Outcome>;
  readonly #child: ChildProcessWithoutNullStreams;
  readonly #version: Installed;
  readonly #options: RunnerOptions;
  readonly #abort = new AbortController();
  readonly #timers: NodeJS.Timeout[] = [];
  #end: End | null = null;
  #inFlight = 0;

  constructor(child: ChildProcessWithoutNullStreams, version: Installed, options: RunnerOptions) {
    this.#child = child;
    this.#version = version;
    this.#options = options;
    child.stdin.on("error", () => {});
    this.ended = new Promise((resolve) => {
      child.on("close", (status) => resolve(this.#outcome(status)));
    });
    this.#listen();
    const left = Math.max(0, version.spec.deadlineMs - Date.now());
    this.#timers.push(setTimeout(() => this.abort(), left));
    const { target, accounts } = version.spec;
    this.#send({ jsonrpc: "2.0", method: "start", params: { target, accounts, mode: "live" } });
  }

  abort(): void {
    if (this.#abort.signal.aborted) return;
    this.#abort.abort();
    this.#send({ jsonrpc: "2.0", method: "abort", params: {} });
    const grace = this.#options.graceMs ?? GRACE_MS;
    this.#timers.push(setTimeout(() => this.#child.kill("SIGKILL"), grace));
  }

  #log(text: string): void {
    const { runId, itemId } = this.#version.spec;
    this.#options.console.add(runId, itemId, text);
  }

  #listen(): void {
    const splitter = new LineSplitter();
    this.#child.stdout.setEncoding("utf8");
    this.#child.stdout.on("data", (chunk: string) => {
      let lines: string[];
      try {
        lines = splitter.push(chunk);
      } catch {
        this.#child.kill("SIGKILL");
        return;
      }
      for (const line of lines) {
        this.#options.tap?.(line);
        this.#receive(line);
      }
    });
    this.#child.stderr.setEncoding("utf8");
    this.#child.stderr.on("data", (chunk: string) => this.#log(chunk));
  }

  #receive(line: string): void {
    let message: Message;
    try {
      message = JSON.parse(line) as Message;
    } catch {
      this.#log(line);
      return;
    }
    if (message.method === "end" && message.id === undefined) this.#end ??= endOf(message.params);
    else if (typeof message.id === "number" && typeof message.method === "string") {
      void this.#answer(message.id, message.method, message.params);
    } else this.#log(line);
  }

  async #answer(id: number, method: string, params: unknown): Promise<void> {
    if (this.#inFlight >= MAX_IN_FLIGHT) {
      this.#refuse(id, "invalid");
      return;
    }
    this.#inFlight += 1;
    try {
      const result = await dispatch(method, params, this.#scope());
      this.#send({ jsonrpc: "2.0", id, result: result ?? null });
    } catch (error) {
      this.#refuse(id, this.#abort.signal.aborted ? "stopped" : refusalCode(error));
    } finally {
      this.#inFlight -= 1;
    }
  }

  #scope(): CallScope {
    const { core, ca, readBalances } = this.#options;
    return { ...this.#version, signal: this.#abort.signal, core, ca, readBalances };
  }

  #refuse(id: number, refusal: RefusalCode): void {
    const error = { code: -32000, message: "the host refused the call", data: { refusal } };
    this.#send({ jsonrpc: "2.0", id, error });
  }

  #send(message: object): void {
    const line = JSON.stringify(message);
    this.#options.tap?.(line);
    if (this.#child.stdin.writable) this.#child.stdin.write(`${line}\n`);
  }

  #outcome(status: number | null): Outcome {
    for (const timer of this.#timers) clearTimeout(timer);
    const aborted = this.#abort.signal.aborted;
    if (this.#end?.ok) return { outcome: "done", code: null };
    if (this.#end !== null) {
      return aborted
        ? { outcome: "stopped", code: "stopped" }
        : { outcome: "failed", code: this.#end.code };
    }
    if (status !== null && LOADER_REFUSED.includes(status))
      return { outcome: "broken", code: null };
    return aborted ? { outcome: "stopped", code: "stopped" } : { outcome: "crash", code: null };
  }
}
