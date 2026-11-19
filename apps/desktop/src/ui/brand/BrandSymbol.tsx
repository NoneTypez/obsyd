import { type ReactNode, useId } from "react";
import { SYMBOL, symbolHeight } from "./brand-geometry";

// The Hex symbol: two folded ribbons of a hexagonal S (geometry in brand-geometry.ts). The steel version paints with
// the --brand-steel-* tokens, so it follows the palette; the mono version paints with the current colour, which a
// ground gives through --brand-ink-on-dark or --brand-ink-on-light (docs/BRAND.md, «Colour»).

const LIGHT = "var(--brand-steel-light)";
const MID = "var(--brand-steel-mid)";
const DEEP = "var(--brand-steel-deep)";

export type BrandVariant = "default" | "mono";

function Stop(props: { at: number; color: string; opacity: number }) {
  return <stop offset={props.at} stopOpacity={props.opacity} style={{ stopColor: props.color }} />;
}

function Gradient(props: {
  id: string;
  line: [number, number, number, number];
  children: ReactNode;
}) {
  const [x1, y1, x2, y2] = props.line;
  return (
    <linearGradient id={props.id} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
      {props.children}
    </linearGradient>
  );
}

/** Upper ribbon bright at the top left, lower ribbon bright along the bottom, a light tab, a faint wall. */
function SteelGradients(props: { id: string }) {
  const { id } = props;
  return (
    <>
      <Gradient id={`${id}a`} line={[200, 300, 840, 330]}>
        <Stop at={0} color={MID} opacity={0.92} />
        <Stop at={0.4} color={DEEP} opacity={0.85} />
        <Stop at={1} color={DEEP} opacity={0.18} />
      </Gradient>
      <Gradient id={`${id}b`} line={[840, 430, 200, 620]}>
        <Stop at={0} color={MID} opacity={0.95} />
        <Stop at={0.5} color={DEEP} opacity={0.9} />
        <Stop at={1} color={DEEP} opacity={0.12} />
      </Gradient>
      <Gradient id={`${id}t`} line={[520, 340, 700, 450]}>
        <Stop at={0} color={LIGHT} opacity={0.9} />
        <Stop at={1} color={MID} opacity={0.8} />
      </Gradient>
      <Gradient id={`${id}w`} line={[628, 205, 838, 420]}>
        <Stop at={0} color={DEEP} opacity={0.16} />
        <Stop at={1} color={DEEP} opacity={0.04} />
      </Gradient>
    </>
  );
}

/**
 * The brand symbol, an image named `label` (the product name from the string catalog); without a label it is
 * decorative, for a lockup that carries the name itself. `size` is the drawn width in px, for the brand specimens;
 * elsewhere a class sizes it with a token.
 */
export function BrandSymbol(props: {
  label?: string | undefined;
  variant?: BrandVariant | undefined;
  size?: number | undefined;
  className?: string | undefined;
}) {
  const id = useId();
  const mono = props.variant === "mono";
  const paint = (k: string) => (mono ? "currentColor" : `url(#${id}${k})`);
  const named = props.label !== undefined;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={SYMBOL.viewBox}
      width={props.size}
      height={props.size === undefined ? undefined : symbolHeight(props.size)}
      role={named ? "img" : undefined}
      aria-label={props.label}
      aria-hidden={named ? undefined : true}
      fill="none"
      className={props.className}
    >
      <defs>{mono ? null : <SteelGradients id={id} />}</defs>
      {mono ? null : <path d={SYMBOL.wall} fill={`url(#${id}w)`} />}
      {mono ? null : <path d={SYMBOL.under} style={{ fill: DEEP }} opacity={0.22} />}
      <path d={SYMBOL.lower} fill={paint("b")} />
      <path d={SYMBOL.upper} fill={paint("a")} />
      {mono ? null : <path d={SYMBOL.tab} fill={`url(#${id}t)`} opacity={0.9} />}
    </svg>
  );
}
