import { describe, expect, it } from "vitest";
import { DEMO_ADAPTERS, demoPlugins } from "../../core/stub/plugins-demo";
import { filterPlugins, shortHash, tabCount } from "./plugins-view";

const rows = [...demoPlugins("normal"), ...DEMO_ADAPTERS];

describe("the plugins list (PL04)", () => {
  it("shortens a hash to its first eight and last four digits, as a caption only", () => {
    expect(shortHash("cb113a6e0000000000000000000000000000000000000000000000000000e52f")).toBe(
      "cb113a6e…e52f",
    );
  });

  it("keeps each tab to its kind and filters by status", () => {
    expect(filterPlugins(rows, { tab: "plugins", filter: "all", query: "" })).toHaveLength(10);
    expect(
      filterPlugins(rows, { tab: "adapters", filter: "all", query: "" }).map((r) => r.id),
    ).toEqual(["acme-ex"]);
    expect(
      filterPlugins(rows, { tab: "plugins", filter: "off", query: "" }).map((r) => r.id),
    ).toEqual(["probe"]);
    expect(filterPlugins(rows, { tab: "plugins", filter: "on", query: "" })).toHaveLength(9);
  });

  it("searches the name and the description, in any case", () => {
    expect(
      filterPlugins(rows, { tab: "plugins", filter: "all", query: "SWAP" }).map((r) => r.id),
    ).toEqual(["swap"]);
    expect(
      filterPlugins(rows, { tab: "plugins", filter: "all", query: "browser" }).map((r) => r.id),
    ).toEqual(["form", "vote"]);
  });

  it("counts every row of a tab whatever the filter", () => {
    expect(tabCount(rows, "plugins")).toBe(10);
    expect(tabCount(rows, "adapters")).toBe(1);
  });
});
