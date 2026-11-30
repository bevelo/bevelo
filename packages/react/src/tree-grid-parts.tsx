// The composition surface for `TreeGrid`, on the headless adapter.
//
// A root that creates the instance and publishes it, and one component per
// `data-part` the component renders. A host that wants the kit's whole element
// uses `TreeGrid` from its wrapper; this file is for the host that places the
// pieces itself.
//
// The exported names and tags are the generated surface's: `TreeGridRoot`,
// `TreeGridCaption`, `TreeGridHead` and `TreeGridBody`. The tags come from the
// primitive's slots now, so the markup a part renders is the markup the composed
// wrapper renders for the same part. The root routes props by
// `treeGridPrimitive.optionNames`.
//
// The primitive also publishes the rows, cells, twisty and empty-state parts.
// They are deliberately not exported here: the kit's barrels are shared files
// this batch cannot edit, so a new export would be reachable from no import
// path. A host that needs a row places the whole `TreeGrid`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { ReactNode } from "react";
import { treeGridPrimitive } from "@ui-kit/core/primitives/tree-grid";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type TreeGridRootProps = HeadlessRootPropsOf<typeof treeGridPrimitive>;

const parts = createParts(treeGridPrimitive, {
  root: "table",
  caption: "caption",
  head: "thead",
  body: "tbody",
});

/** The composition root: it creates the instance and renders the root part. */
export const TreeGridRoot = Object.assign(parts.Root, { displayName: "TreeGridRoot" }) as (
  props: TreeGridRootProps,
) => ReactNode;

/** The `caption` part. */
export const TreeGridCaption = parts.Caption;

/** The `head` part. */
export const TreeGridHead = parts.Head;

/** The `body` part. */
export const TreeGridBody = parts.Body;
