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
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  more: (
    <>
      <circle cx="5.5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="18.5" cy="12" r="1" />
    </>
  ),
  refresh: <path d="M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5" />,
  eye: (
    <>
      <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  "eye-off": (
    <>
      <path d="M3 3l18 18M10.6 6.2A9.7 9.7 0 0112 6c6.5 0 10 6 10 6a17 17 0 01-3.2 3.9M6.6 7.6A16.6 16.6 0 002 12s3.5 6 10 6c1.5 0 2.8-.3 4-.8" />
      <path d="M9.9 9.9a3 3 0 004.2 4.2" />
    </>
  ),
  "chevron-down": <path d="M6 9l6 6 6-6" />,
  "chevron-right": <path d="M9 6l6 6-6 6" />,
  "arrow-left": <path d="M19 12H5M11 6l-6 6 6 6" />,
  alert: (
    <>
      <path d="M12 4l9 16H3z" />
      <path d="M12 10v4M12 17h.01" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  minus: <path d="M6 12h12" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6L6 18" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
  file: <path d="M6 3h8l4 4v14H6zM14 3v4h4" />,
  folder: <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2.5" />
      <path d="M16 8V6.5A2.5 2.5 0 0013.5 4h-7A2.5 2.5 0 004 6.5v7A2.5 2.5 0 006.5 16H8" />
    </>
  ),
  circle: <circle cx="12" cy="12" r="8" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2.5" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof SHAPES;

export const ICON_NAMES = Object.keys(SHAPES) as IconName[];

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
      {SHAPES[props.name]}
    </svg>
  );
}
