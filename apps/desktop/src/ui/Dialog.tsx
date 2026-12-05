import * as Radix from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { cls } from "./cls";
import styles from "./Dialog.module.css";
import { Icon, type IconName } from "./Icon";

/** Open state of a Radix dialog: controlled, uncontrolled, or both left out. */
export interface OpenProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Opens the dialog; the focus returns to it on close. */
  trigger?: ReactNode;
}

/** Only the given props reach Radix (exact optional properties). */
export function rootProps(props: OpenProps): Radix.DialogProps {
  return {
    ...(props.open === undefined ? {} : { open: props.open }),
    ...(props.defaultOpen === undefined ? {} : { defaultOpen: props.defaultOpen }),
    ...(props.onOpenChange === undefined ? {} : { onOpenChange: props.onOpenChange }),
  };
}

export interface DialogProps extends OpenProps {
  icon: IconName;
  tone?: "default" | "danger";
  title: string;
  body: string;
  /** Between the text and the buttons, for example a field. */
  children?: ReactNode;
  footer: ReactNode;
  /** The focus goes to the first control on open (default); the reference board turns it off for still shots. */
  autoFocus?: boolean;
  /** `md` is the prototype `.dialog--wide` (the wallet generation), `xl` the wide dialog of the export (kit
   * `.dialog--xl`); the default is the narrow one. */
  size?: "sm" | "md" | "xl";
  /** Taller than the window: the dialog scrolls inside and keeps its buttons in view (kit `.dialog--tall`). */
  tall?: boolean;
  /**
   * Where the focus goes on close when no `trigger` opened the dialog (a page opened it): Radix returns the focus
   * only to its own trigger, as `Drawer` does.
   */
  returnFocus?: () => HTMLElement | null | undefined;
}

/** A button that closes the dialog it is in. */
export function DialogClose(props: { children: ReactNode }) {
  return <Radix.Close asChild>{props.children}</Radix.Close>;
}

/**
 * A modal dialog: plain or destructive, with an icon, a title, a text and buttons. Focus stays inside, Esc
 * closes it, the focus returns to the opener. It enters softly and leaves at once (05-Interactions).
 */
export function Dialog(props: DialogProps) {
  // A reference state opens without moving the focus to a control (no ring in the shot), but the focus still goes
  // into the box itself: otherwise the trap has nothing to hold and the first Tab leaves for the page (Z02).
  const keepFocus = (event: Event) => {
    if (props.autoFocus !== false) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
  };
  return (
    <Radix.Root {...rootProps(props)}>
      {props.trigger ? <Radix.Trigger asChild>{props.trigger}</Radix.Trigger> : null}
      <Radix.Portal>
        <Radix.Overlay className={cls(styles.overlay)}>
          <div className={cls(styles.scrim)} aria-hidden="true" />
          <Radix.Content
            className={cls(styles.dialog)}
            data-tone={props.tone ?? "default"}
            data-size={props.size ?? "sm"}
            data-tall={props.tall ? "" : undefined}
            onOpenAutoFocus={keepFocus}
            onCloseAutoFocus={(event) => {
              const target = props.returnFocus?.();
              if (!target?.isConnected) return;
              event.preventDefault();
              target.focus();
            }}
          >
            <div className={cls(styles.icon)}>
              <Icon name={props.icon} />
            </div>
            <Radix.Title className={cls(styles.title)}>{props.title}</Radix.Title>
            <Radix.Description className={cls(styles.body)}>{props.body}</Radix.Description>
            {props.children}
            <div className={cls(styles.footer)}>{props.footer}</div>
          </Radix.Content>
        </Radix.Overlay>
      </Radix.Portal>
    </Radix.Root>
  );
}
