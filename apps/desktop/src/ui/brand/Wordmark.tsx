import { useId } from "react";

// The bold Metal wordmark: wide flat-ended letters O B S Y D, caps 40 high, stroke 7.2. The geometry is the
// reference's own (prototype brand.js `wordmark("bold")`); the colours are the brand tokens. The thin wordmark
// and the other lockups arrive with task C07.
const LETTERS: [string, number][] = [
  ["M20 3.6H62A16.4 16.4 0 0 1 62 36.4H20A16.4 16.4 0 0 1 20 3.6Z", 0],
  ["M0 3.6H43.8A8.2 8.2 0 0 1 43.8 20H0M0 20H43.8A8.2 8.2 0 0 1 43.8 36.4H0", 86.5],
  ["M56 3.6H8.2A8.2 8.2 0 0 0 8.2 20H47.8A8.2 8.2 0 0 1 47.8 36.4H0", 143],
  ["M3.24 0L29 22M54.76 0L29 22M29 20V40", 200],
  ["M0 3.6H51.6A16.4 16.4 0 0 1 51.6 36.4H0", 254],
];
const STROKE = 7.2;

function Letters() {
  return LETTERS.map(([d, x]) => <path key={x} d={d} transform={`translate(${x} 0)`} />);
}

/** The bold wordmark, decorative: the lockup around it carries the product name. */
export function Wordmark(props: { className?: string | undefined }) {
  const gradient = `${useId()}g`;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="-4 -4 330 62"
      aria-hidden="true"
      fill="none"
      className={props.className}
    >
      <defs>
        <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={0} y2={40}>
          <stop offset={0} style={{ stopColor: "var(--brand-steel-light)" }} />
          <stop offset={1} style={{ stopColor: "var(--brand-steel-mid)" }} />
        </linearGradient>
      </defs>
      <g
        stroke={`url(#${gradient})`}
        strokeWidth={STROKE}
        strokeLinecap="butt"
        strokeLinejoin="round"
      >
        <Letters />
      </g>
      {/* The metallic edge: a thin light line over the top of each stroke (white in the reference, a token here). */}
      <g
        style={{ stroke: "var(--brand-ink-on-dark)" }}
        strokeOpacity={0.35}
        strokeWidth={1.3}
        strokeLinecap="butt"
        strokeLinejoin="round"
        transform="translate(0 -2.16)"
      >
        <Letters />
      </g>
    </svg>
  );
}
