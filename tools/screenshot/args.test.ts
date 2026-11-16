import { describe, expect, it } from "vitest";
import { parseArgs } from "./args.ts";

describe("parseArgs", () => {
  it("reads screen, state and language", () => {
    expect(parseArgs(["welcome", "--state", "normal", "--lang", "ru"])).toEqual({
      screen: "welcome",
      state: "normal",
      params: {},
      langs: ["ru"],
      size: { width: 1440, height: 900 },
    });
  });

  it("takes both languages by default and for --lang both", () => {
    expect(parseArgs(["welcome", "--state", "normal"]).langs).toEqual(["en", "ru"]);
    expect(parseArgs(["welcome", "--state", "normal", "--lang", "both"]).langs).toEqual([
      "en",
      "ru",
    ]);
  });

  it("reads --size as width and height", () => {
    expect(parseArgs(["welcome", "--state", "normal", "--size", "1200x800"]).size).toEqual({
      width: 1200,
      height: 800,
    });
  });

  it("collects the reference URL parameters", () => {
    const args = parseArgs([
      "wallets",
      "--state",
      "normal",
      "--overlay",
      "wallet-panel",
      "--tab",
      "history",
    ]);
    expect(args.params).toEqual({ overlay: "wallet-panel", tab: "history" });
  });

  it("accepts a state name instead of screen and state", () => {
    expect(parseArgs(["--name", "welcome__normal", "--lang", "en"])).toMatchObject({
      name: "welcome__normal",
      langs: ["en"],
    });
  });

  it.each([
    [["welcome"], /--state/],
    [[], /screen/],
    [["welcome", "--state", "normal", "--lang", "de"], /--lang/],
    [["welcome", "--state", "normal", "--size", "big"], /--size/],
    [["welcome", "--state", "normal", "--bogus", "x"], /unknown option --bogus/],
    [["welcome", "--state"], /--state needs a value/],
  ])("rejects %j", (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(message);
  });
});
