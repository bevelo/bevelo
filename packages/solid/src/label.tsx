// A label — the Solid headless path.
//
// The primitive owns the `<label>` attributes and the click guard (built by the
// same `labelParts` producer `field` and `native-select` use); Solid owns the
// element. The markup is the one the view-based wrapper rendered — a `<label>`
// with `for`, `data-required`, `data-disabled`, the words as its text and the
// required marker (aria-hidden) next to them — minus the adapter's container.
//
// Every reader is reactive: the words, the association and the marker all follow
// their props in place.
//
// @stable — follows semver.

import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { labelPrimitive } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";

export type LabelProps = {
  /** The visible words. Never includes the marker: that is added for you. */
  label?: string;
  /** The id of the control the label is for. */
  for?: string;
  required?: boolean;
  disabled?: boolean;
  class?: string;
  style?: JSX.CSSProperties | string;
  /** The label element's own id, for a control's `aria-labelledby`. */
  id?: string;
  ref?: unknown;
} & Record<`data-${string}`, string | number | boolean | undefined>;

export function Label(props: LabelProps): JSX.Element {
  const [options, element] = splitProps(props, [
    "label",
    "for",
    "required",
    "disabled",
  ]);
  const handle = usePrimitive(labelPrimitive, () => ({
    ...(options.label === undefined ? {} : { label: options.label }),
    ...(options.for === undefined ? {} : { for: options.for }),
    ...(options.required === undefined ? {} : { required: options.required }),
    ...(options.disabled === undefined ? {} : { disabled: options.disabled }),
  }));
  const state = () =>
    handle.state() as { text?: string; marker?: string; required?: boolean };

  // The primitive hides the marker while the label is optional; usePart's own
  // Show renders nothing then, so the call is unconditional.
  const marker = usePart(handle as never, "marker", () => ({
    children: <>{state().marker ?? "*"}</>,
  }));

  return usePart(handle as never, "root", () => ({
    ...(element as Record<string, unknown>),
    children: (
      <>
        {state().text ?? ""}
        {marker}
      </>
    ),
  }));
}
