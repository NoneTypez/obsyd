// Accessibility issues accepted by a decision (Z02): data, one entry per rule and pattern, since one colour pair
// of the tokens shows up in hundreds of states. A new entry needs a decision or a question to point at.
import type { Issue, Rule } from "./a11y.ts";

const RULES: Rule[] = ["contrast", "name", "target", "focus"];

export interface A11yException {
  rule: Rule;
  /** A regular expression the issue's element (`what`) must match. */
  what?: string;
  /** A regular expression the issue's detail must match. */
  detail?: string;
  ref: string;
  reason: string;
}

function entryOf(value: unknown, at: number): A11yException {
  const entry = value as Partial<A11yException>;
  if (!RULES.includes(entry?.rule as Rule))
    throw new Error(`exception ${at}: rule must be one of ${RULES.join(", ")}`);
  if (!entry.what && !entry.detail) throw new Error(`exception ${at}: what or detail is missing`);
  if (typeof entry.ref !== "string" || !entry.ref)
    throw new Error(`exception ${at}: ref is missing`);
  if (typeof entry.reason !== "string" || !entry.reason)
    throw new Error(`exception ${at}: reason is missing`);
  for (const pattern of [entry.what, entry.detail]) if (pattern) new RegExp(pattern);
  return entry as A11yException;
}

export function parseExceptions(text: string): A11yException[] {
  const raw = JSON.parse(text) as unknown[];
  return raw.map(entryOf);
}

function excuses(exception: A11yException, issue: Issue): boolean {
  return (
    exception.rule === issue.rule &&
    (!exception.what || new RegExp(exception.what).test(issue.what)) &&
    (!exception.detail || new RegExp(exception.detail).test(issue.detail))
  );
}

export function unexcused(issues: Issue[], exceptions: A11yException[]): Issue[] {
  return issues.filter((issue) => !exceptions.some((exception) => excuses(exception, issue)));
}

/** Exceptions no issue of the sweep needed: they can go. */
export function staleExceptions(issues: Issue[], exceptions: A11yException[]): A11yException[] {
  return exceptions.filter((exception) => !issues.some((issue) => excuses(exception, issue)));
}
