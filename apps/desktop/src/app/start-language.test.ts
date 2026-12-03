import { describe, expect, it } from "vitest";
import { createStubSettings } from "../core/stub/stub-settings";
import { startLanguage } from "./start-language";

const settings = (language: () => Promise<"en" | "ru">) => ({
  ...createStubSettings("en"),
  language,
});

describe("the language the window starts in (S01)", () => {
  it("is the one the core keeps", async () => {
    expect(await startLanguage({ settings: settings(async () => "ru") })).toBe("ru");
  });

  it("is the reference's in the stub core", async () => {
    const dev = {
      screen: "settings",
      state: "normal",
      overlay: undefined,
      lang: "ru" as const,
      extra: {},
    };
    expect(await startLanguage({ dev, settings: settings(async () => "en") })).toBe("ru");
  });

  it("is English without a core or when the core does not answer", async () => {
    expect(await startLanguage({})).toBe("en");
    expect(await startLanguage({ settings: settings(() => Promise.reject(new Error())) })).toBe(
      "en",
    );
  });
});
