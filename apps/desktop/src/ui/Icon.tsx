import type { ReactNode } from "react";
import { cls } from "./cls";
import styles from "./Icon.module.css";

// Line icons on a 24 grid; the stroke width is the --icon-stroke token (see Icon.module.css).
// The full set arrives with task C07; this is what the application shell needs.
const SETTINGS_TEETH =
  "M10.1 4.9 L10.5 2.5 L13.5 2.5 L13.9 4.9 L15.7 5.6 L17.6 4.2 L19.8 6.4 L18.4 8.3 L19.1 10.1 L21.5 10.5 L21.5 13.5 L19.1 13.9 L18.4 15.7 L19.8 17.6 L17.6 19.8 L15.7 18.4 L13.9 19.1 L13.5 21.5 L10.5 21.5 L10.1 19.1 L8.3 18.4 L6.4 19.8 L4.2 17.6 L5.6 15.7 L4.9 13.9 L2.5 13.5 L2.5 10.5 L4.9 10.1 L5.6 8.3 L4.2 6.4 L6.4 4.2 L8.3 5.6Z";

const SHAPES = {
  dashboard: <path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z" />,
  profiles: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c0-4 3-6 7-6s7 2 7 6" />
    </>
  ),
  wallets: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="3" />
      <path d="M3 10h18M16 14.5h2" />
    </>
  ),
  exchanges: <path d="M5 8h13l-3-3M19 16H6l3 3" />,
  projects: <path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" />,
  runs: <path d="M8 5l11 7-11 7z" />,
  plugins: <path d="M9 4v4M15 4v4M7 8h10v4a5 5 0 01-10 0zM12 17v3" />,
  log: <path d="M6 4h9l3 3v13H6zM9 11h6M9 15h6" />,
  settings: (
    <>
      <path d={SETTINGS_TEETH} />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof SHAPES;

export const ICON_NAMES = Object.keys(SHAPES) as IconName[];

export function Icon(props: { name: IconName; className?: string | undefined }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cls(styles.icon, props.className)}>
      {SHAPES[props.name]}
    </svg>
  );
}
