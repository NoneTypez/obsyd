import type { KeyboardEvent, PointerEvent } from "react";
import type { LayoutItem } from "../../../core/dashboard-service";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Icon } from "../../../ui/Icon";
import styles from "../Dashboard.module.css";
import { SizeMenu } from "./SizeMenu";

/** What the edit mode gives a widget: its handles and the menu it opens with (a reference state). */
export interface WidgetEdit {
  grip: {
    onPointerDown: (e: PointerEvent<HTMLElement>) => void;
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  };
  resize: { onPointerDown: (e: PointerEvent<HTMLElement>) => void };
  onSize: (w: number, h: number) => void;
  onRemove: () => void;
  sizeMenuOpen?: boolean;
  dragging: boolean;
}

/**
 * The handles in the head of a widget (prototype `.widget__tools`): move (drag, or arrows and Shift+arrows on the
 * keyboard), the size menu, remove.
 */
export function EditTools(props: { item: LayoutItem; edit: WidgetEdit }) {
  const { t } = useT();
  const { item, edit } = props;
  return (
    <div className={cls(styles.tools)}>
      <Button
        kind="ghost"
        size="sm"
        iconOnly
        icon="grip"
        aria-label={t("dash.edit.drag")}
        data-grip=""
        {...edit.grip}
      />
      <SizeMenu
        id={item.id}
        w={item.w}
        h={item.h}
        onSize={edit.onSize}
        defaultOpen={edit.sizeMenuOpen === true}
        trigger={
          <Button kind="ghost" size="sm" iconOnly icon="sliders" aria-label={t("dash.edit.size")} />
        }
      />
      <Button
        kind="ghost"
        size="sm"
        iconOnly
        icon="x"
        aria-label={t("dash.edit.remove")}
        onClick={edit.onRemove}
      />
    </div>
  );
}

/** The corner handle that resizes a widget by dragging (prototype `.widget__resize`). */
export function ResizeHandle(props: { edit: WidgetEdit }) {
  const { t } = useT();
  return (
    <span
      className={cls(styles.resize)}
      data-resize=""
      role="img"
      aria-label={t("dash.edit.resize")}
      {...props.edit.resize}
    >
      <Icon name="resize" size="sm" />
    </span>
  );
}
