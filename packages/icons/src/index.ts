// @ui-kit/icons — iconography as data, not a dependency.
//
// Every component that takes an `icon` prop takes a render description (core's
// `Child`). This package produces that description from a name: `icon("check")`
// returns an `svg` tree whose shape is the same one a component returns, so a
// button renders it without knowing anything about icons.
//
// Three consequences, and they are the reason the package looks the way it does:
//
// 1. No JSX and no framework. The output is a plain object; the web adapter and the
//    React adapter consume the same call, and neither is imported here.
// 2. No dependency at all. The description type is declared locally and is
//    structurally core's `Child`, so a consumer typed against core accepts it. A
//    `import type { Child } from "@ui-kit/core"` would have cost nothing at
//    runtime but would have made core and this package depend on each other as
//    soon as a component ships a default icon; keeping the package leaf-shaped is
//    what lets core, react and web each depend on it in one direction.
// 3. Paint is decided here, geometry in paths.ts. Size, stroke width, and the
//    decorative-or-labelled decision are the only things a caller sets.
//
// @stable — follows semver.

import { ICON_PATHS } from "./paths";
import type { IconName, IconPath } from "./paths";

export type { IconName, IconPath } from "./paths";

/** An element description: the same shape as core's `Description`, which is one
 * arm of its `Child`. Declared here so the package imports nothing.
 *
 * `attrs` is a plain record and `children` is a list of the same thing, so this
 * is assignable to `Child` in both adapters and can be inspected in a test
 * without a DOM. */
export interface IconDescription {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, string | number>>;
  readonly children?: readonly IconDescription[];
}

/** What a caller may change about one icon.
 *
 * Everything is optional because a default exists for all of it: an icon with no
 * options is the 16px decorative glyph a component wants inline with text. */
export interface IconOptions {
  /** Rendered width and height in px. Default 16. */
  size?: number;
  /** Accessible name. Present turns a decorative glyph into a labelled image. */
  label?: string;
  /** Stroke width in px. Default 1.75, the weight the path data is drawn for. */
  strokeWidth?: number;
}

const DEFAULT_SIZE = 16;
const DEFAULT_STROKE_WIDTH = 1.75;

/** Every icon name, in the order paths.ts declares them.
 *
 * Frozen and ordered so a picker can render the whole set without sorting it, and
 * so a caller cannot make the exported list disagree with the data. */
export const icons: readonly IconName[] = Object.freeze(
  Object.keys(ICON_PATHS) as IconName[],
);

/** The icon names, for a caller that wants a call rather than the constant.
 *
 * Returns the same frozen array `icons` holds, not a copy. */
export function iconNames(): readonly IconName[] {
  return icons;
}

/** Whether a runtime string is one of the names.
 *
 * The guard to reach for when a name arrives from data (`<Button icon={row.icon}>`):
 * `icon()` accepts only `IconName`, and this is what narrows a `string` to it.
 * `hasOwnProperty` rather than `in`, so `"toString"` is not an icon. */
export function hasIcon(name: string): name is IconName {
  return Object.hasOwn(ICON_PATHS, name);
}

/** One icon as a render description.
 *
 * `icon("check")` is decorative by default: `aria-hidden="true"`, no role, current
 * colour for both stroke and fill. Pass `label` when the icon is the only content
 * of a control — it switches to `role="img"` plus `aria-label`, because an
 * `aria-hidden` image inside a control with no text leaves the control unnamed. */
export function icon(name: IconName, options: IconOptions = {}): IconDescription {
  const paths: readonly IconPath[] | undefined = ICON_PATHS[name];
  if (paths === undefined) {
    throw new Error(`Unknown icon "${String(name)}": call hasIcon() before passing a runtime name.`);
  }

  const { size = DEFAULT_SIZE, strokeWidth = DEFAULT_STROKE_WIDTH } = options;
  const label = options.label?.trim() ?? "";

  const attrs: Record<string, string | number> = {
    viewBox: "0 0 24 24",
    width: size,
    height: size,
    fill: "none",
    stroke: "currentColor",
    "stroke-width": strokeWidth,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  };
  if (label === "") {
    attrs["aria-hidden"] = "true";
  } else {
    attrs.role = "img";
    attrs["aria-label"] = label;
  }

  return {
    tag: "svg",
    attrs,
    children: paths.map((path) => {
      const d = typeof path === "string" ? path : path.d;
      const pathAttrs: Record<string, string | number> = { d };
      if (typeof path !== "string" && path.fill) {
        // The stroke still applies, so the solid body keeps the same weight as
        // its outline neighbours instead of reading a size smaller.
        pathAttrs.fill = "currentColor";
      }
      return { tag: "path", attrs: pathAttrs };
    }),
  };
}
