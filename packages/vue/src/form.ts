// The hidden form carrier for the choice primitives (switch, checkbox, radio):
// the kernel describes an `<input type=checkbox>` with `defaultChecked` as the
// initial state, but the field must track live state for a form submission to
// post the current value. Vue has no controlled-input warning the way React
// does, yet the initial-state attribute still must not win over the live one,
// so this renders the part with `defaultChecked` dropped and `checked` bound
// as a live property.
//
// Internal: not exported from any public subpath.

import { h } from "vue";
import type { VNodeChild } from "vue";
import type { PrimitivePart } from "@bevelo/core";
import type { HeadlessHandle } from "./headless";
import type { PrimitiveOptions } from "@bevelo/core";

/** The input part as a vnode with live checked state, or null when absent. */
export function hiddenInputPart<Options extends PrimitiveOptions, State, Api>(
  handle: HeadlessHandle<Options, State, Api>,
  key: string,
  address?: number | { index?: number; scope?: string },
  extra?: Readonly<Record<string, unknown>>,
): VNodeChild {
  const part = handle.part("input", address) as
    | PrimitivePart<{ checked?: boolean; indeterminate?: boolean }>
    | undefined;
  if (part === undefined) return null;
  const props: Record<string, unknown> = { key };
  for (const [name, value] of Object.entries(part.attrs)) {
    if (name === "defaultChecked" || value === undefined || value === false) continue;
    props[name] = value;
  }
  // Attributes the wrapper adds to the carrier the primitive does not describe,
  // such as `required` on a switch.
  Object.assign(props, extra);
  // Vue patches `checked` and `indeterminate` as properties on an input.
  props["checked"] = part.state?.checked === true;
  if (part.state?.indeterminate !== undefined) {
    props["indeterminate"] = part.state.indeterminate === true;
  }
  // The primitive's own listeners — above all `change`, which is how the native
  // shape reads the toggle — bind like any other part's. Dropping them strands
  // the machine: the box would paint but never answer.
  for (const [event, listener] of Object.entries(part.on)) {
    if (typeof listener === "function") {
      props["on" + event.charAt(0).toUpperCase() + event.slice(1)] = listener;
    }
  }
  return h(part.tag, props);
}
