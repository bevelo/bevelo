// The composition surface for `Resizable`: a root that publishes the instance
// and one component per part the primitive describes. A host that wants the
// kit's whole element uses `Resizable` from its wrapper; this file is for the
// host that places the pieces itself.
//
// `ResizableSurfacePart` is the root under the component's own part name: the
// primitive marks its group `data-part="resizable"`, so a composed surface and
// a composed root are the same element. `ResizablePanelPart` and `ResizableHandlePart`
// are repeated parts and take `index`.
//
// Hand-written: it carries no `@generated` marker, so scripts/generate-parts.mjs
// leaves it alone.
//
// @experimental — may change in any minor release.

import { resizablePrimitive } from "@bevelo/core/primitives/resizable";
import type { PrimitiveResizableOptions } from "@bevelo/core/primitives/resizable";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type ResizableRootPartProps = HeadlessRootProps<PrimitiveResizableOptions> & {
  readonly children?: ReactNode;
};

const parts = /* @__PURE__ */ createParts(resizablePrimitive, {
  panel: {},
  handle: {},
});

/** The composition root: it creates the instance and renders the root part. */
export const ResizableRootPart = parts.Root;

/** The `panel` part; address one with `index`. */
export const ResizablePanelPart = parts.Panel;

/** The `handle` part; address one with `index`. */
export const ResizableHandlePart = parts.Handle;

/** The root under the component's own part name, `resizable`. */
export const ResizableSurfacePart = parts.Root;
