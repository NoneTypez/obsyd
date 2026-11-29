import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

describe("the run card of the real core (RN04)", () => {
  it("maps every call to its command with the same arguments", async () => {
    const calls: { command: string; args: unknown }[] = [];
    mockIPC((command, args) => {
      calls.push({ command, args });
      return null;
    });
    const core = createTauriCore().runs;
    await core.detail("r1");
    await core.log("r1", {});
    await core.log("r1", { before: 40 });
    await core.log("r1", { after: 52 });
    await core.stop("r1");
    await core.retryFailed("r1");
    await core.followUp("r1", "rest", 18);
    await core.going();
    await core.setNoticeLanguage?.("ru");
    expect(calls).toEqual([
      { command: "run_detail", args: { runId: "r1" } },
      { command: "run_log", args: { request: { runId: "r1", before: null, after: null } } },
      { command: "run_log", args: { request: { runId: "r1", before: 40, after: null } } },
      { command: "run_log", args: { request: { runId: "r1", before: null, after: 52 } } },
      { command: "stop_run", args: { runId: "r1" } },
      { command: "retry_failed_items", args: { runId: "r1" } },
      { command: "follow_up_run", args: { followUp: { runId: "r1", which: "rest", typed: 18 } } },
      { command: "going_runs", args: {} },
      { command: "set_notice_language", args: { lang: "ru" } },
    ]);
  });
});
