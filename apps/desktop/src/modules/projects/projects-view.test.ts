import { describe, expect, it } from "vitest";
import { demoProjects } from "../../core/stub/projects-demo";
import { filterProjects, progressKey, statusPill } from "./projects-view";

describe("the projects view (J01)", () => {
  const rows = demoProjects("normal");

  it("filters by status and searches names whatever the case", () => {
    expect(filterProjects(rows, { status: "all", query: "" })).toHaveLength(7);
    const active = filterProjects(rows, { status: "active", query: "" }).map((row) => row.id);
    expect(active).toEqual(["helix", "orbit", "kite"]);
    expect(
      filterProjects(rows, { status: "all", query: "  bRiDgE " }).map((row) => row.id),
    ).toEqual(["orbit"]);
    expect(filterProjects(rows, { status: "ended", query: "nebula" })).toEqual([]);
  });

  it("sorts progress by the share finished, a project without profiles last", () => {
    const nebula = rows[0];
    if (!nebula) throw new Error("no rows");
    expect(progressKey(nebula)).toBeCloseTo(45 / 52);
    expect(progressKey({ ...nebula, profiles: { done: 0, total: 0 } })).toBe(-1);
  });

  it("draws a claim as done, an active project as running and the rest plain", () => {
    expect(statusPill("claim")).toEqual({ kind: "done", key: "dash.status.claim" });
    expect(statusPill("active")).toEqual({ kind: "run", key: "dash.status.active" });
    expect(statusPill("new")).toEqual({ key: "dash.status.new" });
    expect(statusPill("ended")).toEqual({ key: "pj.status.ended" });
  });
});
