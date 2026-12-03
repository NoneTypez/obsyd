import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { createStubSettings, settingsPreset } from "./stub-settings";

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

describe("the security tab's reference states (S04)", () => {
  const dialogOf = (overlay: string) =>
    settingsPreset(parseDevParams(`?screen=settings&state=normal&tab=security&overlay=${overlay}`))
      ?.dialog;

  it("opens each dialog of the reference in its step", () => {
    const typed = (current: string, next: string) => ({ current, next });
    expect(dialogOf("st-password")).toEqual({
      kind: "security",
      step: "password",
      typed: typed("", "harbor-lamp-4821"),
    });
    expect(dialogOf("st-password-error")).toMatchObject({
      step: "password-error",
      typed: typed("harbor-lamp-4820", "harbor-lamp-4821"),
    });
    expect(dialogOf("st-key")).toMatchObject({ step: "key", typed: typed("", "") });
    expect(dialogOf("st-key-error")).toMatchObject({
      step: "key-error",
      typed: typed("harbor-lamp-4820", ""),
    });
    expect(dialogOf("st-key-shown")).toMatchObject({
      step: "key-shown",
      key: "OBSYD-4NHB-R2XQ-9WDC-T7KM-E5VZ-PJ3A-8GYF",
    });
  });

  it("opens nothing on the bare tab", () => {
    expect(
      settingsPreset(parseDevParams("?screen=settings&state=normal&tab=security"))?.dialog,
    ).toBeUndefined();
  });
});
