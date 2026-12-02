// The composition surface for `Direction`: a root that publishes the primitive
// and the direction part. A host that wants the kit's whole element uses
// `Direction` from its wrapper; this file is for the host that places the pieces
// itself.
//
// `direction` and the composition root are the same slot in the primitive: the
// view-based component marks its root `data-part="direction"`, so both names
// carry the provider's attributes and neither is invented here.
//
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and `direction`
// is still in its TARGETS. Plan W4-41 moves emission onto the primitive; until
// then the generator refuses to overwrite this file because it carries no
// `@generated` marker.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { directionPrimitive } from "@bevelo/core";
import type { PrimitiveDirectionOptions } from "@bevelo/core";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type DirectionRootPartProps = HeadlessRootProps<PrimitiveDirectionOptions> & {
  readonly children?: ReactNode;
};

const parts = createParts(directionPrimitive, {
  direction: {},
});

/** The composition root: it creates the instance and renders the root part. */
export const DirectionRootPart = parts.Root;

export const { Direction: DirectionSurfacePart } = parts;

/** The `direction` part. */
