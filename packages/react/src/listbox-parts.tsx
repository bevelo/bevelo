// The composition surface for `Listbox`, on the headless adapter.
//
// A root that creates the instance and publishes it, and one component per
// `data-part` the component renders. A host that wants the kit's whole element
// uses `Listbox` from its wrapper; this file is for the host that places the
// pieces itself.
//
// The exported names and tags are the generated surface's: `ListboxRoot`,
// `ListboxIcon` and `ListboxIndicator`. The tags come from the primitive's
// slots now, so the markup a part renders is the markup the composed wrapper
// renders for the same part. `index`/`scope` select a repetition (one icon or
// indicator per row), and the root routes props by `listboxPrimitive.optionNames`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { listboxPrimitive } from "@bevelo/core";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type ListboxRootProps = HeadlessRootPropsOf<typeof listboxPrimitive>;

const parts = createParts(listboxPrimitive, {
  root: "div",
  icon: "span",
  indicator: "span",
});

/** The composition root: it creates the instance and renders the root part. */
export const ListboxRoot = Object.assign(parts.Root, { displayName: "ListboxRoot" });

/** The `icon` part. */
export const ListboxIcon = parts.Icon;

/** The `indicator` part. */
export const ListboxIndicator = parts.Indicator;
