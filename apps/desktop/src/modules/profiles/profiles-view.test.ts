import { describe, expect, it } from "vitest";
import type { ProfileRow } from "../../core/profiles-service";
import { filterProfiles, initials, progressKey } from "./profiles-view";

const profile = (over: Partial<ProfileRow>): ProfileRow => ({
  id: "p",
  name: "Farm 014",
  groupId: null,
  chains: [],
  walletIds: [],
  proxy: "none",
  usd: null,
  tasks: { done: 0, total: 0 },
  ...over,
});

describe("the profile list in the window (P01)", () => {
  const rows = [
    profile({ id: "a", name: "Farm 014", groupId: "main" }),
    profile({ id: "b", name: "Farm 051" }),
    profile({ id: "c", name: "Cold storage", groupId: "cold" }),
  ];
  const ids = (list: ProfileRow[]) => list.map((p) => p.id);

  it("keeps every profile, one group or the profiles without a group", () => {
    expect(ids(filterProfiles(rows, { group: "all", query: "" }))).toEqual(["a", "b", "c"]);
    expect(ids(filterProfiles(rows, { group: "main", query: "" }))).toEqual(["a"]);
    expect(ids(filterProfiles(rows, { group: "none", query: "" }))).toEqual(["b"]);
    expect(ids(filterProfiles(rows, { group: "hunt", query: "" }))).toEqual([]);
  });

  it("searches the name, whatever the case, inside the chosen group", () => {
    expect(ids(filterProfiles(rows, { group: "all", query: "FARM" }))).toEqual(["a", "b"]);
    expect(ids(filterProfiles(rows, { group: "none", query: "014" }))).toEqual([]);
    expect(ids(filterProfiles(rows, { group: "all", query: "  " }))).toEqual(["a", "b", "c"]);
  });

  it("makes the avatar letters as the reference does", () => {
    expect(initials("Farm 014")).toBe("F14");
    expect(initials("Farm 7")).toBe("F7");
    expect(initials("Nebula Layer-2 retroactive claim profile, first wave, EU region")).toBe("N2");
    expect(initials("Cold storage — long-term holdings (do not use for runs)")).toBe("CS");
    expect(initials("основной профиль")).toBe("ОП");
  });

  it("orders by the share of tasks done; a profile without tasks goes last", () => {
    expect(progressKey(profile({ tasks: { done: 9, total: 18 } }))).toBe(0.5);
    expect(progressKey(profile({ tasks: { done: 0, total: 0 } }))).toBeNull();
  });
});
