import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { createTauriCore } from "./tauri-core";

afterEach(() => {
  clearMocks();
  delete window.__TAURI_INTERNALS__;
});

describe("creating, moving and deleting profiles in the real core (P02)", () => {
  it("sends the request and the ids to their commands", async () => {
    const summary = { profiles: 2, wallets: 3, accounts: 4, passwords: 2, tokens: 1 };
    const calls: { command: string; args: unknown }[] = [];
    mockIPC((command, args) => {
      calls.push({ command, args });
      if (command === "create_profile") return "p9";
      return command === "profile_deletion" ? summary : null;
    });
    const profiles = createTauriCore().profiles;
    const request = { name: "Farm 060", groupId: "g1", notes: "" };
    expect(await profiles.create(request)).toBe("p9");
    await profiles.move(["p1", "p2"], "g1");
    await profiles.move(["p1"], null);
    expect(await profiles.deletion(["p1", "p2"])).toEqual(summary);
    await profiles.remove(["p1", "p2"]);
    expect(calls).toEqual([
      { command: "create_profile", args: { request } },
      { command: "move_profiles", args: { request: { profileIds: ["p1", "p2"], groupId: "g1" } } },
      { command: "move_profiles", args: { request: { profileIds: ["p1"], groupId: null } } },
      { command: "profile_deletion", args: { profileIds: ["p1", "p2"] } },
      { command: "delete_profiles", args: { profileIds: ["p1", "p2"] } },
    ]);
  });

  it("refuses with the error name of the core", async () => {
    mockIPC(() => {
      throw "InActiveRun";
    });
    await expect(createTauriCore().profiles.remove(["p1"])).rejects.toBe("InActiveRun");
  });
});

describe("the projects in the real core (J01)", () => {
  it("sends the project and the ids to their commands", async () => {
    const calls: { command: string; args: unknown }[] = [];
    mockIPC((command, args) => {
      calls.push({ command, args });
      if (command === "list_projects") return [];
      return command === "create_project" ? "pj1" : null;
    });
    const projects = createTauriCore().projects;
    const project = {
      name: "Nebula L2",
      description: "",
      chains: ["evm" as const],
      status: "new" as const,
    };
    expect(await projects.list()).toEqual([]);
    expect(await projects.create(project)).toBe("pj1");
    await projects.update("pj1", project);
    await projects.remove("pj1");
    expect(calls).toEqual([
      { command: "list_projects", args: {} },
      { command: "create_project", args: { project } },
      { command: "update_project", args: { id: "pj1", project } },
      { command: "delete_project", args: { id: "pj1" } },
    ]);
  });
});
