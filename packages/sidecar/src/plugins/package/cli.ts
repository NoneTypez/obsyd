// `pnpm plugin:check <folder>` (PL06, ADR 0081): the check the install of a plugin makes, run by hand.
// Exit 0 when the package can be installed as it is, 1 with its problems, 2 without a folder.
import { resolve } from "node:path";
import { inspectPackage, type PackageReport } from "./inspect.ts";
import type { Problem } from "./problems.ts";

function where(problem: Problem): string {
  if (problem.path === undefined) return "(folder)";
  return problem.line === undefined ? problem.path : `${problem.path}:${problem.line}`;
}

function describe(problem: Problem): string {
  const field = problem.field === undefined ? "" : `${problem.field}: `;
  return `${where(problem)}  ${problem.code}  ${field}${problem.detail}`;
}

function print(report: PackageReport): void {
  const out = (line: string) => process.stdout.write(`${line}\n`);
  if (report.ok && report.manifest !== null) {
    const { id, version } = report.manifest;
    const skipped = report.hidden === 0 ? "" : `; ${report.hidden} hidden skipped`;
    const unscanned =
      report.unscanned === 0 ? "" : `; ${report.unscanned} in node_modules not read`;
    out(
      `ok  ${id} ${version}  (${report.files.length} files, ${report.size} bytes${skipped}${unscanned})`,
    );
    out(`hash  ${report.hash}`);
    return;
  }
  for (const problem of report.problems) out(describe(problem));
  out(`${report.problems.length} problem(s): the package cannot be installed`);
}

const folder = process.argv[2];
if (folder === undefined) {
  process.stderr.write("usage: pnpm plugin:check <plugin folder>\n");
  process.exitCode = 2;
} else {
  // pnpm runs a root script in the repository root; INIT_CWD is where the person typed the command.
  const report = await inspectPackage(resolve(process.env.INIT_CWD ?? process.cwd(), folder));
  print(report);
  process.exitCode = report.ok ? 0 : 1;
}
