// The icon set: line icons on a 24 grid, the names, order and shapes of the prototype (prototype/icons.js; the
// test compares them element by element). `minus` is our own, for the mixed state of a checkbox. Shapes are data,
// drawn by Icon.tsx; the stroke width is the --icon-stroke token (Icon.module.css).

export type IconPart =
  | readonly ["path", { readonly d: string }]
  | readonly ["circle", { readonly cx: string; readonly cy: string; readonly r: string }]
  | readonly ["rect", Readonly<Record<"x" | "y" | "width" | "height", string> & { rx?: string }>];

const p = (d: string): IconPart => ["path", { d }];
const c = (cx: number, cy: number, r: number): IconPart => [
  "circle",
  { cx: String(cx), cy: String(cy), r: String(r) },
];
function r(x: number, y: number, width: number, height: number, rx?: number): IconPart {
  const box = { x: String(x), y: String(y), width: String(width), height: String(height) };
  return ["rect", rx === undefined ? box : { ...box, rx: String(rx) }];
}

export const ICON_SHAPES = {
  dashboard: [p("M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z")],
  profiles: [c(12, 8, 3.5), p("M5 20c0-4 3-6 7-6s7 2 7 6")],
  wallets: [r(3, 6, 18, 13, 3), p("M3 10h18M16 14.5h2")],
  exchanges: [p("M5 8h13l-3-3M19 16H6l3 3")],
  projects: [p("M12 3l9 5-9 5-9-5zM3 13l9 5 9-5")],
  runs: [p("M8 5l11 7-11 7z")],
  plugins: [p("M9 4v4M15 4v4M7 8h10v4a5 5 0 01-10 0zM12 17v3")],
  log: [p("M6 4h9l3 3v13H6zM9 11h6M9 15h6")],
  settings: [
    p(
      "M10.1 4.9 L10.5 2.5 L13.5 2.5 L13.9 4.9 L15.7 5.6 L17.6 4.2 L19.8 6.4 L18.4 8.3 L19.1 10.1 L21.5 10.5 L21.5 13.5 L19.1 13.9 L18.4 15.7 L19.8 17.6 L17.6 19.8 L15.7 18.4 L13.9 19.1 L13.5 21.5 L10.5 21.5 L10.1 19.1 L8.3 18.4 L6.4 19.8 L4.2 17.6 L5.6 15.7 L4.9 13.9 L2.5 13.5 L2.5 10.5 L4.9 10.1 L5.6 8.3 L4.2 6.4 L6.4 4.2 L8.3 5.6Z",
    ),
    c(12, 12, 3),
  ],
  eye: [p("M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"), c(12, 12, 3)],
  "eye-off": [
    p(
      "M3 3l18 18M10.6 6.2A9.7 9.7 0 0112 6c6.5 0 10 6 10 6a17 17 0 01-3.2 3.9M6.6 7.6A16.6 16.6 0 002 12s3.5 6 10 6c1.5 0 2.8-.3 4-.8",
    ),
    p("M9.9 9.9a3 3 0 004.2 4.2"),
  ],
  copy: [
    r(8, 8, 12, 12, 2.5),
    p("M16 8V6.5A2.5 2.5 0 0013.5 4h-7A2.5 2.5 0 004 6.5v7A2.5 2.5 0 006.5 16H8"),
  ],
  check: [p("M5 12.5l4.5 4.5L19 7.5")],
  alert: [p("M12 4l9 16H3z"), p("M12 10v4M12 17h.01")],
  info: [c(12, 12, 9), p("M12 11v5M12 8h.01")],
  x: [p("M6 6l12 12M18 6L6 18")],
  "chevron-down": [p("M6 9l6 6 6-6")],
  "chevron-right": [p("M9 6l6 6-6 6")],
  "arrow-left": [p("M19 12H5M11 6l-6 6 6 6")],
  lock: [r(5, 11, 14, 9, 2.5), p("M8 11V8a4 4 0 018 0v3")],
  key: [c(8, 15, 4), p("M11 12l8-8M16 7l3 3M14 9l2 2")],
  file: [p("M6 3h8l4 4v14H6z"), p("M14 3v4h4")],
  download: [p("M12 4v11M7 11l5 5 5-5M5 20h14")],
  more: [c(5.5, 12, 1), c(12, 12, 1), c(18.5, 12, 1)],
  trash: [p("M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13")],
  edit: [p("M4 20h4L19 9l-4-4L4 16zM13 7l4 4")],
  folder: [p("M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z")],
  shield: [p("M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z")],
  refresh: [p("M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5")],
  plus: [p("M12 5v14M5 12h14")],
  wifi: [p("M3 9a14 14 0 0118 0M6 12.5a9.5 9.5 0 0112 0M9 16a5 5 0 016 0M12 19.5h.01")],
  pause: [p("M8 5v14M16 5v14")],
  stop: [r(6, 6, 12, 12, 2)],
  layout: [r(3, 3, 18, 18, 3), p("M3 9h18M9 9v12")],
  grip: [c(9, 6, 1), c(15, 6, 1), c(9, 12, 1), c(15, 12, 1), c(9, 18, 1), c(15, 18, 1)],
  resize: [p("M20 10v10H10M20 15l-5 5M20 20")],
  "arrow-right": [p("M5 12h14M13 6l6 6-6 6")],
  sliders: [p("M4 7h9M17 7h3M4 17h3M11 17h9"), c(15, 7, 2), c(9, 17, 2)],
  mail: [r(3, 5, 18, 14, 3), p("M3.5 7.5l8.5 6 8.5-6")],
  phone: [r(7, 3, 10, 18, 3), p("M11 18h2")],
  at: [c(12, 12, 3.5), p("M15.5 12v1.5a2.5 2.5 0 005 0V12a8.5 8.5 0 10-3.4 6.8")],
  message: [p("M4 6a3 3 0 013-3h10a3 3 0 013 3v8a3 3 0 01-3 3h-5l-5 4v-4a3 3 0 01-3-3z")],
  send: [p("M21 3L10 14M21 3l-7 18-4-7-7-4z")],
  code: [p("M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16")],
  link: [
    p(
      "M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1",
    ),
  ],
  search: [c(11, 11, 6.5), p("M16 16l4.5 4.5")],
  globe: [c(12, 12, 9), p("M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18")],
  users: [
    c(9, 8, 3),
    p("M3 19c0-3.3 2.7-5 6-5s6 1.7 6 5M16 5.5a3 3 0 010 5.5M18 14.5c1.8.6 3 2 3 4.5"),
  ],
  circle: [c(12, 12, 8)],
  clock: [c(12, 12, 9), p("M12 7v5l3 2")],
  minus: [p("M6 12h12")],
} satisfies Record<string, readonly IconPart[]>;
