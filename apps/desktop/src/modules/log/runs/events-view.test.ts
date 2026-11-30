import { describe, expect, it } from "vitest";
import { CATALOGS } from "../../../core/i18n/catalog";
import { createTranslator } from "../../../core/i18n/translator";
import { demoLog } from "../../../core/stub/log-demo";
import { findLines, levelPill, messageOf, runName, shownOf } from "./events-view";

const { t } = createTranslator("en", CATALOGS, { strict: true });
const lines = demoLog("normal");
const at = (time: string) => {
  const found = lines.find((line) => line.at.startsWith(`2026-11-13T${time}`));
  if (!found) throw new Error(time);
  return found;
};

describe("a line of the journal in the reference's words (L01)", () => {
  it("names its run by project and plugin, a line of no run «System»", () => {
    expect(runName(at("21:42").run, t)).toBe("System");
    expect(runName(at("21:39").run, t)).toBe("Nebula L2 · claim");
    expect(runName({ id: "x", project: "Kite DEX", plugin: null }, t)).toBe("Kite DEX");
  });

  it("says a run event in the run card's words and a data source in the tile's", () => {
    expect(messageOf(at("21:42"), t, "en")).toBe("Sui RPC: rate limit (429), retry in 30 s");
    expect(messageOf(at("21:31"), t, "en")).toBe("OKX: signature rejected, check the API key");
    expect(messageOf(at("21:23"), t, "en")).toBe(
      "Farm 033: attempt 2 after an error. Gas price rose above the cap",
    );
    expect(messageOf(at("21:12"), t, "en")).toBe("Nebula L2 · claim: 62 of 100 actions done");
    expect(messageOf(at("19:50"), t, "en")).toBe("Run started: up to $300, 100 actions, 6\u00a0h");
  });

  it("gives each level a word and an icon, never a colour alone", () => {
    expect(levelPill("info")).toEqual({ icon: "info" });
    expect(levelPill("warn")).toEqual({ kind: "stopped", icon: "alert" });
    expect(levelPill("error")).toEqual({ kind: "failed", icon: "alert" });
  });

  it("finds lines by their message, run, step or target, in any case", () => {
    const found = findLines(lines, "orbit", t, "en");
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((line) => line.run?.project === "Orbit Bridge")).toBe(true);
    expect(findLines(lines, "SIGNATURE", t, "en").map((line) => line.event)).toEqual(["sign"]);
    expect(findLines(lines, "  ", t, "en")).toBe(lines);
  });

  it("says how many lines show of how many when more are left", () => {
    expect(shownOf(400, 10482, true, t, "en")).toBe("Showing 400 of 10,482 events");
    expect(shownOf(39, 39, false, t, "en")).toBeNull();
  });
});
