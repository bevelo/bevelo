// The composition surface for `Table`, on the headless adapter.
//
// A root that creates the instance and publishes it, and one component per
// `data-part` the component renders. A host that wants the kit's whole element
// uses `Table` from its wrapper; this file is for the host that places the
// pieces itself.
//
// The exported names and tags are the generated surface's: `TableRootPart`,
// `TableCaptionPart`, `TableHeadPart` and `TableBodyPart`. The tags come from the primitive's
// slots now, so the markup a part renders is the markup the composed wrapper
// renders for the same part. The root routes props by
// `tablePrimitive.optionNames`.
//
// The primitive also publishes `row`, `cell`, `column`, the selection controls
// and the empty-state parts. They are deliberately not exported here: the kit's
// barrels are shared files this batch cannot edit, so a new export would be
// reachable from no import path. A host that needs a row places the whole
// `Table`, whose row markup is already the kit's.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { ReactNode } from "react";
import { tablePrimitive } from "@bevelo/core/primitives/table";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type TableRootPartProps = HeadlessRootPropsOf<typeof tablePrimitive>;

const parts = createParts(tablePrimitive, {
  root: "table",
  caption: "caption",
  head: "thead",
  body: "tbody",
});

/** The composition root: it creates the instance and renders the root part. */
export const TableRootPart = Object.assign(parts.Root, { displayName: "TableRootPart" }) as (
  props: TableRootPartProps,
) => ReactNode;

/** The `caption` part. */
export const TableCaptionPart = parts.Caption;

/** The `head` part. */
export const TableHeadPart = parts.Head;

/** The `body` part. */
export const TableBodyPart = parts.Body;
