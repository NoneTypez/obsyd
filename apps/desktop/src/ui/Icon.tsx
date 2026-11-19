import { createElement } from "react";
import { cls } from "./cls";
import styles from "./Icon.module.css";
import { ICON_SHAPES } from "./icon-shapes";

export type IconName = keyof typeof ICON_SHAPES;

export const ICON_NAMES = Object.keys(ICON_SHAPES) as IconName[];

/** A line icon of the set (icon-shapes.ts), decorative: the control around it carries the name. */
export function Icon(props: {
  name: IconName;
  size?: "md" | "sm";
  className?: string | undefined;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cls(styles.icon, props.size === "sm" && styles.sm, props.className)}
    >
      {ICON_SHAPES[props.name].map(([tag, attrs], index) =>
        // The parts of an icon never move, so their place is their key.
        createElement(tag, { key: index, ...attrs }),
      )}
    </svg>
  );
}
