import { describe, expect, it } from "vitest";
import type { RunRow } from "../../core/runs-service";
import { demoActive, demoHistory } from "../../core/stub/runs-demo";
import {
  durationMinutes,
  filterHistory,
  minutesLeft,
  runName,
  spentPercent,
  splitRuns,
  statusPill,
  usdShort,
} from "./runs-view";

const NOW = Date.UTC(2026, 10, 13, 21, 42);
const rows = [...demoActive(NOW), ...demoHistory("normal")];
const first = (list: RunRow[]) => {
  const row = list[0];
  if (!row) throw new Error("no rows");
  return row;
};

describe("the runs view (RN02)", () => {
  it("puts the running and paused runs on top and the rest in the history", () => {
    const paused = rows.map((row) =>
      row.id === "r2" ? { ...row, status: "paused" as const } : row,
    );
    const { active, history } = splitRuns(paused);
    expect(active.map((row) => row.id)).toEqual(["r1", "r2"]);
    expect(history).toHaveLength(9);
  });

  it("filters the history by status group and searches the run's name", () => {
    const { history } = splitRuns(rows);
    const ids = (filter: Parameters<typeof filterHistory>[1], query = "") =>
      filterHistory(history, filter, query).map((row) => row.id);
    expect(ids("all")).toHaveLength(9);
    expect(ids("done")).toEqual(["h2", "h3", "h4", "h5", "h8", "h9"]);
    expect(ids("stopped")).toEqual(["h1", "h7"]);
    expect(ids("failed")).toEqual(["h6"]);
    expect(
      filterHistory([{ ...first(history), status: "interrupted" }], "failed", ""),
    ).toHaveLength(1);
    expect(ids("all", "  hELix ")).toEqual(["h5", "h8"]);
    expect(ids("all", "bridge")).toEqual(["h1", "h7"]);
  });

  it("names a run by its project and plugin, a deleted plugin by a dash", () => {
    expect(runName(first(rows), "—")).toBe("Nebula L2 · claim");
    expect(runName({ ...first(rows), plugin: null }, "—")).toBe("Nebula L2 · —");
  });

  it("counts the minutes a run took and the minutes it has left", () => {
    expect(durationMinutes(first(demoHistory("normal")))).toBe(214);
    expect(durationMinutes(first(rows))).toBeNull();
    expect(minutesLeft(first(rows), NOW)).toBe(84);
    expect(minutesLeft(first(rows), NOW + 10 * 3_600_000)).toBe(0);
    expect(minutesLeft({ ...first(rows), deadline: null }, NOW)).toBeNull();
  });

  it("shows whole dollars when the amount is whole and cents otherwise", () => {
    expect(usdShort("en", { raw: "41200", decimals: 2 })).toBe("$412");
    expect(usdShort("en", { raw: "150000", decimals: 2 })).toBe("$1,500");
    expect(usdShort("en", { raw: "37", decimals: 2 })).toBe("$0.37");
    expect(usdShort("en", { raw: "1234567", decimals: 6 })).toBe("$1.23");
    expect(usdShort("en", { raw: "0", decimals: 0 })).toBe("$0");
  });

  it("measures the spend against the limit in whole percent, exactly", () => {
    expect(spentPercent(first(rows))).toBe(52);
    expect(spentPercent({ ...first(rows), limit: null })).toBe(0);
    expect(
      spentPercent({
        ...first(rows),
        spent: { raw: "9", decimals: 0 },
        limit: { raw: "8", decimals: 0 },
      }),
    ).toBe(100);
  });

  it("draws every status with a word and an icon, an interrupted run as failed", () => {
    expect(statusPill("running")).toEqual({
      kind: "run",
      icon: "refresh",
      key: "rn.status.running",
    });
    expect(statusPill("stopped")).toEqual({ icon: "stop", key: "rn.status.stopped" });
    expect(statusPill("doneErrors")).toEqual({
      kind: "stopped",
      icon: "alert",
      key: "rn.status.doneErr",
    });
    expect(statusPill("interrupted")).toEqual({
      kind: "failed",
      icon: "alert",
      key: "rn.status.failed",
    });
  });
});
