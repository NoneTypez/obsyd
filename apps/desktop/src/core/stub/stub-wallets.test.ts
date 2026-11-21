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

describe("the stub wallet panel (W02)", () => {
  const panel = (overlay: string) =>
    service(`?screen=wallets&state=normal&overlay=${overlay}`).panel("w0");

  it("gives the demo tokens and history of the reference", async () => {
    const read = await service("?screen=wallets&state=normal").panel("w0");
    expect([read.tokens.length, read.history.length]).toEqual([4, 6]);
  });

  it("never answers while loading, refuses in the error state, has no history when empty", async () => {
    expect(await settled(panel("wallet-panel-loading"))).toBe(false);
    await expect(panel("wallet-panel-error")).rejects.toBe("Storage");
    const empty = await panel("wallet-panel-empty");
    expect([empty.tokens.length, empty.history]).toEqual([4, []]);
  });

  it("refreshes one wallet without an error", async () => {
    await expect(service("?screen=wallets&state=normal").refreshWallet("w0")).resolves.toBe(
      undefined,
    );
  });

  it.each([
    ["wallet-panel", "", "tokens"],
    ["wallet-panel", "&tab=history", "history"],
    ["wallet-panel-loading", "", "tokens"],
    ["wallet-panel-error", "", "tokens"],
    ["wallet-panel-empty", "", "history"],
  ])("opens the panel of the first wallet for %s%s on %s", (overlay, tab, shown) => {
    expect(preset(`?screen=wallets&state=normal&overlay=${overlay}${tab}`)?.panel).toEqual({
      walletId: "w0",
      tab: shown,
    });
  });

  it("opens no panel without its overlay", () => {
    expect(preset("?screen=wallets&state=normal")?.panel).toBeUndefined();
  });
});

describe("the stub wallet generation (W03)", () => {
  it("offers the six networks of the reference", async () => {
    expect(await service("?screen=wallets&state=normal").networks()).toEqual([
      "evm",
      "bitcoin",
      "solana",
      "cosmos",
      "ton",
      "sui",
    ]);
  });

  it("makes the batch, reporting progress to the total", async () => {
    const wallets = service("?screen=wallets&state=normal");
    const seen: [number, number][] = [];
    wallets.onGenerateProgress((done, total) => seen.push([done, total]));
    const report = await wallets.generate({ chains: ["evm", "ton"], count: 10 });
    expect(report.created).toEqual([
      { chain: "evm", count: 10 },
      { chain: "ton", count: 10 },
    ]);
    expect(seen.at(-1)).toEqual([20, 20]);
  });

  it("stands at 38 of 60 in the progress state until cancelled", async () => {
    const wallets = service("?screen=wallets&state=normal&overlay=gen-progress");
    const seen: [number, number][] = [];
    wallets.onGenerateProgress((done, total) => seen.push([done, total]));
    const running = wallets.generate({ chains: ["evm"], count: 60 });
    expect(await settled(running)).toBe(false);
    expect(seen).toEqual([[38, 60]]);
    await wallets.cancelGenerate();
    await expect(running).rejects.toBe("Cancelled");
  });

  it.each([
    ["gen-config", "config"],
    ["gen-preview", "preview"],
    ["gen-progress", "progress"],
    ["gen-done", "progress"],
  ])("opens the dialog of %s at its %s step", (overlay, step) => {
    expect(preset(`?screen=wallets&state=normal&overlay=${overlay}`)?.generate).toBe(step);
  });
});

describe("the export states of the wallets screen (W08)", () => {
  it("opens the export at its step with the wallets ticked and the typed word", () => {
    expect(preset("?screen=wallets&state=normal")?.export).toBeUndefined();
    const ready = preset("?screen=wallets&state=normal&overlay=export-keys-ready")?.export;
    expect(ready?.start).toMatchObject({ sets: ["wallets"], focus: "wallets", secrets: true });
    expect(ready?.start.word).toBe("EXPORT");
    expect(ready?.submit).toBe(false);
    expect(preset("?screen=wallets&state=normal&overlay=export-done")?.export?.submit).toBe(true);
  });

  it("narrows to the rows the reference selects", () => {
    const scoped = preset("?screen=wallets&state=selected&overlay=export&sel=w0,w1,w2")?.export;
    expect(scoped?.scope).toEqual({ set: "wallets", ids: ["w0", "w1", "w2"] });
  });
});
