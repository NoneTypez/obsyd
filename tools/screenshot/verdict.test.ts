import { describe, expect, it } from "vitest";
import { type Agreed, judge, parseAgreed, staleAgreed } from "./verdict.ts";

const AGREED: Agreed = {
  "wallets__normal-export-done": {
    maxPx: 500,
    ref: "ADR 0034",
    reason: "Saved to without ~/Documents/",
  },
};
const clean = { en: 0, ru: 3, fit: { en: true, ru: true } };

describe("judge", () => {
  it("calls a few pixels of anti-aliasing a match", () => {
    expect(judge("wallets__normal", clean, AGREED)).toBe("match");
    expect(judge("wallets__normal", { ...clean, ru: 20 }, AGREED)).toBe("match");
  });

  it("calls an agreed difference agreed only up to its size", () => {
    const done = { ...clean, en: 433, ru: 436 };
    expect(judge("wallets__normal-export-done", done, AGREED)).toBe("agreed");
    expect(judge("wallets__normal-export-done", { ...done, ru: 501 }, AGREED)).toBe("new");
  });

  it("calls any other difference new", () => {
    expect(judge("wallets__normal", { ...clean, en: 21 }, AGREED)).toBe("new");
  });

  it("puts a page that does not fit 1200×800 before the pixels, and an error first", () => {
    expect(judge("wallets__normal", { ...clean, fit: { en: true, ru: false } }, AGREED)).toBe(
      "fit-fail",
    );
    expect(judge("wallets__normal", { ...clean, error: "timeout" }, AGREED)).toBe("error");
  });

  it("fails a page with an unexcused accessibility issue after fit and before the pixels (Z02)", () => {
    expect(judge("wallets__normal", { ...clean, en: 900, a11y: 2 }, AGREED)).toBe("a11y-fail");
    expect(judge("wallets__normal", { ...clean, a11y: 0 }, AGREED)).toBe("match");
    expect(
      judge("wallets__normal", { ...clean, a11y: 1, fit: { en: false, ru: true } }, AGREED),
    ).toBe("fit-fail");
  });
});

describe("staleAgreed", () => {
  it("names agreed states that now match, so the list stays true", () => {
    expect(staleAgreed({ "wallets__normal-export-done": "match" }, AGREED)).toEqual([
      "wallets__normal-export-done",
    ]);
    expect(staleAgreed({ "wallets__normal-export-done": "agreed" }, AGREED)).toEqual([]);
  });
});

describe("parseAgreed", () => {
  const names = new Set(["wallets__normal-export-done"]);

  it("reads a list of known states with a reason, a reference and a size", () => {
    expect(parseAgreed(JSON.stringify(AGREED), names)).toEqual(AGREED);
  });

  it("refuses an unknown state or an entry without its reference", () => {
    expect(() =>
      parseAgreed(JSON.stringify({ nowhere: AGREED["wallets__normal-export-done"] }), names),
    ).toThrow(/nowhere/);
    const bare = { "wallets__normal-export-done": { maxPx: 10, reason: "x" } };
    expect(() => parseAgreed(JSON.stringify(bare), names)).toThrow(/ref/);
  });
});
