import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

describe("the dashboard layout of the real core (B02)", () => {
  it("reads, saves and resets the layout through the core's commands", async () => {
    const calls: { command: string; args: unknown }[] = [];
    const item = { id: "balance", x: 0, y: 0, w: 6, h: 3 };
    mockIPC((command, args) => {
      calls.push({ command, args });
      return command === "dashboard_layout" ? [item] : null;
    });
    const core = createTauriCore().dashboard;
    expect(await core.layout()).toEqual([item]);
    await core.saveLayout([item]);
    await core.resetLayout();
    expect(calls).toEqual([
      { command: "dashboard_layout", args: {} },
      { command: "save_dashboard_layout", args: { items: [item] } },
      { command: "reset_dashboard_layout", args: {} },
    ]);
  });

  it("reads the overview through the core's command (B03)", async () => {
    const overview = {
      wallets: 0,
      unpriced: 0,
      top: [],
      setup: { profile: false, keys: false, sources: false, backup: false },
    };
    mockIPC((command) => (command === "dashboard_overview" ? overview : null));
    expect(await createTauriCore().dashboard.overview()).toEqual(overview);
  });

  it("passes the core's refusal on", async () => {
    mockIPC(() => {
      throw { kind: "Refused", reason: "Overlap" };
    });
    await expect(createTauriCore().dashboard.saveLayout([])).rejects.toEqual({
      kind: "Refused",
      reason: "Overlap",
    });
  });
});
