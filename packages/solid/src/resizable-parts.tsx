// The composition surface for `Resizable` on Solid: `ResizableRoot` creates the
// instance and provides it; each part is the primitive's element.
//
// `ResizableSurface` is the root under the view-based component's part name: the
// group was always the root element, so a composed surface and a composed root
// are the same node. `ResizablePanel` and `ResizableHandle` are repeated parts
// and take `index`.
//
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and the
// primitive is the surface now. It carries no `@generated` marker, which is how
// the generator knows not to overwrite it (plan W4-41).
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { resizablePrimitive } from "@ui-kit/core/primitives/resizable";
import { createParts } from "./headless";

const parts = createParts(resizablePrimitive, {
  panel: {},
  handle: {},
});

/** The composition root: it creates the instance and renders the root part. */
export const ResizableRoot = parts.Root;

/** The `panel` part; address one with `index`. */
export const ResizablePanel = parts.Panel;

/** The `handle` part; address one with `index`. */
export const ResizableHandle = parts.Handle;

/** The root under the view-based component's part name. */
export const ResizableSurface = parts.Root;
