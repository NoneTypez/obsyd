import type { ButtonHTMLAttributes, ReactNode } from "react";
import styles from "./Button.module.css";
import { cls } from "./cls";
import { Icon, type IconName } from "./Icon";
import { Spinner } from "./Spinner";

interface CommonProps {
  kind?: "default" | "primary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  block?: boolean;
  /** Shows a spinner, marks the button busy and disables it. */
  loading?: boolean;
}

type TextButton = CommonProps & {
  iconOnly?: false;
  icon?: IconName;
  /** A picture in place of the icon, for example an exchange logo (prototype `.btn > .logo`). */
  lead?: ReactNode;
  children: ReactNode;
};
// An icon-only button has no text, so the types demand its accessible name.
type IconButton = CommonProps & {
  iconOnly: true;
  icon: IconName;
  "aria-label": string;
  lead?: never;
  children?: never;
};

type NativeProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children" | "type">;

export type ButtonProps = (TextButton | IconButton) & NativeProps & { type?: "button" | "submit" };

/** The one button of the interface: primary, default, ghost or danger, with an icon and a busy state. */
export function Button(props: ButtonProps) {
  const {
    kind = "default",
    size = "md",
    block,
    loading,
    icon,
    iconOnly,
    lead,
    children,
    type = "button",
    ...native
  } = props;
  return (
    <button
      {...native}
      type={type}
      disabled={native.disabled || loading}
      aria-busy={loading ? true : undefined}
      className={cls(
        styles.btn,
        kind !== "default" && styles[kind],
        size === "lg" && styles.lg,
        size === "sm" && styles.sm,
        block && styles.block,
        iconOnly && styles.iconOnly,
      )}
    >
      {loading ? <Spinner /> : icon ? <Icon name={icon} size={iconOnly ? "md" : "sm"} /> : lead}
      {children ? <span>{children}</span> : null}
    </button>
  );
}
