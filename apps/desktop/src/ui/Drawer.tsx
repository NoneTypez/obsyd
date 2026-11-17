import * as Radix from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { useT } from "../core/i18n/I18nProvider";
import { Button } from "./Button";
import { cls } from "./cls";
import { type OpenProps, rootProps } from "./Dialog";
import styles from "./Drawer.module.css";

/** A modal panel on the right: 380 px, or 520 px for `lg`. The same focus rules as a dialog. */
export function Drawer(
  props: OpenProps & { size?: "md" | "lg"; title: string; children: ReactNode },
) {
  const { t } = useT();
  return (
    <Radix.Root {...rootProps(props)}>
      {props.trigger ? <Radix.Trigger asChild>{props.trigger}</Radix.Trigger> : null}
      <Radix.Portal>
        <Radix.Overlay className={cls(styles.overlay)}>
          <div className={cls(styles.scrim)} aria-hidden="true" />
          <Radix.Content
            className={cls(styles.drawer)}
            data-size={props.size ?? "md"}
            aria-describedby={undefined}
          >
            <div className={cls(styles.head)}>
              <Radix.Title className={cls(styles.title)}>{props.title}</Radix.Title>
              <Radix.Close asChild>
                <Button kind="ghost" iconOnly icon="x" aria-label={t("common.button.close")} />
              </Radix.Close>
            </div>
            <div className={cls(styles.body)}>{props.children}</div>
          </Radix.Content>
        </Radix.Overlay>
      </Radix.Portal>
    </Radix.Root>
  );
}
