import { cls } from "../cls";
import styles from "./Brand.module.css";
import { BrandSymbol, type BrandVariant } from "./BrandSymbol";
import { Wordmark } from "./Wordmark";
import type { WordmarkWeight } from "./wordmark-geometry";

/**
 * The symbol with the wordmark, one image named `label`; the two marks inside are decorative. Sizes are the drawn
 * widths in px, for the brand specimens; elsewhere a class sizes the marks with tokens.
 */
export function BrandLockup(props: {
  label: string;
  layout: "horizontal" | "vertical";
  weight: WordmarkWeight;
  symbolSize?: number | undefined;
  wordWidth?: number | undefined;
  variant?: BrandVariant | undefined;
  className?: string | undefined;
}) {
  return (
    <span
      role="img"
      aria-label={props.label}
      className={cls(
        styles.lockup,
        props.layout === "vertical" && styles.vertical,
        props.className,
      )}
    >
      <BrandSymbol size={props.symbolSize} variant={props.variant} />
      <Wordmark weight={props.weight} width={props.wordWidth} variant={props.variant} />
    </span>
  );
}
