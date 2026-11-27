// The code rules of a plugin package (PL06, ADR 0081). The types are stripped by `stripTypeScriptTypes` of
// Node, the very transform Node uses when it runs the plugin, which keeps every position; acorn then reads the
// JavaScript Node will run. This catches mistakes early and gives the install the same answer; the sandbox of
// PL01 is the boundary, and denies all of this anyway.
import { stripTypeScriptTypes } from "node:module";
import { type Node, parse } from "acorn";
import type { Problem } from "./problems.ts";
import { hasExtension, SCRIPT_EXTENSIONS, TYPESCRIPT_EXTENSIONS } from "./rules.ts";
import { checkSpecifier } from "./specifiers.ts";
import { walk } from "./walk.ts";

interface Parsed {
  readonly program: Node | null;
  readonly problem: Problem | null;
}

function lineOf(error: unknown): number | undefined {
  const loc = (error as { loc?: { line?: unknown } }).loc;
  return typeof loc?.line === "number" ? loc.line : undefined;
}

function syntax(path: string, error: unknown): Problem {
  const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
  const line = lineOf(error);
  return { code: "syntax", path, ...(line === undefined ? {} : { line }), detail: message ?? "" };
}

function parseCode(path: string, source: string): Parsed {
  let js = source;
  try {
    if (hasExtension(path, TYPESCRIPT_EXTENSIONS))
      js = stripTypeScriptTypes(source, { mode: "strip" });
  } catch (error) {
    return { program: null, problem: syntax(path, error) };
  }
  try {
    const program = parse(js, {
      ecmaVersion: "latest",
      sourceType: hasExtension(path, SCRIPT_EXTENSIONS) ? "script" : "module",
      allowHashBang: true,
      locations: true,
    });
    return { program, problem: null };
  } catch (error) {
    return { program: null, problem: syntax(path, error) };
  }
}

/**
 * The problems of one code file. `files` are the package's paths: a relative import must name one of them
 * exactly (with its extension, as Node needs), a dependency must lie in the package's `node_modules`.
 */
export function checkCode(path: string, source: string, files: ReadonlySet<string>): Problem[] {
  const { program, problem } = parseCode(path, source);
  if (program === null) return problem === null ? [] : [problem];
  const problems: Problem[] = [];
  walk(program, {
    specifier: (node, specifier) => {
      const found = checkSpecifier(path, specifier, files);
      if (found !== null) problems.push({ ...found, path, line: node.loc?.start.line ?? 1 });
    },
    global: (node, name) => {
      const detail = `${name} is not for plugins: use ctx`;
      problems.push({ code: "forbiddenGlobal", path, line: node.loc?.start.line ?? 1, detail });
    },
  });
  return problems;
}
