import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

describe("the journal of the real core (L01)", () => {
  it("maps every call to its command with the same arguments", async () => {
    const calls: { command: string; args: unknown }[] = [];
    mockIPC((command, args) => {
      calls.push({ command, args });
      return null;
    });
    const core = createTauriCore().log;
    const query = {
      run: "r1",
      level: "error",
      step: null,
      oldestFirst: false,
      before: 40,
    } as const;
    await core.events(query);
    await core.counts(null);
    await core.filters();
    await core.audit(12);
    await core.markSeen(52);
    expect(calls).toEqual([
      { command: "log_events", args: { query } },
      { command: "log_counts", args: { run: null } },
      { command: "log_filters", args: {} },
      { command: "audit_log", args: { request: { before: 12 } } },
      { command: "mark_log_seen", args: { seq: 52 } },
    ]);
  });

  it("tells its listeners when the place seen moved", async () => {
    mockIPC(() => null, { shouldMockEvents: true });
    const core = createTauriCore().log;
    const heard = vi.fn();
    const stop = core.onChange(heard);
    await core.markSeen(3);
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    await core.markSeen(4);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
