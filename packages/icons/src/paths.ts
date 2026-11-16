// The icons themselves: a name, and the path data for a 24x24 box.
//
// This module holds no code and imports nothing. An icon is a value a caller can
// read, copy into a fixture, or hand to an adapter that does not know this
// package exists — which is why the data is here and the svg description is in
// index.ts. Nothing in the file is React, DOM, or a component.
//
// Geometry rules the set follows, so an icon can be swapped without redrawing the
// surface around it:
//
// - the canvas is 24x24 and the artwork lives inside 2..22, so a stroke never
//   clips at the edge;
// - strokes are open shapes drawn for a 1.75 stroke with round caps and joins, so
//   a path is a centre line, never an outline of the visible shape;
// - vertices sit on whole or half pixels; a shape that is symmetric is symmetric
//   about x=12 or y=12 exactly.
//
// A path is written as SVG path data, never as markup: `icon()` decides how it is
// painted, and this file decides only where the line goes.
//
// @stable — follows semver.

/** One subpath of an icon: SVG path data, and whether it also paints a fill.
 *
 * Plain data is the common case. The object form exists for `star-filled`, whose
 * "filled" meaning is a solid body rather than a closed outline; a per-path flag
 * is the smallest way to say that without changing the paint rules for all 53
 * other icons. */
export type IconPath = string | { readonly d: string; readonly fill: true };

/** The icon data. Keys are the public names; the order is the order `icons`
 * exposes, so a picker that renders the whole set is stable between calls. */
export const ICON_PATHS = {
  check: ["M4 12.5l5 5L20 6.5"],
  "chevron-down": ["M6 9l6 6 6-6"],
  "chevron-up": ["M6 15l6-6 6 6"],
  "chevron-left": ["M15 6l-6 6 6 6"],
  "chevron-right": ["M9 6l6 6-6 6"],
  "chevrons-left": ["M11 7l-5 5 5 5", "M18 7l-5 5 5 5"],
  "chevrons-right": ["M6 7l5 5-5 5", "M13 7l5 5-5 5"],
  close: ["M6 6l12 12", "M18 6l-12 12"],
  plus: ["M12 5v14", "M5 12h14"],
  minus: ["M5 12h14"],
  search: ["M3 11a8 8 0 1 0 16 0 8 8 0 1 0-16 0", "M21 21l-4.3-4.3"],
  menu: ["M4 7h16", "M4 12h16", "M4 17h16"],
  "more-horizontal": ["M5 12h.01", "M12 12h.01", "M19 12h.01"],
  "more-vertical": ["M12 5h.01", "M12 12h.01", "M12 19h.01"],
  "arrow-left": ["M19 12H5", "M12 19l-7-7 7-7"],
  "arrow-right": ["M5 12h14", "M12 5l7 7-7 7"],
  "arrow-up": ["M12 19V5", "M5 12l7-7 7 7"],
  "arrow-down": ["M12 5v14", "M19 12l-7 7-7-7"],
  "arrow-up-right": ["M7 17 17 7", "M8 7h9v9"],
  star: ["M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"],
  "star-filled": [
    { d: "M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z", fill: true },
  ],
  heart: [
    "M20.3 5.7a5 5 0 0 0-7.1 0L12 6.9l-1.2-1.2a5 5 0 0 0-7.1 7.1L12 21l8.3-8.2a5 5 0 0 0 0-7.1z",
  ],
  info: [
    "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0",
    "M12 11v5",
    "M12 7.5h.01",
  ],
  warning: ["M12 3.5l9 16H3z", "M12 10v4", "M12 17h.01"],
  error: ["M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0", "M9 9l6 6", "M15 9l-6 6"],
  success: ["M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0", "M8 12.5l2.5 2.5 5.5-6"],
  calendar: ["M4 5h16v15H4z", "M8 3v4", "M16 3v4", "M4 10h16"],
  clock: ["M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0", "M12 7v5l3.5 2"],
  trash: [
    "M3 6h18",
    "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
    "M5 6v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6",
    "M10 11v6",
    "M14 11v6",
  ],
  edit: ["M15.5 4.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z", "M14 6l4 4"],
  copy: [
    "M8 8V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-3",
    "M4 8h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z",
  ],
  download: [
    "M12 3v12",
    "M7 10l5 5 5-5",
    "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
  ],
  upload: [
    "M12 15V3",
    "M7 8l5-5 5 5",
    "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
  ],
  "external-link": [
    "M15 3h6v6",
    "M10 14 21 3",
    "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
  ],
  eye: [
    "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z",
    "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  ],
  "eye-off": [
    "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z",
    "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
    "M4 4l16 16",
  ],
  lock: ["M5 11h14a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z", "M8 11V8a4 4 0 0 1 8 0v3"],
  unlock: [
    "M5 11h14a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z",
    "M8 11V8a4 4 0 0 1 7.6-1.8",
  ],
  user: ["M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2", "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0"],
  users: [
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
    "M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
    "M17 3.5a4 4 0 0 1 0 7.5",
    "M22 21v-2a4 4 0 0 0-3-3.9",
  ],
  settings: [
    "M4 7h4",
    "M12 7h8",
    "M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
    "M4 17h6",
    "M14 17h6",
    "M14 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  ],
  filter: ["M4 5h16l-6 7v6l-4 2v-8z"],
  "sort-asc": ["M4 6h9", "M4 12h6", "M4 18h3", "M17 19V5", "M14 8l3-3 3 3"],
  "sort-desc": ["M4 6h3", "M4 12h6", "M4 18h9", "M17 5v14", "M14 16l3 3 3-3"],
  "grip-vertical": ["M9 5h.01", "M9 12h.01", "M9 19h.01", "M15 5h.01", "M15 12h.01", "M15 19h.01"],
  play: ["M7 5v14l13-7z"],
  pause: ["M9 5v14", "M15 5v14"],
  folder: ["M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"],
  file: [
    "M6 3h7l7 7v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
    "M13 3v4a2 2 0 0 0 2 2h5",
  ],
  refresh: ["M21 12a9 9 0 1 1-9-9c2.5 0 4.9 1 6.7 2.7L21 8", "M21 3v5h-5"],
  spinner: ["M21 12a9 9 0 1 1-9-9"],
  sun: [
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
    "M12 2v2",
    "M12 20v2",
    "M4.2 4.2l1.4 1.4",
    "M18.4 18.4l1.4 1.4",
    "M2 12h2",
    "M20 12h2",
    "M4.2 19.8l1.4-1.4",
    "M18.4 5.6l1.4-1.4",
  ],
  moon: ["M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"],
  monitor: [
    "M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
    "M9 21h6",
    "M12 17v4",
  ],
} as const satisfies Readonly<Record<string, readonly IconPath[]>>;

/** Every name the set has. Derived from the data so the two cannot drift. */
export type IconName = keyof typeof ICON_PATHS;
