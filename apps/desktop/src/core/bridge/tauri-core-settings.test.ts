import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

describe("the settings of the real core (S01)", () => {
  it("reads and keeps the language and reads the version", async () => {
    const calls: { command: string; args: unknown }[] = [];
    mockIPC((command, args) => {
      calls.push({ command, args });
      if (command === "get_language") return "ru";
      if (command === "core_info") return { name: "OBSYD", version: "0.1.0" };
      return null;
    });
    const core = createTauriCore().settings;
    expect(await core.language()).toBe("ru");
    await core.setLanguage("en");
    expect(await core.about()).toEqual({ version: "0.1.0" });
    expect(calls).toEqual([
      { command: "get_language", args: {} },
      { command: "set_language", args: { language: "en" } },
      { command: "core_info", args: {} },
    ]);
  });
});
