// The composition surface for `Table`, on the headless adapter.
//
// A root that creates the instance and publishes it, and one component per
// `data-part` the component renders. A host that wants the kit's whole element
// uses `Table` from its wrapper; this file is for the host that places the pieces
// itself.
//
// The exported names and tags are the generated surface's: `TableRoot`,
// `TableCaption`, `TableHead` and `TableBody`. The tags come from the primitive's
// slots now, so the markup a part renders is the markup the composed wrapper
// renders for the same part. The root routes props by
// `tablePrimitive.optionNames`.
//
// The primitive also publishes `row`, `cell`, `column`, the selection controls
// and the empty-state parts. They are deliberately not exported here: a new name
// would be unreachable from the barrels this batch cannot edit, and a host that
// needs a row places the whole `Table`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { JSX } from "solid-js";
import { tablePrimitive } from "@ui-kit/core/primitives/table";
import { createParts } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export interface TableRootProps {
  readonly [prop: string]: unknown;
  readonly children?: JSX.Element;
}

const parts = createParts(tablePrimitive, {
  root: "table",
  caption: "caption",
  head: "thead",
  body: "tbody",
});

/** The composition root: it creates the instance and renders the root part. */
export const TableRoot = parts.Root;

/** The `caption` part. */
export const TableCaption = parts.Caption;

/** The `head` part. */
export const TableHead = parts.Head;

/** The `body` part. */
export const TableBody = parts.Body;
