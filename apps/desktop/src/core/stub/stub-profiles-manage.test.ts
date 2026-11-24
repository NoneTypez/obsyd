import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { createStubProfiles, profilesPreset } from "./stub-profiles";

const service = (query: string) => createStubProfiles(parseDevParams(query));
const preset = (query: string) => profilesPreset(parseDevParams(query));
const SELECTED = ["farm014", "farm007", "farm022"];

describe("creating, moving and deleting stub profiles (P02)", () => {
  it("creates a profile in a group and counts it there", async () => {
    const profiles = service("?screen=profiles&state=normal");
    const id = await profiles.create({ name: "  Farm 060 ", groupId: "cold", notes: "" });
    const made = (await profiles.list()).find((row) => row.id === id);
    expect(made).toMatchObject({ name: "Farm 060", groupId: "cold", chains: [], usd: null });
    const counts = await profiles.groups();
    expect([counts.groups.at(-1)?.count, counts.total]).toEqual([1, 53]);
    await expect(profiles.create({ name: " ", notes: "" })).rejects.toBe("NameEmpty");
    await expect(profiles.create({ name: "X", groupId: "gone", notes: "" })).rejects.toBe(
      "NotFound",
    );
  });

  it("moves profiles between groups and to none, counting both sides", async () => {
    const profiles = service("?screen=profiles&state=selected");
    await profiles.move(SELECTED, "cold");
    let counts = await profiles.groups();
    expect(counts.groups.map((g) => g.count)).toEqual([18, 13, 10, 3]);
    await profiles.move(["farm014"], null);
    counts = await profiles.groups();
    expect([counts.groups.at(-1)?.count, counts.ungrouped]).toEqual([2, 9]);
    const rows = await profiles.list();
    expect(rows.find((row) => row.id === "farm014")?.groupId).toBeNull();
    await expect(profiles.move(["farm014"], "gone")).rejects.toBe("NotFound");
    await expect(profiles.move(["nobody"], null)).rejects.toBe("NotFound");
  });

  it("sums what a deletion takes as the reference does and deletes the profiles", async () => {
    const profiles = service("?screen=profiles&state=selected");
    expect(await profiles.deletion(SELECTED)).toEqual({
      profiles: 3,
      wallets: 9,
      accounts: 12,
      passwords: 8,
      tokens: 4,
    });
    await profiles.remove(SELECTED);
    const rows = await profiles.list();
    expect(rows.map((row) => row.id)).not.toContain("farm014");
    expect(rows).toHaveLength(5);
    const counts = await profiles.groups();
    expect([counts.groups[0]?.count, counts.groups[1]?.count, counts.total]).toEqual([18, 13, 49]);
    await expect(profiles.remove(["farm014"])).rejects.toBe("NotFound");
  });

  it("gives a deleted group's profiles to no group", async () => {
    const profiles = service("?screen=profiles&state=normal");
    await profiles.deleteGroup("main");
    expect((await profiles.groups()).ungrouped).toBe(28);
  });
});

describe("the reference dialogs of the profiles screen (P02)", () => {
  it.each([
    ["normal", "profile-new"],
    ["normal", "profile-new-error"],
    ["normal", "group-new"],
    ["selected", "move"],
    ["selected", "delete-many"],
  ])("opens %s with the %s overlay", (state, overlay) => {
    expect(preset(`?screen=profiles&state=${state}&overlay=${overlay}`)?.overlay).toBe(overlay);
  });

  it("opens the group dialogs on the group the reference names", () => {
    for (const overlay of ["group-menu", "group-rename", "group-delete"]) {
      const opened = preset(`?screen=profiles&state=normal&overlay=${overlay}&group=main`);
      expect([opened?.group, opened?.overlay]).toEqual(["main", overlay]);
    }
  });

  it("opens no dialog without an overlay of its own", () => {
    expect(preset("?screen=profiles&state=normal")?.overlay).toBeUndefined();
    expect(preset("?screen=profiles&state=normal&overlay=profile-export")?.overlay).toBeUndefined();
  });
});
