import { describe, expect, it } from "vitest";
import type { Issue } from "./a11y.ts";
import { parseExceptions, staleExceptions, unexcused } from "./exceptions.ts";

const low: Issue = { rule: "contrast", what: "0x12…ab34", detail: "4.31 < 4.5 (#98a1ab, alpha 1)" };
const nameless: Issue = { rule: "name", what: "button <button>", detail: "no accessible name" };

describe("accessibility exceptions (Z02)", () => {
  const exceptions = parseExceptions(
    JSON.stringify([
      {
        rule: "contrast",
        detail: "\\(#98a1ab, alpha 1\\)$",
        ref: "Q120",
        reason: "secondary text on the row wash",
      },
    ]),
  );

  it("excuses an issue whose rule and patterns match, and nothing else", () => {
    expect(unexcused([low, nameless], exceptions)).toEqual([nameless]);
  });

  it("names the exceptions nothing matched, so the list stays true", () => {
    expect(staleExceptions([nameless], exceptions)).toEqual(exceptions);
    expect(staleExceptions([low], exceptions)).toEqual([]);
  });

  it("refuses an entry without a known rule, a pattern, a reference or a reason", () => {
    expect(() =>
      parseExceptions('[{ "rule": "colour", "what": "x", "ref": "Q1", "reason": "r" }]'),
    ).toThrow(/rule/);
    expect(() => parseExceptions('[{ "rule": "name", "ref": "Q1", "reason": "r" }]')).toThrow(
      /what or detail/,
    );
    expect(() => parseExceptions('[{ "rule": "name", "what": "x", "reason": "r" }]')).toThrow(
      /ref/,
    );
    expect(() => parseExceptions('[{ "rule": "name", "what": "x", "ref": "Q1" }]')).toThrow(
      /reason/,
    );
  });
});
