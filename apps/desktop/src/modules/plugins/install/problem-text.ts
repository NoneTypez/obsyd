import type { PackageProblem } from "../../../core/plugins-service";

type T = (key: string, vars?: Record<string, string | number>) => string;

const RULE_KEY = {
  missing: "pl.inst.err.field",
  unknown: "pl.inst.err.unknown",
  invalid: "pl.inst.err.invalid",
} as const;

/** The catalog line of a problem of the package check (ADR 0081 p. 3): a manifest field by its rule, else the code. */
export function problemText(t: T, problem: PackageProblem): string {
  if (problem.code === "manifest" && problem.rule && problem.field) {
    return t(RULE_KEY[problem.rule], { field: problem.field });
  }
  if (problem.code === "hashMismatch") return t("pl.inst.err.changed");
  return t(`pl.inst.err.code.${problem.code}`);
}

/** Where the problem is: `manifest` for a field (as the reference), a file and its line, or the chosen folder. */
export function problemPlace(problem: PackageProblem, folder: string): string {
  if (problem.code === "manifest" && problem.field) return "manifest";
  if (!problem.file) return folder;
  return problem.line === null ? problem.file : `${problem.file}:${problem.line}`;
}

/** «The manifest is not valid» when only the manifest failed, else «The package did not pass the check». */
export function refusalTitle(t: T, problems: PackageProblem[]): string {
  const manifest = problems.length > 0 && problems.every((problem) => problem.code === "manifest");
  return t(manifest ? "pl.inst.err.manifest.title" : "pl.inst.err.check.title");
}
