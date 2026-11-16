import { describe, expect, it } from "vitest";
import { findViolations, scanSource } from "./tokens.ts";

const css = (body: string) => findViolations(scanSource("a.module.css", body));
const ts = (body: string) => findViolations(scanSource("Button.tsx", body));

describe("check:tokens in CSS", () => {
  it("flags a hex color", () => {
    expect(css(".a { color: #fff; }")).toMatchObject([{ kind: "color", text: "#fff", line: 1 }]);
  });

  it("flags rgb, rgba and hsl colors", () => {
    const found = css(
      ".a { color: rgb(1, 2, 3); background: rgba(0,0,0,.5); fill: hsl(10 20% 30%); }",
    );
    expect(found.map((v) => v.kind)).toEqual(["color", "color", "color"]);
  });

  it("flags a magic px value", () => {
    expect(css(".a { width: 13px; }")).toMatchObject([{ kind: "px", text: "13px" }]);
  });

  it("flags non-zero durations, em, rem and vw", () => {
    const found = css(
      ".a { transition: opacity 1s; margin: 2em 1.5rem; width: 50vw; animation: x 200ms; }",
    );
    expect(found.map((v) => v.text)).toEqual(["1s", "2em", "1.5rem", "50vw", "200ms"]);
  });

  it("flags a z-index that is not -1, 0 or 1", () => {
    expect(css(".a { z-index: 5; }")).toMatchObject([{ kind: "z-index", text: "z-index: 5" }]);
  });

  it("passes the documented exceptions", () => {
    const exceptions = [
      ".a { animation-duration: 0.01ms; transition-duration: 0ms; }",
      ".a { transition: none 0s; }",
      ".a { min-height: 100vh; }",
      ".a { z-index: -1; }",
      ".a { z-index: 0; }",
      ".a { z-index: 1; }",
    ];
    for (const body of exceptions) expect(css(body)).toEqual([]);
  });

  it("passes zero, token references and plain values", () => {
    expect(
      css(".a { margin: 0; padding: 0px; width: var(--space-4); color: var(--text-primary); }"),
    ).toEqual([]);
  });

  it("ignores literals inside comments, also multi-line ones", () => {
    expect(css("/* old: #fff 13px\n   more: 7px */\n.a { margin: 0; }")).toEqual([]);
  });

  it("reports the line of a violation", () => {
    expect(css(".a {\n  margin: 0;\n  width: 13px;\n}")).toMatchObject([{ line: 3 }]);
  });
});

describe("check:tokens in TypeScript", () => {
  it("flags a hex color and a px value in a string", () => {
    const found = ts('const style = { color: "#ff0000", width: "13px" };');
    expect(found.map((v) => v.text)).toEqual(["#ff0000", "13px"]);
  });

  it("does not take an issue reference like #39 for a color", () => {
    expect(ts("// see #39 for details\nconst n = 1;")).toEqual([]);
  });

  it("ignores line comments", () => {
    expect(ts("const a = 1; // was 13px and #fff")).toEqual([]);
  });

  it("does not flag durations or vh in code", () => {
    expect(ts("const delay = 200; const h = '100vh';")).toEqual([]);
  });
});
