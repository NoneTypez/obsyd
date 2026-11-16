import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

type Catalog = Record<string, string>;

const file = join(dirname(fileURLToPath(import.meta.url)), "strings.json");
const { en, ru } = JSON.parse(readFileSync(file, "utf8")) as { en: Catalog; ru: Catalog };

const PLURAL_FORM = /\.(zero|one|two|few|many|other)$/;
const PLACEHOLDER = /\{(\w+)\}/g;

// A plural group is a base key with at least one of the suffixes one/few/many.
// ".zero", ".two" and ".other" alone are ordinary keys (for example "tx.err.zero" and
// "tx.err.other" are error categories), not plural forms.
function pluralGroups(catalog: Catalog): Map<string, Set<string>> {
  const groups = new Map<string, Set<string>>();
  for (const key of Object.keys(catalog)) {
    const match = PLURAL_FORM.exec(key);
    if (!match) continue;
    const base = key.slice(0, match.index);
    groups.set(base, (groups.get(base) ?? new Set()).add(match[1] ?? ""));
  }
  for (const [base, forms] of groups) {
    if (!["one", "few", "many"].some((form) => forms.has(form))) {
      groups.delete(base);
    }
  }
  return groups;
}

function baseKeys(catalog: Catalog): string[] {
  const groups = pluralGroups(catalog);
  const bases = Object.keys(catalog).map((key) => {
    const base = key.replace(PLURAL_FORM, "");
    return groups.has(base) ? base : key;
  });
  return [...new Set(bases)].sort();
}

function placeholders(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => m[1] ?? "").sort();
}

function missingForms(catalog: Catalog, required: string[]): string[] {
  const missing: string[] = [];
  for (const [base, forms] of pluralGroups(catalog)) {
    for (const form of required) {
      if (!forms.has(form)) missing.push(`${base}.${form}`);
    }
  }
  return missing;
}

describe("strings catalog", () => {
  it("has the same keys in EN and RU, plural forms aside", () => {
    expect(baseKeys(ru)).toEqual(baseKeys(en));
  });

  it("gives every EN plural group the one and other forms", () => {
    expect(missingForms(en, ["one", "other"])).toEqual([]);
  });

  it("gives every RU plural group the one, few, many and other forms", () => {
    expect(missingForms(ru, ["one", "few", "many", "other"])).toEqual([]);
  });

  it("uses the same plural groups in EN and RU", () => {
    expect([...pluralGroups(ru).keys()].sort()).toEqual([...pluralGroups(en).keys()].sort());
  });

  it("uses the same {placeholders} in EN and RU for every shared key", () => {
    const differing = Object.keys(en).filter(
      (key) =>
        key in ru && placeholders(en[key] ?? "").join() !== placeholders(ru[key] ?? "").join(),
    );
    expect(differing).toEqual([]);
  });
});
