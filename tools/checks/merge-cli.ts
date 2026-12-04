// `pnpm check:merge`: the check before a merge (CK01). The quick parts one after another, then Vitest and the
// Rust part at the same time, each into its own log; the Rust part is skipped when nothing it reads changed.
// `pnpm check` (everything in a row) stays what CI runs on `main`.
import { join } from "node:path";
import { failed, type Outcome, type Part, pnpm, report, runPart, skipped } from "./merge-run.ts";
import { changedFiles, touchesRust } from "./merge-scope.ts";

const root = process.cwd();
const logDir = join(root, ".check-merge");

const QUICK: Part[] = [
  "lint",
  "typecheck",
  "check:tokens",
  "check:size",
  "check:secrets",
  "check:deps",
].map((script) => ({ name: script, steps: [pnpm(script)] }));

const VITEST: Part = { name: "vitest", steps: [pnpm("exec", "vitest", "run")] };

const RUST: Part = {
  name: "rust",
  steps: [
    { cmd: "cargo", args: ["fmt", "--all", "--check"] },
    { cmd: "cargo", args: ["clippy", "--workspace", "--all-targets", "--", "-D", "warnings"] },
    { cmd: "cargo", args: ["test", "--workspace"] },
  ],
};

/** Why the Rust part is skipped, or `null` when it runs. */
function rustSkip(): string | null {
  if (process.argv.includes("--rust")) return null;
  const changed = changedFiles(root);
  if (changed === null) return null;
  return touchesRust(changed) ? null : "no change for Rust (tools/checks/merge-scope.ts)";
}

async function timed(part: Part): Promise<Outcome> {
  const outcome = await runPart(part, root, logDir);
  console.log(`check:merge: ${part.name} ${outcome.status}`);
  return outcome;
}

async function main(): Promise<void> {
  const outcomes: Outcome[] = [];
  for (const part of QUICK) outcomes.push(await timed(part));
  if (failed(outcomes)) {
    outcomes.push(
      skipped(VITEST.name, "a quick part failed"),
      skipped(RUST.name, "a quick part failed"),
    );
  } else {
    const why = rustSkip();
    console.log(`check:merge: vitest${why === null ? " and rust" : ""} running, logs in ${logDir}`);
    const slow = await Promise.all([
      timed(VITEST),
      why === null ? timed(RUST) : Promise.resolve(skipped(RUST.name, why)),
    ]);
    outcomes.push(...slow);
  }
  console.log(`\ncheck:merge\n${report(outcomes, logDir)}`);
  process.exit(failed(outcomes) ? 1 : 0);
}

await main();
