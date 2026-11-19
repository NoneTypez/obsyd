import { useId } from "react";
import type { BrandVariant } from "./BrandSymbol";
import { type WordmarkWeight, wordmark } from "./wordmark-geometry";

// The Metal wordmark (geometry in wordmark-geometry.ts): Thin from 150 px wide, Bold below that and never below
// 80 px. The steel version strokes a gradient of the brand tokens with a light edge line on top; the mono version
// strokes with the current colour (docs/BRAND.md).

function Letters(props: { weight: WordmarkWeight }) {
  return wordmark(props.weight).letters.map(({ d, x }) => (
    <path key={x} d={d} transform={`translate(${x} 0)`} />
  ));
}

const LINE = { strokeLinecap: "butt", strokeLinejoin: "round", fill: "none" } as const;

/**
 * The wordmark, decorative unless it is given a `label`. `width` is the drawn width in px, for the brand specimens;
 * elsewhere a class sizes it with a token.
 */
export function Wordmark(props: {
  weight?: WordmarkWeight | undefined;
  variant?: BrandVariant | undefined;
  width?: number | undefined;
  label?: string | undefined;
  className?: string | undefined;
}) {
  const gradient = `${useId()}g`;
  const weight = props.weight ?? "bold";
  const mono = props.variant === "mono";
  const mark = wordmark(weight);
  const named = props.label !== undefined;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={mark.viewBox}
      width={props.width}
      height={props.width === undefined ? undefined : mark.heightAt(props.width)}
      role={named ? "img" : undefined}
      aria-label={props.label}
      aria-hidden={named ? undefined : true}
      fill="none"
      className={props.className}
    >
      <defs>
        {mono ? null : (
          <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={0} y2={40}>
            <stop offset={0} style={{ stopColor: "var(--brand-steel-light)" }} />
            <stop offset={1} style={{ stopColor: "var(--brand-steel-mid)" }} />
          </linearGradient>
        )}
      </defs>
      <g stroke={mono ? "currentColor" : `url(#${gradient})`} strokeWidth={mark.stroke} {...LINE}>
        <Letters weight={weight} />
      </g>
      {/* The metallic edge: a thin light line over the top of each stroke (white in the reference, a token here). */}
      {mono ? null : (
        <g
          style={{ stroke: "var(--brand-ink-on-dark)" }}
          strokeOpacity={0.35}
          strokeWidth={mark.edge.width}
          {...LINE}
          transform={`translate(0 ${mark.edge.shift})`}
        >
          <Letters weight={weight} />
        </g>
      )}
    </svg>
  );
}
