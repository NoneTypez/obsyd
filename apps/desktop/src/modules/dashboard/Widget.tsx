import { type CSSProperties, type ReactNode, useId } from "react";
import type { LayoutItem } from "../../core/dashboard-service";
import { cls } from "../../ui/cls";
import layout from "../../ui/Layout.module.css";
import { useScrollFade } from "../../ui/useScrollFade";
import styles from "./Dashboard.module.css";
import { sizeClass } from "./layout/layout-engine";

/**
 * The frame of a tile on the grid (prototype `.widget.card`): its place (`--x/--y/--w/--h`), its size class (small
 * tiles drop secondary columns), the title with an optional mark at its end, a body that scrolls and fades, and a
 * footer link.
 */
export function Widget(props: {
  item: LayoutItem;
  title: string;
  meta?: ReactNode;
  foot?: ReactNode;
  watch?: unknown;
  children?: ReactNode;
}) {
  const titleId = useId();
  const { ref, check } = useScrollFade(props.watch);
  const { x, y, w, h } = props.item;
  const place = { "--x": x, "--y": y, "--w": w, "--h": h } as CSSProperties;
  return (
    <section
      aria-labelledby={titleId}
      data-widget={props.item.id}
      data-size={sizeClass(w)}
      className={cls(layout.card, styles.widget)}
      style={place}
    >
      <header className={cls(styles.head)}>
        <h2 id={titleId} className={cls(layout.cardTitle)}>
          {props.title}
        </h2>
        {props.meta}
      </header>
      <div ref={ref} onScroll={check} className={cls(styles.body)}>
        {props.children}
      </div>
      {props.foot}
    </section>
  );
}
