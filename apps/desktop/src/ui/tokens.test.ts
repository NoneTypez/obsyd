import { afterEach, describe, expect, it } from "vitest";
import { readTokenMs, readTokenPx } from "./tokens";

afterEach(() => {
  document.documentElement.style.removeProperty("--dur-delay");
  document.documentElement.style.removeProperty("--space-3");
});

describe("readTokenMs", () => {
  it("reads a millisecond token from the document", () => {
    document.documentElement.style.setProperty("--dur-delay", "280ms");
    expect(readTokenMs("--dur-delay")).toBe(280);
  });

  it("converts seconds to milliseconds", () => {
    document.documentElement.style.setProperty("--dur-delay", "0.5s");
    expect(readTokenMs("--dur-delay")).toBe(500);
  });

  it("fails loudly for a token that is missing or is not a time", () => {
    document.documentElement.style.removeProperty("--dur-delay");
    expect(() => readTokenMs("--dur-delay")).toThrow(/--dur-delay/);
    document.documentElement.style.setProperty("--dur-delay", "12px");
    expect(() => readTokenMs("--dur-delay")).toThrow(/time/);
  });
});

describe("readTokenPx", () => {
  it("reads a pixel token as a number", () => {
    document.documentElement.style.setProperty("--space-3", "12px");
    expect(readTokenPx("--space-3")).toBe(12);
  });

  it("fails loudly for a token that is not a length in pixels", () => {
    document.documentElement.style.setProperty("--space-3", "2em");
    expect(() => readTokenPx("--space-3")).toThrow(/pixels/);
  });
});
