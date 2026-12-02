// A separator — the Solid headless path.
//
// The primitive owns the role, orientation and name; Solid owns the element. One
// `<div>`, with no container: a separator sits between two inline areas, and a
// wrapper would add a block-level node between them.
//
// @stable — follows semver.

import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { separatorPrimitive } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";

export type SeparatorProps = {
  orientation?: "horizontal" | "vertical";
  /** A line that is only decoration: no role, no ARIA. Defaults to semantic. */
  decorative?: boolean;
  /** The accessible name of a semantic separator. Ignored when decorative. */
  label?: string;
  class?: string;
  style?: JSX.CSSProperties | string;
  id?: string;
  ref?: unknown;
} & Record<`data-${string}`, string | number | boolean | undefined>;

export function Separator(props: SeparatorProps): JSX.Element {
  const [options, element] = splitProps(props, [
    "orientation",
    "decorative",
    "label",
  ]);
  const handle = usePrimitive(separatorPrimitive, () => ({
    ...(options.orientation === undefined ? {} : { orientation: options.orientation }),
    ...(options.decorative === undefined ? {} : { decorative: options.decorative }),
    ...(options.label === undefined ? {} : { label: options.label }),
  }));
  return usePart(handle as never, "root", () => element as Record<string, unknown>);
}
