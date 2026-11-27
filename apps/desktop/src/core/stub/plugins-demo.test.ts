import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { DEMO_ADAPTERS, DEMO_INSTALL, demoPlugins } from "./plugins-demo";

interface PrototypePlugin {
  id: string;
  name: string;
  version: string;
  hash: string;
  desc: string;
  requests: string[];
  enabled: boolean;
  installed: string;
  testIso?: string;
  used?: unknown[];
}
interface PrototypeData {
  plugins: Record<"normal" | "long", PrototypePlugin[]>;
  pluginAdapters: PrototypePlugin[];
  pluginInstall: {
    plugin: PrototypePlugin & { folder: string; files: number };
    adapter: PrototypePlugin & { folder: string; files: number };
    badFields: string[];
    expected: string;
    mismatch: string;
  };
}

// The prototype builds its demo plugins itself (data.js, `hex64` over its generator): the stub gives the same rows.
function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

const zoneless = (iso: string) => iso.replace(/Z$/, "");

describe("the demo plugins of the reference (PL04)", () => {
  const data = prototypeData();

  it.each(["normal", "long"] as const)("gives the %s list of the prototype", (kind) => {
    const asRow = (p: PrototypePlugin) => ({
      id: p.id,
      key: p.name,
      name: p.name,
      description: p.desc,
      version: p.version,
      hash: p.hash,
      kind: "task",
      requests: p.requests,
      enabled: p.enabled,
      usedIn: data.plugins.normal.find((n) => n.id === p.id)?.used?.length ?? 0,
      installedAt: zoneless(p.installed),
      testedAt: null,
    });
    expect(demoPlugins(kind)).toEqual(data.plugins[kind].map(asRow));
  });

  it("gives the adapter of the prototype", () => {
    expect(DEMO_ADAPTERS).toEqual(
      data.pluginAdapters.map((a) => ({
        id: a.id,
        key: a.id,
        name: a.name,
        description: a.desc,
        version: a.version,
        hash: a.hash,
        kind: "adapter",
        requests: a.requests,
        enabled: a.enabled,
        usedIn: 0,
        installedAt: zoneless(a.installed),
        testedAt: zoneless(a.testIso ?? ""),
      })),
    );
  });

  it("gives the packages the install dialogs read", () => {
    const { plugin, adapter, badFields, expected, mismatch } = data.pluginInstall;
    for (const [mine, theirs] of [
      [DEMO_INSTALL.plugin, plugin],
      [DEMO_INSTALL.adapter, adapter],
    ] as const) {
      expect(mine.folder).toEqual({ name: theirs.folder, files: theirs.files });
      expect(mine.package).toMatchObject({
        key: theirs.name,
        name: theirs.name,
        version: theirs.version,
        description: theirs.desc,
        requests: theirs.requests,
        hash: theirs.hash,
        files: theirs.files,
        expected: true,
      });
    }
    expect(DEMO_INSTALL.badFields).toEqual(badFields);
    expect(DEMO_INSTALL.expected).toBe(expected);
    expect(DEMO_INSTALL.mismatch).toBe(mismatch);
  });
});
