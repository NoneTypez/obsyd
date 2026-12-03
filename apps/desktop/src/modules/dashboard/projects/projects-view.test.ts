import { describe, expect, it } from "vitest";
import type { ProjectRow } from "../../../core/projects-service";
import { donePercent, shownProjects, statusPill } from "./projects-view";

const project = (id: string, status: ProjectRow["status"]): ProjectRow => ({
  id,
  name: id,
  description: "",
  chains: [],
  status,
  tasks: 1,
  plugins: 0,
  profiles: { done: 45, total: 52 },
  updatedAt: "2026-11-13T21:00:00",
});

describe("the project progress tile (B04)", () => {
  it("lists the projects that go on in the core's order", () => {
    const rows = [project("a", "new"), project("b", "ended"), project("c", "claim")];
    expect(shownProjects(rows).map((p) => p.id)).toEqual(["a", "c"]);
  });

  it("names the status as the projects screen does", () => {
    expect(statusPill("claim")).toEqual({ kind: "done", key: "dash.status.claim" });
    expect(statusPill("active")).toEqual({ kind: "run", key: "dash.status.active" });
    expect(statusPill("new")).toEqual({ key: "dash.status.new" });
  });

  it("rounds the share of profiles that finished to a whole percent", () => {
    expect(donePercent({ done: 45, total: 52 })).toBe(87);
    expect(donePercent({ done: 0, total: 0 })).toBe(0);
  });
});
