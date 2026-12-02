// The composition surface for `AspectRatio` on Solid: a root that publishes the primitive
// and one component per part. A host that wants the kit's whole element uses
// `AspectRatio` from its wrapper; this file is for the host that places the pieces
// itself.
//
// Every part's tag and attributes come from the primitive's own slot definitions,
// so this file never hard-codes markup the component owns. In this surface a
// content part renders when the host renders it; option-driven presence (a
// dismissible alert, a retry with a handler) stays on the slot, and the wrapper
// applies the schema's other conditions.
//
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and `aspect-ratio` is
// still in its TARGETS. Plan W4-41 moves emission onto the primitive; until then
// the generator refuses to overwrite this file because it carries no
// `@generated` marker.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { aspectRatioPrimitive } from "@bevelo/core";
import type { PrimitiveAspectRatioOptions } from "@bevelo/core";
import type { JSX } from "solid-js";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type AspectRatioRootPartProps = HeadlessRootProps<PrimitiveAspectRatioOptions> & {
  readonly children?: JSX.Element;
};

const parts = createParts(aspectRatioPrimitive, {
  frame: {},
});

/** The composition root: it creates the instance and renders the root part. */
export const AspectRatioRootPart = parts.Root;

export const {
  Frame: AspectRatioFramePart,
} = parts;
/** The `frame` part. */
