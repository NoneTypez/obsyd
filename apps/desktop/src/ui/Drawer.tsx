import * as Radix from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { useT } from "../core/i18n/I18nProvider";
import { Button } from "./Button";
import { cls } from "./cls";
import { type OpenProps, rootProps } from "./Dialog";
import styles from "./Drawer.module.css";

export interface DrawerProps extends OpenProps {
  size?: "md" | "lg";
  title: string;
  /** A mark before the title (a logo). */
  lead?: ReactNode;
  /** A line under the title (an address). */
  subtitle?: ReactNode;
  /** A part between the head and the body that does not scroll (sums, actions, tabs). */
  top?: ReactNode;
  /**
   * Where the focus goes on close when the drawer was opened without its `trigger` (a row button): a click does
   * not focus a button in WebKit, so the element is named here instead of taken from the focus.
   */
  returnFocus?: () => HTMLElement | null | undefined;
  /** The focus goes to the first control on open (default); a still reference shot turns it off. */
  autoFocus?: boolean;
  children: ReactNode;
}

function Head(props: Pick<DrawerProps, "title" | "lead" | "subtitle">) {
  const title = <Radix.Title className={cls(styles.title)}>{props.title}</Radix.Title>;
  if (props.lead === undefined && props.subtitle === undefined) return title;
  return (
    <div className={cls(styles.lead)}>
      {props.lead}
      <div className={cls(styles.titleBox)}>
        {title}
        {props.subtitle}
      </div>
    </div>
  );
}

/** A modal panel on the right: 380 px, or 520 px for `lg`. The same focus rules as a dialog. */
export function Drawer(props: DrawerProps) {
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
            onOpenAutoFocus={(event) => {
              if (props.autoFocus !== false) return;
              // No control takes the focus (a reference state), the box does: the trap holds it (Z02).
              event.preventDefault();
              (event.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
            }}
            onCloseAutoFocus={(event) => {
              const target = props.returnFocus?.();
              if (!target?.isConnected) return;
              event.preventDefault();
              target.focus();
            }}
          >
            <div className={cls(styles.head)}>
              <Head title={props.title} lead={props.lead} subtitle={props.subtitle} />
              <Radix.Close asChild>
                <Button kind="ghost" iconOnly icon="x" aria-label={t("common.button.close")} />
              </Radix.Close>
            </div>
            {props.top}
            <div className={cls(styles.body)}>{props.children}</div>
          </Radix.Content>
        </Radix.Overlay>
      </Radix.Portal>
    </Radix.Root>
  );
}
