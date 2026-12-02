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
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and the
// primitive is the surface now. It carries no `@generated` marker, which is how
// the generator knows not to overwrite it (plan W4-41).
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { resizablePrimitive } from "@bevelo/core/primitives/resizable";
import type { PrimitiveResizableOptions } from "@bevelo/core/primitives/resizable";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type ResizableRootPartProps = HeadlessRootProps<PrimitiveResizableOptions> & {
  readonly children?: ReactNode;
};

const parts = createParts(resizablePrimitive, {
  panel: {},
  handle: {},
});

/** The composition root: it creates the instance and renders the root part. */
export const ResizableRootPart = parts.Root;

/** The `panel` part; address one with `index`. */
export const ResizablePanelPart = parts.Panel;

/** The `handle` part; address one with `index`. */
export const ResizableHandlePart = parts.Handle;

/** The root under the view-based component's part name. */
export const ResizableSurfacePart = parts.Root;
