// The composition surface for `Tree`, on the headless adapter.
//
// A root that creates the instance and publishes it, and one component per
// `data-part` the component renders. A host that wants the kit's whole element
// uses `Tree` from its wrapper; this file is for the host that places the pieces
// itself.
//
// The exported names and tags are the generated surface's: `TreeRootPart`,
// `TreeIndicatorPart` and `TreeLabelPart`. `indicator` and `label` are repeated parts —
// one per visible row — so a composed host passes `index` to place a row's part;
// without one they render the first row's. The tags come from the primitive's
// slots now, so the markup a part renders is the markup the composed wrapper
// renders for the same part.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import type { ReactNode } from "react";
import { treePrimitive } from "@bevelo/core/primitives/tree";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type TreeRootPartProps = HeadlessRootPropsOf<typeof treePrimitive>;

const parts = createParts(treePrimitive, {
  root: "ul",
  row: "li",
  indicator: "span",
  label: "span",
});

/** The composition root: it creates the instance and renders the root part. */
export const TreeRootPart = Object.assign(parts.Root, { displayName: "TreeRootPart" }) as (
  props: TreeRootPartProps,
) => ReactNode;

/** The `indicator` part, one per branch; pass `index` to place a row's. */
export const TreeIndicatorPart = parts.Indicator;

/** The `label` part, one per row; pass `index` to place a row's. */
export const TreeLabelPart = parts.Label;
