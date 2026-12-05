import * as Dropdown from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import { cls } from "../../../ui/cls";
import floating from "../../../ui/Floating.module.css";
import { Icon } from "../../../ui/Icon";
import { useFloatingGaps, useKeepInWindow } from "../../../ui/placement";
import { specOf } from "../layout/widget-specs";
import styles from "./Edit.module.css";

const sizeValue = (w: number, h: number) => `${w}x${h}`;

/**
 * The size menu of a widget (prototype overlay `size-menu`): «Size», then the presets of the widget with their cells
 * («Wide 12 × 3»), the current one checked in the accent colour; below the end of its button.
 */
export function SizeMenu(props: {
  id: string;
  w: number;
  h: number;
  trigger: ReactNode;
  onSize: (w: number, h: number) => void;
  defaultOpen?: boolean;
}) {
  const { t } = useT();
  const { gap, edge } = useFloatingGaps();
  const keepInWindow = useKeepInWindow(edge);
  const pick = (value: string) => {
    const [w, h] = value.split("x").map(Number);
    if (w && h) props.onSize(w, h);
  };
  return (
    <Dropdown.Root {...(props.defaultOpen ? { defaultOpen: true } : {})} modal={false}>
      <Dropdown.Trigger asChild>{props.trigger}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          ref={keepInWindow}
          className={cls(floating.surface, floating.menu)}
          side="bottom"
          align="end"
          sideOffset={gap}
          avoidCollisions={false}
        >
          <Dropdown.Label className={cls(styles.title)}>{t("dash.edit.size")}</Dropdown.Label>
          <Dropdown.RadioGroup value={sizeValue(props.w, props.h)} onValueChange={pick}>
            {specOf(props.id).sizes.map((size) => (
              <Dropdown.RadioItem
                key={sizeValue(size.w, size.h)}
                value={sizeValue(size.w, size.h)}
                className={cls(floating.item)}
              >
                <span className={cls(styles.label)}>{t(`dash.size.${size.name}`)}</span>
                <span className={cls(styles.size)}>{`${size.w} × ${size.h}`}</span>
                <Dropdown.ItemIndicator className={cls(styles.check)}>
                  <Icon name="check" size="sm" />
                </Dropdown.ItemIndicator>
              </Dropdown.RadioItem>
            ))}
          </Dropdown.RadioGroup>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
