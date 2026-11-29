// One plugin process (PL02, ADR 0082): its channel on stdin/stdout (one JSON message per line, at most 1 MiB, at
// most 16 calls in flight), its short log, its abort and deadline. A process that writes a longer line is killed;
// one that ends without `end` crashed, unless the loader refused the package (exit 2 or 3: the plugin is broken for
// every target). The process serves one target of a run, or one operation of an exchange adapter (E09): the plan
// says what it starts with and how its calls are served; an adapter answers a value with its `end`.
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { RefusalCode } from "@obsyd/plugin-sdk";
import { LineSplitter } from "../../rpc.ts";
import { refusalCode } from "./refusal.ts";
import type { Outcome, RunnerOptions } from "./runner.ts";

const MAX_IN_FLIGHT = 16;
const GRACE_MS = 5_000;
/** Exit codes of the loader that mean the package itself cannot run. */
const LOADER_REFUSED = [2, 3];
/** The largest value an adapter answers, as JSON. */
const MAX_VALUE = 64 * 1024;

/** What a process starts with, until when it may run, where its prints go and how its calls are served. */
export interface ProcessPlan {
  readonly start: object;
  readonly deadlineMs: number;
  log(text: string): void;
  serve(method: string, params: unknown, signal: AbortSignal): Promise<unknown>;
}

interface Message {
  id?: unknown;
  method?: unknown;
  params?: unknown;
}

interface End {
  ok: boolean;
  code: RefusalCode | null;
  value: unknown;
}

function endOf(params: unknown): End {
  const { ok, code, value } = (params ?? {}) as { ok?: unknown; code?: unknown; value?: unknown };
  const fits = value !== undefined && JSON.stringify(value).length <= MAX_VALUE;
  return {
    ok: ok === true,
    code: typeof code === "string" ? (code as RefusalCode) : null,
    value: fits ? value : null,
  };
}

export class Target {
  readonly ended: Promise<Outcome>;
  readonly #child: ChildProcessWithoutNullStreams;
  readonly #plan: ProcessPlan;
  readonly #options: RunnerOptions;
  readonly #abort = new AbortController();
  readonly #timers: NodeJS.Timeout[] = [];
  #end: End | null = null;
  #inFlight = 0;

  constructor(child: ChildProcessWithoutNullStreams, plan: ProcessPlan, options: RunnerOptions) {
    this.#child = child;
    this.#plan = plan;
    this.#options = options;
    child.stdin.on("error", () => {});
    this.ended = new Promise((resolve) => {
      child.on("close", (status) => resolve(this.#outcome(status)));
    });
    this.#listen();
    const left = Math.max(0, plan.deadlineMs - Date.now());
    this.#timers.push(setTimeout(() => this.abort(), left));
    this.#send({ jsonrpc: "2.0", method: "start", params: plan.start });
  }

  /** What the plugin answered with its `end` (an adapter's value), or null. */
  get value(): unknown {
    return this.#end?.ok ? this.#end.value : null;
  }

  abort(): void {
    if (this.#abort.signal.aborted) return;
    this.#abort.abort();
    this.#send({ jsonrpc: "2.0", method: "abort", params: {} });
    const grace = this.#options.graceMs ?? GRACE_MS;
    this.#timers.push(setTimeout(() => this.#child.kill("SIGKILL"), grace));
  }

  #log(text: string): void {
    this.#plan.log(text);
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
      const result = await this.#plan.serve(method, params, this.#abort.signal);
      this.#send({ jsonrpc: "2.0", id, result: result ?? null });
    } catch (error) {
      this.#refuse(id, this.#abort.signal.aborted ? "stopped" : refusalCode(error));
    } finally {
      this.#inFlight -= 1;
    }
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
