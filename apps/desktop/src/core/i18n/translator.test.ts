import { describe, expect, it, vi } from "vitest";
import { type Catalogs, createTranslator, MissingKeyError } from "./translator";

const catalogs: Catalogs = {
  en: {
    hello: "Hello, {name}!",
    twice: "{n} and {n}",
    "files.one": "{count} file",
    "files.other": "{count} files",
    "only.other": "{count} things",
  },
  ru: {
    hello: "Привет, {name}!",
    "files.one": "{count} файл",
    "files.few": "{count} файла",
    "files.many": "{count} файлов",
    "files.other": "{count} файла",
  },
};

const plain = (text: string) => text.replace(/[  ]/g, " ");

describe("t", () => {
  it("returns the string of the language", () => {
    expect(createTranslator("en", catalogs).t("hello", { name: "Ann" })).toBe("Hello, Ann!");
    expect(createTranslator("ru", catalogs).t("hello", { name: "Аня" })).toBe("Привет, Аня!");
  });

  it("replaces every occurrence and accepts numbers", () => {
    expect(createTranslator("en", catalogs).t("twice", { n: 7 })).toBe("7 and 7");
  });

  it("leaves a placeholder without a value visible", () => {
    expect(createTranslator("en", catalogs).t("hello")).toBe("Hello, {name}!");
  });

  it("throws on a missing key in strict mode and names the key and the language", () => {
    const translator = createTranslator("ru", catalogs, { strict: true });
    expect(() => translator.t("nope")).toThrow(MissingKeyError);
    expect(() => translator.t("nope")).toThrow(/"nope".*ru/);
  });

  it("shows a visible marker and logs in the soft mode", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(createTranslator("en", catalogs, { strict: false }).t("nope")).toBe("⟦nope⟧");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("is strict by default in tests and dev", () => {
    expect(() => createTranslator("en", catalogs).t("nope")).toThrow(MissingKeyError);
  });
});

describe("plural", () => {
  it("picks one and other in English", () => {
    const { plural } = createTranslator("en", catalogs);
    expect(plural("files", 1)).toBe("1 file");
    expect(plural("files", 2)).toBe("2 files");
    expect(plural("files", 0)).toBe("0 files");
  });

  it("picks one, few, many and other in Russian", () => {
    const { plural } = createTranslator("ru", catalogs);
    expect(plural("files", 1)).toBe("1 файл");
    expect(plural("files", 2)).toBe("2 файла");
    expect(plural("files", 5)).toBe("5 файлов");
    expect(plural("files", 11)).toBe("11 файлов");
    expect(plural("files", 21)).toBe("21 файл");
    expect(plural("files", 22)).toBe("22 файла");
    expect(plural("files", 25)).toBe("25 файлов");
    expect(plural("files", 0)).toBe("0 файлов");
    expect(plural("files", 1.5)).toBe("1,5 файла");
  });

  it("formats the count with the separators of the language", () => {
    expect(createTranslator("en", catalogs).plural("files", 1234)).toBe("1,234 files");
    expect(plain(createTranslator("ru", catalogs).plural("files", 1234))).toBe("1 234 файла");
  });

  it("falls back to the other form when the exact one is missing", () => {
    expect(createTranslator("en", catalogs).plural("only", 1)).toBe("1 things");
  });

  it("throws when the group does not exist", () => {
    expect(() => createTranslator("en", catalogs).plural("ghost", 2)).toThrow(MissingKeyError);
  });
});
