import { describe, expect, it } from "vitest";
import { createStubSettings } from "./stub-settings";

describe("the stub settings (S01)", () => {
  it("starts in the language of the reference and keeps a new one in memory", async () => {
    const settings = createStubSettings("ru");
    expect(await settings.language()).toBe("ru");
    await settings.setLanguage("en");
    expect(await settings.language()).toBe("en");
  });

  it("starts in English and gives the reference's version", async () => {
    const settings = createStubSettings(undefined);
    expect(await settings.language()).toBe("en");
    expect(await settings.about()).toEqual({ version: "0.1.0" });
  });
});
