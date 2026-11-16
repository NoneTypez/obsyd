import { describe, expect, it } from "vitest";
import { cls } from "./cls";

describe("cls", () => {
  it("joins the class names that are there", () => {
    expect(cls("a", "b")).toBe("a b");
  });

  it("skips undefined, empty and false", () => {
    expect(cls("a", undefined, "", false, "b")).toBe("a b");
    expect(cls(undefined)).toBe("");
  });
});
