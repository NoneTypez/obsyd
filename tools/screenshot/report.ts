import type { Issue } from "./a11y.ts";
import type { Lang } from "./args.ts";
import type { Diff } from "./diff.ts";
import { type A11yException, staleExceptions } from "./exceptions.ts";
import type { StateResult } from "./sweep.ts";
import { type Agreed, staleAgreed, type Verdict } from "./verdict.ts";

const ORDER: Verdict[] = ["error", "fit-fail", "a11y-fail", "new", "agreed", "match"];

export function counts(results: StateResult[]): Record<Verdict, number> {
  const all: Record<Verdict, number> = {
    match: 0,
    agreed: 0,
    new: 0,
    "fit-fail": 0,
    "a11y-fail": 0,
    error: 0,
  };
  for (const result of results) all[result.verdict]++;
  return all;
}

export function summary(results: StateResult[]): string {
  const all = counts(results);
  return `${results.length} states: ${ORDER.map((v) => `${all[v]} ${v}`).join(", ")}`;
}

function pixels(diff: Diff | undefined): string {
  return diff ? String(diff.pixels) : "—";
}

function box(diff: Diff | undefined): string {
  const b = diff?.box;
  return b ? `${b.left},${b.top}–${b.right},${b.bottom}` : "";
}

function note(result: StateResult, agreed: Agreed): string {
  if (result.error) return result.error;
  const problems = (["en", "ru"] as Lang[]).flatMap((lang) =>
    (result.fit[lang]?.problems ?? []).map((p) => `${lang}: ${p}`),
  );
  if (problems.length) return `1200×800 — ${problems.join("; ")}`;
  const issues = (["en", "ru"] as Lang[]).flatMap((lang) => result.a11y[lang] ?? []);
  if (issues.length) return `a11y — ${issues.length} issues, see below`;
  const entry = agreed[result.name];
  return entry ? `${entry.ref}: ${entry.reason}` : "";
}

/** Unexcused issues grouped by rule, element and detail, with the states they show in (Z02). */
function a11yTable(results: StateResult[]): string[] {
  const groups = new Map<string, { issue: Issue; states: Set<string> }>();
  for (const result of results)
    for (const lang of ["en", "ru"] as Lang[])
      for (const issue of result.a11y[lang] ?? []) {
        const key = `${issue.rule}\u0000${issue.what}\u0000${issue.detail}`;
        const group = groups.get(key) ?? { issue, states: new Set<string>() };
        group.states.add(`${result.name} ${lang}`);
        groups.set(key, group);
      }
  if (groups.size === 0) return ["No accessibility issues."];
  const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ");
  return [
    "## Accessibility issues",
    "",
    "| Rule | Element | Detail | States | First states |",
    "|---|---|---|---:|---|",
    ...[...groups.values()]
      .sort((a, b) => a.issue.rule.localeCompare(b.issue.rule) || b.states.size - a.states.size)
      .map(
        ({ issue, states }) =>
          `| ${issue.rule} | ${cell(issue.what)} | ${cell(issue.detail)} | ${states.size} | ${[...states].slice(0, 3).join(", ")} |`,
      ),
  ];
}

/** The sweep report: a summary, then every state that is not a plain match, worst first. */
export function markdown(
  results: StateResult[],
  agreed: Agreed,
  exceptions: A11yException[] = [],
): string {
  const verdicts = Object.fromEntries(results.map((r) => [r.name, r.verdict]));
  const stale = staleAgreed(verdicts, agreed);
  const rows = results
    .filter((r) => r.verdict !== "match")
    .sort(
      (a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict) || a.name.localeCompare(b.name),
    )
    .map(
      (r) =>
        `| ${r.name} | ${r.verdict} | ${pixels(r.diff.en)} | ${pixels(r.diff.ru)} | ${box(r.diff.en)} | ${note(r, agreed)} |`,
    );
  return [
    "# Screenshot sweep",
    "",
    summary(results),
    "",
    "| State | Verdict | EN px | RU px | Box (EN) | Note |",
    "|---|---|---:|---:|---|---|",
    ...rows,
    "",
    stale.length
      ? `Agreed entries that now match (remove them): ${stale.join(", ")}`
      : "No stale agreed entries.",
    "",
    ...a11yTable(results),
    "",
    ...staleExceptions(
      results.flatMap((r) => r.found),
      exceptions,
    ).map(
      (e) =>
        `Accessibility exception nothing needed (remove it): ${e.rule} ${e.what ?? ""} ${e.detail ?? ""}`,
    ),
    "",
  ].join("\n");
}
