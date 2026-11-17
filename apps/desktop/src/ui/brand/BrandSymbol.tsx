import { type ReactNode, useId } from "react";

// The Hex symbol: two folded ribbons of a hexagonal S. The geometry is read from the reference
// (assets/brand/obsyd-symbol.svg); the colours are the --brand-steel-* tokens, so it follows the palette.
// The full brand set (wordmarks, lockups) arrives with task C07.
const WALL =
  "M832.9 331.84Q838 335 838 341L838 414Q838 420 832.83 416.95L623.17 293.05Q618 290 618.7 284.04L627.3 210.96Q628 205 633.1 208.16Z";
const UNDER =
  "M189.83 479.83Q188 470 188.64 479.98L195.36 585.02Q196 595 204.53 600.22L486.47 772.78Q495 778 485 778L480 778Q470 778 461.64 772.51L222.36 615.49Q214 610 212.17 600.17Z";
const LOWER =
  "M539.09 352.93Q520 342 539.1 331.08L598.9 296.92Q618 286 636.79 297.44L819.21 408.56Q838 420 838 442L838 526Q838 548 819.73 560.25L513.27 765.75Q495 778 476.22 766.54L213.78 606.46Q195 595 195.4 573L195.6 562Q196 540 214.93 551.22L231.07 560.78Q250 572 268.98 583.13L381.02 648.87Q400 660 419.14 649.15L680.86 500.85Q700 490 700 468L700 467Q700 445 680.91 434.07Z";
const UPPER =
  "M188 325Q188 303 206.94 291.81L526.06 103.19Q545 92 564 103.09L819 251.91Q838 263 838 285L838 313Q838 335 819.29 323.42L646.71 216.58Q628 205 609.4 216.74L313.53 403.46Q300 412 300 428L300 428Q300 444 313.81 452.07L459 536.9Q478 548 459.05 559.18L418.95 582.82Q400 594 381.01 582.89L206.99 481.11Q188 470 188 448Z";
const TAB =
  "M532.15 348.95Q520 342 532.16 335.05L605.84 292.95Q618 286 629.95 293.29L688.05 328.71Q700 336 700 350L700 431Q700 445 687.85 438.05Z";

const LIGHT = "var(--brand-steel-light)";
const MID = "var(--brand-steel-mid)";
const DEEP = "var(--brand-steel-deep)";

function Stop(props: { at: number; color: string; opacity: number }) {
  return <stop offset={props.at} stopOpacity={props.opacity} style={{ stopColor: props.color }} />;
}

function Gradient(props: {
  id: string;
  from: [number, number];
  to: [number, number];
  children: ReactNode;
}) {
  return (
    <linearGradient
      id={props.id}
      gradientUnits="userSpaceOnUse"
      x1={props.from[0]}
      y1={props.from[1]}
      x2={props.to[0]}
      y2={props.to[1]}
    >
      {props.children}
    </linearGradient>
  );
}

/**
 * The brand symbol as an image named `label` (the product name from the string catalog); without a label it is
 * decorative, for a lockup that carries the name itself.
 */
export function BrandSymbol(props: { label?: string | undefined; className?: string | undefined }) {
  const id = useId();
  const a = `${id}a`;
  const b = `${id}b`;
  const t = `${id}t`;
  const w = `${id}w`;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="140 50 760 780"
      role={props.label === undefined ? undefined : "img"}
      aria-label={props.label}
      aria-hidden={props.label === undefined ? true : undefined}
      fill="none"
      className={props.className}
    >
      <defs>
        <Gradient id={a} from={[200, 300]} to={[840, 330]}>
          <Stop at={0} color={MID} opacity={0.92} />
          <Stop at={0.4} color={DEEP} opacity={0.85} />
          <Stop at={1} color={DEEP} opacity={0.18} />
        </Gradient>
        <Gradient id={b} from={[840, 430]} to={[200, 620]}>
          <Stop at={0} color={MID} opacity={0.95} />
          <Stop at={0.5} color={DEEP} opacity={0.9} />
          <Stop at={1} color={DEEP} opacity={0.12} />
        </Gradient>
        <Gradient id={t} from={[520, 340]} to={[700, 450]}>
          <Stop at={0} color={LIGHT} opacity={0.9} />
          <Stop at={1} color={MID} opacity={0.8} />
        </Gradient>
        <Gradient id={w} from={[628, 205]} to={[838, 420]}>
          <Stop at={0} color={DEEP} opacity={0.16} />
          <Stop at={1} color={DEEP} opacity={0.04} />
        </Gradient>
      </defs>
      <path d={WALL} fill={`url(#${w})`} />
      <path d={UNDER} opacity={0.22} style={{ fill: DEEP }} />
      <path d={LOWER} fill={`url(#${b})`} />
      <path d={UPPER} fill={`url(#${a})`} />
      <path d={TAB} opacity={0.9} fill={`url(#${t})`} />
    </svg>
  );
}
