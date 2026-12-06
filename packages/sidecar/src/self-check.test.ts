import { describe, expect, it } from "vitest";
import { selfCheck } from "./self-check.ts";

// Z04 (ADR 0112): `--sidecar-self-test` of an installed application asks whether the browser library and the
// plugin loader are where this sidecar finds them.
describe("self.check", () => {
  it("names the playwright-core version and finds the loader", async () => {
    expect(await selfCheck()).toEqual({ playwright: "1.65.0", loader: true });
  });

  it("reports what is missing", async () => {
    const missing = async () => {
      throw new Error("Cannot find package 'playwright-core'");
    };
    expect(await selfCheck({ boot: "/nowhere/boot.mjs", load: missing })).toEqual({
      playwright: null,
      loader: false,
    });
  });
});
