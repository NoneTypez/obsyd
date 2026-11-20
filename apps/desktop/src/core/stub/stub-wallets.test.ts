import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { createStubWallets, walletsPreset } from "./stub-wallets";

const service = (query: string) => createStubWallets(parseDevParams(query));
const preset = (query: string) => walletsPreset(parseDevParams(query));
const settled = (promise: Promise<unknown>) =>
  Promise.race([
    promise.then(
      () => true,
      () => true,
    ),
    new Promise((r) => setTimeout(() => r(false), 20)),
  ]);

describe("the stub wallets (W01)", () => {
  it.each([
    ["normal", 14],
    ["offline", 14],
    ["selected", 14],
    ["pool", 14],
    ["long", 3],
    ["many", 1200],
    ["empty", 0],
  ])("lists the demo wallets of the %s state", async (state, count) => {
    expect(await service(`?screen=wallets&state=${state}`).list()).toHaveLength(count);
  });

  it("never answers in the loading state", async () => {
    expect(await settled(service("?screen=wallets&state=loading").list())).toBe(false);
  });

  it("refuses to read in the error state", async () => {
    await expect(service("?screen=wallets&state=error").list()).rejects.toBe("Storage");
  });

  it("refreshes every wallet and keeps the list", async () => {
    const wallets = service("?screen=wallets&state=normal");
    expect(await wallets.refresh()).toEqual({ written: 14, failed: [] });
    expect(await wallets.list()).toHaveLength(14);
  });
});

describe("the reference states of the wallets screen", () => {
  it("shows every wallet, no selection and the default order elsewhere", () => {
    expect(preset("?screen=wallets&state=normal")).toEqual({ owner: "all", selected: [] });
    expect(preset("?screen=dashboard&state=normal")).toBeUndefined();
  });

  it("selects the three most valuable rows, of the pool in the pool state", () => {
    expect(preset("?screen=wallets&state=selected")).toEqual({
      owner: "all",
      selected: ["w0", "w1", "w2"],
    });
    expect(preset("?screen=wallets&state=pool")).toEqual({
      owner: "pool",
      selected: ["w8", "w9", "w10"],
    });
  });

  it("sorts by the column the reference names", () => {
    expect(preset("?screen=wallets&state=normal&sort=asc&by=label")?.sort).toEqual({
      id: "label",
      desc: false,
    });
    expect(preset("?screen=wallets&state=many&sort=desc&by=upd")?.sort).toEqual({
      id: "updated",
      desc: true,
    });
    expect(preset("?screen=wallets&state=many&sort=desc&by=usd")?.sort).toEqual({
      id: "value",
      desc: true,
    });
  });
});
