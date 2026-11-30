import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOGS } from "../../core/i18n/catalog";
import { createTranslator } from "../../core/i18n/translator";
import type { AuditAction, AuditObject } from "../../core/log-service";
import { logText } from "../../core/run-words";
import type { LogVar } from "../../core/runs-service";
import { actionText, objectText } from "./audit/audit-view";

// The words of a journal line and of an audit record, as the screen says them and as the core writes them into a
// CSV file (L02): one file of cases, read here and by the core's tests, keeps the two in the same words.

interface Vectors {
  lines: { event: string; vars: LogVar[]; target: string | null; en: string; ru: string }[];
  actions: { action: string; en: string; ru: string }[];
  objects: { object: unknown; en: string; ru: string }[];
}

// Read as a file: the core's sources are no module of the window.
const vectors: Vectors = JSON.parse(
  readFileSync(
    join(
      import.meta.dirname,
      "..",
      "..",
      "..",
      "src-tauri",
      "src",
      "commands",
      "journal",
      "words_vectors.json",
    ),
    "utf8",
  ),
);

const translators = {
  en: createTranslator("en", CATALOGS, { strict: true }),
  ru: createTranslator("ru", CATALOGS, { strict: true }),
};

describe("the shared words of the journal", () => {
  for (const lang of ["en", "ru"] as const) {
    const { t } = translators[lang];
    it(`writes every line as the core does (${lang})`, () => {
      for (const line of vectors.lines) {
        const words = { event: line.event, vars: line.vars, target: line.target };
        expect(logText(words, t, lang)).toBe(line[lang]);
      }
    });
    it(`names every audit record as the core does (${lang})`, () => {
      for (const { action, ...text } of vectors.actions) {
        expect(actionText(action as AuditAction, t)).toBe(text[lang]);
      }
      for (const { object, ...text } of vectors.objects) {
        expect(objectText(object as AuditObject, t, lang)).toBe(text[lang]);
      }
    });
  }
});
