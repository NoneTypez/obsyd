import { describe, expect, it } from "vitest";
import { canCreate, passwordRules, strengthOf } from "./password-rules";

describe("the rules of the master password (as the core checks them)", () => {
  it("needs at least twelve characters, counted as characters, not bytes", () => {
    expect(passwordRules("abcdefghij1").length).toBe(false);
    expect(passwordRules("abcdefghijk1").length).toBe(true);
    expect(passwordRules("пароль-пароль1").length).toBe(true);
    expect(passwordRules("ж".repeat(11)).length).toBe(false);
  });

  it("needs letters and digits in any script", () => {
    expect(passwordRules("only-letters-here").mix).toBe(false);
    expect(passwordRules("1234567890123").mix).toBe(false);
    expect(passwordRules("пароль-2026-год").mix).toBe(true);
  });
});

describe("the strength of a password", () => {
  it("is empty, weak, fair or strong", () => {
    expect(strengthOf("")).toBe(0);
    expect(strengthOf("summer2026")).toBe(1);
    expect(strengthOf("only-letters-here")).toBe(1);
    expect(strengthOf("summer-2026-x")).toBe(2);
    expect(strengthOf("harbor-lamp-42-silent")).toBe(3);
  });
});

describe("when the vault can be created", () => {
  it("only when the rules hold and both fields match", () => {
    const valid = "harbor-lamp-42-silent";
    expect(canCreate(valid, valid)).toBe(true);
    expect(canCreate(valid, `${valid}1`)).toBe(false);
    expect(canCreate("summer2026", "summer2026")).toBe(false);
    expect(canCreate("", "")).toBe(false);
  });
});
