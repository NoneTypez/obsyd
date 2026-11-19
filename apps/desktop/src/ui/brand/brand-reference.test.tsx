import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { runPrototype, type Shape, svgShapes } from "../prototype.testing";
import { BrandLockup } from "./BrandLockup";
import { BrandSymbol } from "./BrandSymbol";
import { Wordmark } from "./Wordmark";

type Options = { size?: number | undefined; width?: number; mono?: boolean; title?: string };
type Brand = {
  symbol: (o: Options) => string;
  wordmark: (kind: string, o: Options) => string;
  lockup: (layout: string, o: Record<string, unknown>) => string;
};

const B = runPrototype("brand.js", { module: { exports: {} as Brand } }).module.exports;

/** The metallic edge of the reference is a white line; ours is the --brand-ink-on-dark token (no colour literals). */
function withTokenEdge(shapes: Shape[]): Shape[] {
  const fix = (s: Shape): Shape => ({
    ...s,
    attrs:
      s.attrs.stroke === "white" ? { ...s.attrs, stroke: "var(--brand-ink-on-dark)" } : s.attrs,
    children: s.children.map(fix),
  });
  return shapes.map(fix);
}

const ours = (ui: React.ReactElement) => svgShapes(render(ui).container.innerHTML);
const theirs = (markup: string) => withTokenEdge(svgShapes(markup));

describe("the brand marks are the prototype's own geometry", () => {
  it.each([undefined, 16, 160])("the steel symbol at size %s", (size) => {
    expect(ours(<BrandSymbol label="OBSYD" size={size} />)).toEqual(
      theirs(B.symbol({ size, title: "OBSYD" })),
    );
  });

  it("the mono symbol paints with the current colour", () => {
    expect(ours(<BrandSymbol variant="mono" size={160} />)).toEqual(
      theirs(B.symbol({ size: 160, mono: true })),
    );
  });

  it.each([
    ["thin", false],
    ["bold", false],
    ["thin", true],
    ["bold", true],
  ] as const)("the %s wordmark (mono: %s) at 420 px", (weight, mono) => {
    const variant = mono ? "mono" : "default";
    expect(ours(<Wordmark weight={weight} variant={variant} width={420} />)).toEqual(
      theirs(B.wordmark(weight, { width: 420, mono })),
    );
  });

  it("the bold wordmark without a width, as the sign-in card draws it", () => {
    expect(ours(<Wordmark />)).toEqual(theirs(B.wordmark("bold", {})));
  });

  it.each([
    ["horizontal", "thin", 56, 220, false],
    ["vertical", "bold", 84, 200, false],
    ["horizontal", "bold", 56, 220, true],
  ] as const)(
    "the %s lockup with the %s wordmark",
    (layout, weight, symbolSize, wordWidth, mono) => {
      const variant = mono ? "mono" : "default";
      const lockup = (
        <BrandLockup
          label="OBSYD"
          layout={layout}
          weight={weight}
          symbolSize={symbolSize}
          wordWidth={wordWidth}
          variant={variant}
        />
      );
      expect(ours(lockup)).toEqual(
        theirs(B.lockup(layout, { wordKind: weight, symbolSize, wordWidth, mono, title: "OBSYD" })),
      );
    },
  );
});
