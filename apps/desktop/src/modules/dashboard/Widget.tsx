import { type CSSProperties, type ReactNode, useId } from "react";
import type { LayoutItem } from "../../core/dashboard-service";
import { cls } from "../../ui/cls";
import layout from "../../ui/Layout.module.css";
import { useScrollFade } from "../../ui/useScrollFade";
import styles from "./Dashboard.module.css";
import { EditTools, ResizeHandle } from "./edit/EditTools";
import { useWidgetEdit } from "./edit/edit-context";
import { sizeClass } from "./layout/layout-engine";

/**
 * The frame of a tile on the grid (prototype `.widget.card`): its place (`--x/--y/--w/--h`), its size class (small
 * tiles drop secondary columns), the title with an optional mark at its end, a body that scrolls and fades, and a
 * footer link. In the edit mode (B05) the head takes the handles and the corner the resize handle; the rest is inert.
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
  const edit = useWidgetEdit(props.item.id);
  const { x, y, w, h } = props.item;
  // While editing, the body and the footer are dimmed and take no pointer (the reference); they take no keyboard
  // and are left out of the accessibility tree too, so only the handles answer (Z02).
  const inactive = edit ? true : undefined;
  const place = { "--x": x, "--y": y, "--w": w, "--h": h } as CSSProperties;
  return (
    <section
      aria-labelledby={titleId}
      data-widget={props.item.id}
      data-size={sizeClass(w)}
      data-dragging={edit?.dragging ? "" : undefined}
      className={cls(layout.card, styles.widget)}
      style={place}
    >
      <header className={cls(styles.head)}>
        <h2 id={titleId} className={cls(layout.cardTitle)}>
          {props.title}
        </h2>
        {props.meta}
        {edit ? <EditTools item={props.item} edit={edit} /> : null}
      </header>
      <div ref={ref} onScroll={check} className={cls(styles.body)} inert={inactive}>
        {props.children}
      </div>
      {edit && props.foot ? (
        <div className={cls(styles.footSlot)} inert>
          {props.foot}
        </div>
      ) : (
        props.foot
      )}
      {edit ? <ResizeHandle edit={edit} /> : null}
    </section>
  );
}
