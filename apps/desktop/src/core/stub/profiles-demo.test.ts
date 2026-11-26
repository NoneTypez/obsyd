import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { DEMO_GROUPS, demoProfiles } from "./profiles-demo";

interface PrototypeProfile {
  id: string;
  name: string;
  group: string;
  chains: string[];
  proxy: string;
  usd: number;
  done: number;
  total: number;
}
interface PrototypeData {
  profiles: Record<string, PrototypeProfile[]>;
  groups: { id: string; name: string; count: number }[];
  noGroupCount: number;
}

// The prototype builds its demo profiles itself (data.js); the stub must give the very same rows.
function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

const asRow = (p: PrototypeProfile) => ({
  id: p.id,
  name: p.name,
  groupId: p.group || null,
  chains: p.chains,
  // txdata.js `T.profileWallets`: one wallet per network, `<profile>:<network>`.
  walletIds: p.chains.map((chain) => `${p.id}:${chain}`),
  proxy: p.proxy,
  usd: { raw: String(p.usd), decimals: 2 },
  tasks: { done: p.done, total: p.total },
});

describe("the demo profiles of the reference (P01)", () => {
  const data = prototypeData();

  it.each(["normal", "long", "many"] as const)("gives the %s list of the prototype", (kind) => {
    expect(demoProfiles(kind)).toEqual((data.profiles[kind] ?? []).map(asRow));
  });

  it("has 8, 3 and 520 profiles", () => {
    expect(["normal", "long", "many"].map((k) => demoProfiles(k as "normal").length)).toEqual([
      8, 3, 520,
    ]);
  });

  it("gives the groups and the counts of the group panel", () => {
    expect(DEMO_GROUPS.groups).toEqual(data.groups);
    expect(DEMO_GROUPS.ungrouped).toBe(data.noGroupCount);
    expect(DEMO_GROUPS.total).toBe(52);
  });
});
