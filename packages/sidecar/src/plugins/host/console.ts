// The short log of plugins in memory (PL02, ADR 0080 p. 8): what a plugin prints (`console.*`, stderr, stray stdout)
// never reaches the run log or the database. It is kept per target while the app runs — at most 200 lines of at most
// 1 KiB each, for the last 50 runs — and read with `plugin.console`.

const LINES_PER_TARGET = 200;
const LINE_BYTES = 1024;
const RUNS_KEPT = 50;

export interface TargetLog {
  readonly itemId: string;
  readonly lines: readonly string[];
}

export class ConsoleLog {
  readonly #runs = new Map<string, Map<string, string[]>>();

  add(runId: string, itemId: string, text: string): void {
    let run = this.#runs.get(runId);
    if (run === undefined) {
      run = new Map();
      this.#runs.set(runId, run);
      if (this.#runs.size > RUNS_KEPT) {
        const oldest = this.#runs.keys().next().value;
        if (oldest !== undefined) this.#runs.delete(oldest);
      }
    }
    const lines = run.get(itemId) ?? [];
    run.set(itemId, lines);
    for (const line of text.split("\n")) {
      if (line === "") continue;
      lines.push(Buffer.from(line).subarray(0, LINE_BYTES).toString("utf8"));
      if (lines.length > LINES_PER_TARGET) lines.shift();
    }
  }

  of(runId: string): TargetLog[] {
    const run = this.#runs.get(runId);
    if (run === undefined) return [];
    return [...run.entries()].map(([itemId, lines]) => ({ itemId, lines: [...lines] }));
  }
}
