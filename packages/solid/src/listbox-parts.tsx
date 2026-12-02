// The composition surface for `Listbox` on the headless adapter.
//
// `ListboxRootPart` creates the instance and provides it; each part reads the
// primitive's slot for that name off the same instance, so the markup a part
// renders is the markup the composed wrapper renders for it. `index`/`scope`
// select a repetition (one icon or indicator per row), and the root routes props
// by `listboxPrimitive.optionNames`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.
import { listboxPrimitive } from "@bevelo/core";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type ListboxRootPartProps = HeadlessRootPropsOf<typeof listboxPrimitive>;

const parts = createParts(listboxPrimitive, {
  root: "div",
  icon: "span",
  indicator: "span",
});

/** The composition root: it creates the instance and renders the root part. */
export const ListboxRootPart = parts.Root;

/** The `icon` part. */
export const ListboxIconPart = parts.Icon;

/** The `indicator` part. */
export const ListboxIndicatorPart = parts.Indicator;
