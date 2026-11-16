import { describe, expect, it } from "vitest";
import catalog from "./strings.json";
import { createTranslator, type Lang } from "./translator";

type Catalog = Record<string, string>;
const catalogs = catalog as unknown as Record<Lang, Catalog>;

const fill = (text: string, vars: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => vars[name] ?? whole);

// Groups: a base key with at least one of the one/few/many forms (see strings.test.ts).
function pluralGroups(strings: Catalog): string[] {
  const bases = new Set<string>();
  for (const key of Object.keys(strings)) {
    const match = /^(.*)\.(one|few|many)$/.exec(key);
    if (match?.[1]) bases.add(match[1]);
  }
  return [...bases].sort();
}

const SAMPLES: Record<Lang, Array<[number, "one" | "few" | "many" | "other"]>> = {
  en: [
    [0, "other"],
    [1, "one"],
    [2, "other"],
    [5, "other"],
    [21, "other"],
    [1000, "other"],
  ],
  ru: [
    [0, "many"],
    [1, "one"],
    [2, "few"],
    [4, "few"],
    [5, "many"],
    [11, "many"],
    [12, "many"],
    [21, "one"],
    [22, "few"],
    [25, "many"],
    [101, "one"],
    [1.5, "other"],
  ],
};

for (const lang of ["en", "ru"] as const) {
  describe(`plural groups in ${lang}`, () => {
    const groups = pluralGroups(catalogs[lang]);
    const { plural } = createTranslator(lang, catalogs, { strict: true });

    it("exist (the catalog has plural groups)", () => {
      expect(groups.length).toBeGreaterThan(0);
    });

    it("have every form the language needs", () => {
      const needed = lang === "en" ? ["one", "other"] : ["one", "few", "many", "other"];
      const missing = groups.flatMap((g) =>
        needed.filter((f) => !(`${g}.${f}` in catalogs[lang])).map((f) => `${g}.${f}`),
      );
      expect(missing).toEqual([]);
    });

    it("pick the catalog form of the right category for every group and sample number", () => {
      const wrong: string[] = [];
      for (const group of groups) {
        for (const [n, category] of SAMPLES[lang]) {
          const entry = catalogs[lang][`${group}.${category}`] ?? "";
          // Every placeholder but {count} gets the value "x"; {count} is the formatted number.
          const names = [...entry.matchAll(/\{(\w+)\}/g)]
            .map((m) => m[1] ?? "")
            .filter((name) => name !== "count");
          const vars = Object.fromEntries(names.map((name) => [name, "x"]));
          const expected = fill(entry, { count: new Intl.NumberFormat(lang).format(n), ...vars });
          const got = plural(group, n, vars);
          if (got !== expected) wrong.push(`${group} @ ${n}: ${got}`);
        }
      }
      expect(wrong).toEqual([]);
    });
  });
}
