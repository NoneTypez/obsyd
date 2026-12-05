import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { createStubCore } from "./stub-core";
import { createStubDashboard } from "./stub-dashboard";

describe("the stub dashboard layout", () => {
  it("keeps nothing at first, then the saved layout until a reset", async () => {
    const stub = createStubDashboard(parseDevParams(""));
    expect(await stub.layout()).toBeNull();
    const items = [{ id: "balance", x: 0, y: 0, w: 8, h: 3 }];
    await stub.saveLayout(items);
    items[0] = { id: "top", x: 0, y: 0, w: 3, h: 3 };
    expect(await stub.layout()).toEqual([{ id: "balance", x: 0, y: 0, w: 8, h: 3 }]);
    await stub.resetLayout();
    expect(await stub.layout()).toBeNull();
  });

  it("keeps the layout in the given storage, so a reload of the page reads it again (B05)", async () => {
    const storage = new Map<string, string>();
    const session = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    };
    const items = [{ id: "balance", x: 0, y: 0, w: 8, h: 3 }];
    await createStubDashboard(parseDevParams(""), session).saveLayout(items);
    const reloaded = createStubDashboard(parseDevParams("?screen=dashboard"), session);
    expect(await reloaded.layout()).toEqual(items);
    await reloaded.resetLayout();
    expect(await createStubDashboard(parseDevParams(""), session).layout()).toBeNull();
  });

  it("starts the edit-empty state of the reference on an empty layout (B05)", async () => {
    const stub = createStubDashboard(parseDevParams("?screen=dashboard&state=edit-empty"));
    expect(await stub.layout()).toEqual([]);
    expect(
      await createStubDashboard(parseDevParams("?screen=dashboard&state=edit")).layout(),
    ).toBeNull();
  });

  it("serves the overview of the reference state of the dashboard (B03)", async () => {
    const overview = (state: string) =>
      createStubCore(`?screen=dashboard&state=${state}`).dashboard.overview();
    expect((await overview("normal")).top).toHaveLength(8);
    expect((await overview("long")).top[0]?.label).toMatch(/^Arbitrum One/);
    expect((await overview("many")).top).toHaveLength(50);
    expect((await overview("empty")).wallets).toBe(0);
    expect((await overview("error")).top).toHaveLength(8);
    const loading = overview("loading").then(() => "answered");
    const waited = new Promise((resolve) => setTimeout(() => resolve("waiting"), 20));
    expect(await Promise.race([loading, waited])).toBe("waiting");
    expect((await createStubCore("?screen=wallets").dashboard.overview()).wallets).toBe(112);
  });
});
