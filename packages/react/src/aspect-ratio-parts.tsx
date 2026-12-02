// The composition surface for `AspectRatio`: a root that publishes the primitive
// and the frame part. A host that wants the kit's whole element uses
// `AspectRatio` from its wrapper; this file is for the host that places the
// pieces itself.
//
// `frame` and the composition root are the same slot in the primitive: the
// view-based component marks its root `data-part="frame"`, so a composed root
// and a composed frame both carry the frame's attributes and neither name is
// invented here. The content part is available to a host that places the frame
// itself and wants the component's own content element.
//
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and
// `aspect-ratio` is still in its TARGETS. Plan W4-41 moves emission onto the
// primitive; until then the generator refuses to overwrite this file because it
// carries no `@generated` marker.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { aspectRatioPrimitive } from "@bevelo/core";
import type { PrimitiveAspectRatioOptions } from "@bevelo/core";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type AspectRatioRootPartProps = HeadlessRootProps<PrimitiveAspectRatioOptions> & {
  readonly children?: ReactNode;
};

const parts = createParts(aspectRatioPrimitive, {
  frame: {},
});

/** The composition root: it creates the instance and renders the root part. */
export const AspectRatioRootPart = parts.Root;

export const { Frame: AspectRatioFramePart } = parts;

/** The `frame` part. */
