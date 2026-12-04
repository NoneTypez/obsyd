import { spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface Step {
  cmd: string;
  args: string[];
}

export interface Part {
  name: string;
  steps: Step[];
}

export type Status = "ok" | "failed" | "skipped";

export interface Outcome {
  name: string;
  status: Status;
  seconds: number;
  /** Why a part was skipped, or the log of a failed one. */
  note?: string;
}

export const TAIL_LINES = 40;

/** `pnpm <script>`: on Windows `pnpm` is a `.cmd` and starts only through a shell. */
export function pnpm(...args: string[]): Step {
  return { cmd: "pnpm", args };
}

function runStep(step: Step, root: string, fd: number): Promise<number> {
  return new Promise((done) => {
    const child = spawn(step.cmd, step.args, {
      cwd: root,
      stdio: ["ignore", fd, fd],
      shell: process.platform === "win32" && step.cmd === "pnpm",
    });
    child.on("error", () => done(127));
    child.on("close", (code) => done(code ?? 1));
  });
}

/** Runs the steps of a part one after another into its own log; the first failing step ends the part. */
export async function runPart(part: Part, root: string, logDir: string): Promise<Outcome> {
  mkdirSync(logDir, { recursive: true });
  const log = join(logDir, `${part.name}.log`);
  writeFileSync(log, "");
  const started = performance.now();
  const fd = openSync(log, "a");
  let code = 0;
  try {
    for (const step of part.steps) {
      writeFileSync(fd, `$ ${step.cmd} ${step.args.join(" ")}\n`);
      code = await runStep(step, root, fd);
      if (code !== 0) break;
    }
  } finally {
    closeSync(fd);
  }
  const seconds = (performance.now() - started) / 1000;
  if (code === 0) return { name: part.name, status: "ok", seconds };
  return {
    name: part.name,
    status: "failed",
    seconds,
    note: tail(readFileSync(log, "utf8"), TAIL_LINES),
  };
}

/** The last `count` lines of a text, without the trailing empty line. */
export function tail(text: string, count: number): string {
  const lines = text.replace(/\n+$/, "").split("\n");
  return lines.slice(-count).join("\n");
}

export function skipped(name: string, why: string): Outcome {
  return { name, status: "skipped", seconds: 0, note: why };
}

export function duration(seconds: number): string {
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole} s`;
  return `${Math.floor(whole / 60)} min ${String(whole % 60).padStart(2, "0")} s`;
}

/** The summary: one line per part, then the tail of each failed part's log. */
export function report(outcomes: readonly Outcome[], logDir: string): string {
  const width = Math.max(...outcomes.map((o) => o.name.length));
  const lines = outcomes.map((o) => {
    const head = `  ${o.name.padEnd(width)}  ${o.status.padEnd(7)}`;
    if (o.status === "skipped") return `${head}  ${o.note ?? ""}`;
    return `${head}  ${duration(o.seconds)}`;
  });
  for (const o of outcomes.filter((x) => x.status === "failed")) {
    lines.push(
      "",
      `── ${o.name} failed, last lines of ${join(logDir, `${o.name}.log`)}:`,
      o.note ?? "",
    );
  }
  return lines.join("\n");
}

export function failed(outcomes: readonly Outcome[]): boolean {
  return outcomes.some((o) => o.status === "failed");
}
