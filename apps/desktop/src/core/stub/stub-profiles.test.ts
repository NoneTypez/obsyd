import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { createStubProfiles, profilesPreset } from "./stub-profiles";

const service = (query: string) => createStubProfiles(parseDevParams(query));
const preset = (query: string) => profilesPreset(parseDevParams(query));
const settled = (promise: Promise<unknown>) =>
  Promise.race([
    promise.then(
      () => true,
      () => true,
    ),
    new Promise((r) => setTimeout(() => r(false), 20)),
  ]);

describe("the stub profiles (P01)", () => {
  it.each([
    ["normal", 8],
    ["offline", 8],
    ["selected", 8],
    ["group-empty", 8],
    ["long", 3],
    ["many", 520],
    ["empty", 0],
  ])("lists the demo profiles of the %s state", async (state, count) => {
    expect(await service(`?screen=profiles&state=${state}`).list()).toHaveLength(count);
  });

  it("counts the groups as the reference panel does, also while the list loads or fails", async () => {
    for (const state of ["loading", "error"]) {
      expect((await service(`?screen=profiles&state=${state}`).groups()).total).toBe(52);
    }
    const full = await service("?screen=profiles&state=normal").groups();
    expect(full.groups.map((g) => g.count)).toEqual([20, 14, 10, 0]);
    expect([full.ungrouped, full.total]).toEqual([8, 52]);
    const empty = await service("?screen=profiles&state=empty").groups();
    expect(empty.groups.map((g) => g.count)).toEqual([0, 0, 0, 0]);
    expect([empty.ungrouped, empty.total]).toEqual([0, 0]);
  });

  it("never answers in the loading state and refuses in the error state", async () => {
    expect(await settled(service("?screen=profiles&state=loading").list())).toBe(false);
    await expect(service("?screen=profiles&state=error").list()).rejects.toBe("Storage");
  });

  it("creates, renames and deletes a group; its profiles stay without a group", async () => {
    const profiles = service("?screen=profiles&state=normal");
    const id = await profiles.createGroup("  Spare  ");
    expect((await profiles.groups()).groups.at(-1)).toEqual({ id, name: "Spare", count: 0 });
    await expect(profiles.createGroup("Spare")).rejects.toBe("NameTaken");
    await expect(profiles.createGroup(" ")).rejects.toBe("NameEmpty");
    await profiles.renameGroup("main", "Main");
    await profiles.deleteGroup("main");
    const after = await profiles.groups();
    expect(after.groups.map((g) => g.name)).toEqual([
      "Second batch",
      "Late airdrops",
      "Cold storage",
      "Spare",
    ]);
    const rows = await profiles.list();
    expect(rows).toHaveLength(8);
    expect(rows.find((p) => p.id === "farm014")?.groupId).toBeNull();
    await expect(profiles.deleteGroup("main")).rejects.toBe("NotFound");
  });
});

describe("the reference states of the profiles screen", () => {
  it("shows every profile, no selection and the default order elsewhere", () => {
    expect(preset("?screen=profiles&state=normal")).toEqual({ group: "all", selected: [] });
    expect(preset("?screen=wallets&state=normal")).toBeUndefined();
  });

  it("opens the empty Cold storage group in the group-empty state", () => {
    expect(preset("?screen=profiles&state=group-empty")?.group).toBe("cold");
  });

  it("selects the first three rows of the shown order", () => {
    expect(preset("?screen=profiles&state=selected")?.selected).toEqual([
      "farm014",
      "farm007",
      "farm022",
    ]);
    expect(preset("?screen=profiles&state=selected&sort=desc&by=progress")).toEqual({
      group: "all",
      selected: ["farm007", "farm009", "farm014"],
      sort: { id: "progress", desc: true },
    });
  });

  it("sorts by the column the reference names", () => {
    expect(preset("?screen=profiles&state=normal&sort=asc&by=name")?.sort).toEqual({
      id: "name",
      desc: false,
    });
    expect(preset("?screen=profiles&state=many&sort=asc&by=usd")?.sort).toEqual({
      id: "value",
      desc: false,
    });
  });
});

describe("the menu, transfer and export states of the reference (P06)", () => {
  const SEL = "sel=farm014%2Cfarm007%2Cfarm022";

  it("holds the menu of a row open, alone or for the selection it belongs to, with a submenu", () => {
    expect(preset("?screen=profiles&state=normal&overlay=row-menu&target=farm014")?.menu).toEqual({
      target: "farm014",
      ids: ["farm014"],
    });
    const multi = preset(
      `?screen=profiles&state=selected&overlay=row-menu&target=farm007&${SEL}&sub=deposit`,
    );
    expect(multi?.selected).toEqual(["farm014", "farm007", "farm022"]);
    expect(multi?.menu).toEqual({
      target: "farm007",
      sub: "deposit",
      ids: ["farm014", "farm007", "farm022"],
    });
  });

  it("opens the transfer dialog over the wallets of the selected profiles", () => {
    const query = `?screen=profiles&state=selected&overlay=transfer&ex=binance&${SEL}&src=profiles&dir=deposit&tok=USDC&amt=25%25`;
    const transfer = preset(query)?.transfer;
    expect(transfer).toMatchObject({
      direction: "deposit",
      exchange: "binance",
      start: { token: "USDC", amount: "25%" },
    });
    expect(transfer?.walletIds).toHaveLength(9);
    expect(transfer?.walletIds[0]).toBe("farm014:evm");
  });

  it("opens the export of the profiles at the step of the reference, narrowed to the selection", () => {
    const plain = preset("?screen=profiles&state=normal&overlay=profile-export")?.export;
    expect(plain).toMatchObject({ start: { sets: ["profiles"] }, submit: false });
    expect(plain?.scope).toBeUndefined();
    const chosen = preset(`?screen=profiles&state=selected&overlay=profile-export&${SEL}`)?.export;
    expect(chosen?.scope).toEqual({ set: "profiles", ids: ["farm014", "farm007", "farm022"] });
    expect(
      preset("?screen=profiles&state=normal&overlay=profile-export-done-keys")?.export,
    ).toMatchObject({
      start: { secrets: true },
      submit: true,
    });
  });
});
