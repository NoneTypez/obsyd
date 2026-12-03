import { afterEach, describe, expect, it } from "vitest";
import { measure, play } from "./flip";

function grid(ids: string[]): {
  grid: HTMLElement;
  at: Record<string, { left: number; top: number }>;
  seen: string[];
} {
  const host = document.createElement("div");
  const at: Record<string, { left: number; top: number }> = {};
  const seen: string[] = [];
  for (const id of ids) {
    const el = document.createElement("section");
    el.dataset.widget = id;
    at[id] = { left: 0, top: 0 };
    el.getBoundingClientRect = () => ({ ...(at[id] as { left: number; top: number }) }) as DOMRect;
    Object.defineProperty(el, "offsetWidth", {
      get: () => {
        seen.push(`${id} ${el.style.transform} ${el.style.transition}`);
        return 0;
      },
    });
    host.append(el);
  }
  return { grid: host, at, seen };
}

afterEach(() => document.documentElement.removeAttribute("data-freeze"));

describe("FLIP of the widgets", () => {
  it("puts a moved widget back with a transform, then lets it go", () => {
    const g = grid(["top", "log", "work"]);
    const before = measure(g.grid);
    (g.at.top as { left: number }).left = 100;
    (g.at.log as { top: number }).top = 50;
    play(g.grid, before, "log");
    expect(g.seen).toEqual(["top translate(-100px) none"]);
    const top = g.grid.querySelector<HTMLElement>('[data-widget="top"]') as HTMLElement;
    expect(top.style.transform).toBe("");
    expect(top.style.transition).toBe("");
  });

  it("moves nothing in a snapshot", () => {
    const g = grid(["top"]);
    const before = measure(g.grid);
    (g.at.top as { left: number }).left = 100;
    document.documentElement.setAttribute("data-freeze", "");
    play(g.grid, before, null);
    expect(g.seen).toEqual([]);
  });
});
