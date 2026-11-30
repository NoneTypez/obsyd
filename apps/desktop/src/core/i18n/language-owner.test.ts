import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "..");
// The one owner of the language (S01, criterion 1) and the provider that defines it.
const ALLOWED = ["modules/settings/use-language-choice.ts", "core/i18n/I18nProvider.tsx"];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/(\.test|testing)\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("who changes the language of the window (S01)", () => {
  it("is only the settings screen", () => {
    const owners = sources(SRC)
      .filter((path) => /\bsetLanguage\b/.test(readFileSync(path, "utf8")))
      .map((path) => relative(SRC, path).split("\\").join("/"))
      .filter((path) => !path.startsWith("core/bridge/") && !path.startsWith("core/stub/"))
      .filter((path) => path !== "core/settings-service.ts" && path !== "core/bindings.ts");
    expect(owners.sort()).toEqual([...ALLOWED].sort());
  });
});
