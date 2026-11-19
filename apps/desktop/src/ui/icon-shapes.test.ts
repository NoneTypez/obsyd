import { describe, expect, it } from "vitest";
import { ICON_SHAPES } from "./icon-shapes";
import { runPrototype } from "./prototype.testing";

type Icons = { names: string[]; render: (name: string) => string };

function prototypeIcons(): Icons {
  const { window } = runPrototype("icons.js", { window: {} as { OBSYD?: { icons: Icons } } });
  if (!window.OBSYD) throw new Error("prototype/icons.js did not register its icons");
  return window.OBSYD.icons;
}

/** The elements inside one icon of the prototype, as [tag, attributes] in document order. */
function parts(markup: string): [string, Record<string, string>][] {
  const inner = markup.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  return [...inner.matchAll(/<(\w+) ([^>]*?)\/>/g)].map(([, tag = "", attrs = ""]) => [
    tag,
    Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v])),
  ]);
}

describe("the icon set", () => {
  const reference = prototypeIcons();

  it("has every icon of the prototype, in its order, and only `minus` of its own", () => {
    expect(Object.keys(ICON_SHAPES)).toEqual([...reference.names, "minus"]);
  });

  it.each(reference.names)("draws %s with exactly the shapes of the prototype", (name) => {
    expect(ICON_SHAPES[name as keyof typeof ICON_SHAPES]).toEqual(parts(reference.render(name)));
  });
});
