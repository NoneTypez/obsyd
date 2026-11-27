import { describe, expect, it } from "vitest";
import { CATALOGS } from "../../../core/i18n/catalog";
import { createTranslator } from "../../../core/i18n/translator";
import type { PackageProblem, ProblemCode } from "../../../core/plugins-service";
import { problemPlace, problemText, refusalTitle } from "./problem-text";

const t = createTranslator("en", CATALOGS).t;
const problem = (over: Partial<PackageProblem>): PackageProblem => ({
  code: "manifest",
  rule: null,
  file: null,
  line: null,
  field: null,
  ...over,
});

const CODES: ProblemCode[] = [
  "manifest",
  "unreadable",
  "link",
  "hardLink",
  "notFile",
  "badName",
  "caseClash",
  "tooManyFiles",
  "tooLarge",
  "syntax",
  "forbiddenImport",
  "importOutside",
  "missingImport",
  "sdkValue",
  "dynamicImport",
  "forbiddenGlobal",
  "hashMismatch",
];

describe("the problems of a package as catalog lines (PL04, ADR 0081 p. 3)", () => {
  it("names a manifest field by the rule it broke", () => {
    expect(problemText(t, problem({ rule: "missing", field: "version" }))).toBe(
      "Missing required field: version",
    );
    expect(problemText(t, problem({ rule: "unknown", field: "author" }))).toBe(
      "Unknown field: author",
    );
    expect(problemText(t, problem({ rule: "invalid", field: "kind" }))).toBe(
      "Invalid value of the field: kind",
    );
    expect(problemText(t, problem({}))).toBe("manifest.json is missing or is not a JSON object");
  });

  it("gives every code of the check a line of the catalog in both languages", () => {
    for (const lang of ["en", "ru"] as const) {
      const tr = createTranslator(lang, CATALOGS).t;
      for (const code of CODES) expect(problemText(tr, problem({ code })), code).not.toBe("");
    }
    expect(problemText(t, problem({ code: "forbiddenGlobal" }))).toBe(
      "Uses process, require, fetch, WebSocket or eval",
    );
  });

  it("places a problem in the manifest, at a line of a file, or in the folder", () => {
    expect(problemPlace(problem({ file: "manifest.json", field: "version" }), "recap")).toBe(
      "manifest",
    );
    expect(problemPlace(problem({ code: "syntax", file: "src/index.ts", line: 12 }), "recap")).toBe(
      "src/index.ts:12",
    );
    expect(problemPlace(problem({ code: "link", file: "lib/x.ts" }), "recap")).toBe("lib/x.ts");
    expect(problemPlace(problem({ code: "tooManyFiles" }), "recap")).toBe("recap");
  });

  it("titles a refusal of the manifest alone apart from any other", () => {
    expect(refusalTitle(t, [problem({ field: "version" })])).toBe("The manifest is not valid");
    expect(refusalTitle(t, [problem({ code: "syntax" })])).toBe(
      "The package did not pass the check",
    );
    expect(refusalTitle(t, [])).toBe("The package did not pass the check");
  });
});
