import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { DEMO_INSTALL } from "./plugins-demo";
import { createStubPlugins, pluginsPreset } from "./stub-plugins";

const dev = (query: string) => parseDevParams(`?screen=plugins&${query}`);
const pending = async (promise: Promise<unknown>) =>
  Promise.race([promise.then(() => "answered"), Promise.resolve("pending")]);

describe("the stand-in plugins (PL04)", () => {
  it("opens each reference state of the list", () => {
    expect(pluginsPreset(dev("state=normal"))).toEqual({ tab: "plugins", filter: "all" });
    expect(pluginsPreset(dev("state=normal&group=off"))?.filter).toBe("off");
    expect(pluginsPreset(dev("state=empty&tab=adapters"))?.tab).toBe("adapters");
    expect(pluginsPreset(dev("state=normal&overlay=plugin-menu&target=mint"))).toMatchObject({
      menu: "mint",
    });
    expect(pluginsPreset(dev("state=normal&overlay=plugin-off&target=mint"))?.off).toBe("mint");
    expect(pluginsPreset(dev("state=normal&overlay=plugin-delete&target=mint"))?.remove).toBe(
      "mint",
    );
    expect(pluginsPreset(dev("state=normal&overlay=plugin-enabled&target=probe"))?.enabled).toBe(
      "probe",
    );
    expect(pluginsPreset(dev("tab=adapters&state=normal&overlay=adapter-off"))?.off).toBe(
      "acme-ex",
    );
    expect(pluginsPreset(dev("tab=adapters&state=normal&overlay=adapter-menu"))?.menu).toBe(
      "acme-ex",
    );
    expect(pluginsPreset(dev("state=normal&overlay=plugin-install"))?.install).toEqual({
      kind: "plugin",
      start: "pick",
      expected: "",
    });
    expect(
      pluginsPreset(dev("tab=adapters&state=normal&overlay=adapter-install-confirm"))?.install,
    ).toEqual({ kind: "adapter", start: "confirm", expected: DEMO_INSTALL.adapter.package.hash });
    expect(
      pluginsPreset(dev("state=normal&overlay=plugin-install-mismatch"))?.install?.expected,
    ).toBe(DEMO_INSTALL.expected);
    expect(pluginsPreset(dev("state=normal&overlay=plugin-installed"))?.installed).toBe("recap");
    expect(
      pluginsPreset(dev("tab=adapters&state=normal&overlay=adapter-installed"))?.installed,
    ).toBe("zenith-ex");
    expect(pluginsPreset(parseDevParams("?screen=projects&state=normal"))).toBeUndefined();
  });

  it("serves both kinds in the list, nothing when empty, never while loading and refuses in error", async () => {
    const rows = await createStubPlugins(dev("state=normal")).list();
    expect(rows.filter((row) => row.kind === "task")).toHaveLength(10);
    expect(rows.filter((row) => row.kind === "adapter")).toHaveLength(1);
    expect(await createStubPlugins(dev("state=empty")).list()).toEqual([]);
    await expect(createStubPlugins(dev("state=error")).list()).rejects.toBe("Storage");
    expect(await pending(createStubPlugins(dev("state=loading")).list())).toBe("pending");
  });

  it("walks the wizard of each reference step", async () => {
    const plugins = createStubPlugins(dev("state=normal"));
    expect(await plugins.pickFolder()).toEqual(DEMO_INSTALL.plugin.folder);
    expect(await plugins.check(null)).toEqual({
      Passed: { ...DEMO_INSTALL.plugin.package, expected: false },
    });
    const adapter = createStubPlugins(dev("tab=adapters&state=normal&overlay=adapter-install"));
    expect(await adapter.pickFolder()).toEqual(DEMO_INSTALL.adapter.folder);
    const error = createStubPlugins(dev("state=normal&overlay=plugin-install-error"));
    await error.pickFolder();
    const refused = await error.check(null);
    expect(refused).toEqual({
      Refused: {
        files: 6,
        problems: DEMO_INSTALL.badFields.map((field) => ({
          code: "manifest",
          rule: "missing",
          file: "manifest.json",
          line: null,
          field,
        })),
      },
    });
    const mismatch = createStubPlugins(dev("state=normal&overlay=plugin-install-mismatch"));
    await mismatch.pickFolder();
    expect(await mismatch.check(DEMO_INSTALL.expected)).toEqual({
      Mismatch: { computed: DEMO_INSTALL.mismatch, files: 6 },
    });
    const checking = createStubPlugins(dev("state=normal&overlay=plugin-install-checking"));
    await checking.pickFolder();
    expect(await pending(checking.check(null))).toBe("pending");
  });

  it("installs the checked package, turns plugins on and off and deletes them in memory", async () => {
    const plugins = createStubPlugins(dev("state=normal"));
    await plugins.pickFolder();
    await plugins.check(null);
    expect(await plugins.install()).toEqual({ id: "recap", name: "recap", enabled: false });
    const listed = await plugins.list();
    expect(listed.find((row) => row.id === "recap")?.enabled).toBe(false);
    await plugins.setEnabled("recap", true);
    expect((await plugins.list()).find((row) => row.id === "recap")?.enabled).toBe(true);
    await plugins.remove("recap");
    expect((await plugins.list()).some((row) => row.id === "recap")).toBe(false);
    await expect(plugins.remove("recap")).rejects.toBe("UnknownPlugin");
    await expect(plugins.install()).rejects.toBe("NoFolder");
  });

  it("opens the card of a plugin in each reference state (PL05)", async () => {
    const card = (query: string) => parseDevParams(`?screen=plugin&${query}`);
    expect(pluginsPreset(card("state=normal&target=claim"))).toEqual({
      tab: "plugins",
      filter: "all",
    });
    expect(pluginsPreset(card("state=normal&overlay=plugin-off&target=mint"))?.off).toBe("mint");
    expect(pluginsPreset(card("state=normal&overlay=plugin-delete&target=probe"))?.remove).toBe(
      "probe",
    );
    for (const state of ["loading", "error"]) {
      const plugins = createStubPlugins(card(`state=${state}&target=claim`));
      expect((await plugins.list()).some((row) => row.id === "claim")).toBe(true);
    }
    expect(await pending(createStubPlugins(card("state=loading&target=claim")).page("claim"))).toBe(
      "pending",
    );
    await expect(createStubPlugins(card("state=error&target=claim")).page("claim")).rejects.toBe(
      "Storage",
    );
    const long = createStubPlugins(card("state=long&target=bridge"));
    expect((await long.list()).find((row) => row.id === "bridge")?.name).toMatch(/^nebula-season/);
    const normal = createStubPlugins(card("state=normal&target=claim"));
    expect((await normal.page("claim")).runs[0]?.runId).toBe("r1");
    await expect(normal.page("gone")).rejects.toBe("UnknownPlugin");
    expect((await createStubPlugins(dev("state=normal")).page("probe")).used).toEqual([]);
  });
});
