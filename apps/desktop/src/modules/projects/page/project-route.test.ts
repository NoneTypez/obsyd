import { describe, expect, it } from "vitest";
import { projectPath, tabOf } from "./project-route";

describe("the route of a project card (J02)", () => {
  it("leaves the checklist out of the path and escapes the id", () => {
    expect(projectPath("nebula")).toBe("/projects/nebula");
    expect(projectPath("a/b", "notes")).toBe("/projects/a%2Fb/notes");
  });

  it("opens every tab of the card (J03), and the checklist for an unknown one", () => {
    expect(tabOf(undefined)).toBe("checklist");
    expect(["progress", "volume", "notes"].map(tabOf)).toEqual(["progress", "volume", "notes"]);
    expect(tabOf("nope")).toBe("checklist");
  });
});
