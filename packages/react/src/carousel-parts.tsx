// The composition surface for `Carousel`: a root that publishes the instance
// and one component per part the primitive describes. A host that wants the
// kit's whole element uses `Carousel` from its wrapper; this file is for the
// host that places the pieces itself.
//
// `CarouselRegionPart` is the root under the view-based component's part name: the
// region was always the root element, so a composed surface and a composed
// region are the same node. `CarouselSlidePart`, `CarouselTilePart` and `CarouselDotPart`
// are repeated parts and take `index`.
//
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and the
// primitive is the surface now. It carries no `@generated` marker, which is how
// the generator knows not to overwrite it (plan W4-41).
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { carouselPrimitive } from "@bevelo/core/primitives/carousel";
import type { PrimitiveCarouselOptions } from "@bevelo/core/primitives/carousel";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type CarouselRootPartProps = HeadlessRootProps<PrimitiveCarouselOptions> & {
  readonly children?: ReactNode;
};

const parts = createParts(carouselPrimitive, {
  viewport: {},
  track: {},
  slide: {},
  tile: {},
  previous: {},
  next: {},
  autoplay: {},
  dots: {},
  dot: {},
  progress: {},
});

/** The composition root: it creates the instance and renders the region part. */
export const CarouselRootPart = parts.Root;

/** The region under the view-based component's part name. */
export const CarouselRegionPart = parts.Root;

/** The `viewport` part: the clipping box. */
export const CarouselViewportPart = parts.Viewport;

/** The `track` part: the translated rail. */
export const CarouselTrackPart = parts.Track;

/** The `slide` part; address one with `index`. */
export const CarouselSlidePart = parts.Slide;

/** The `tile` part inside a slide; address one with `index`. */
export const CarouselTilePart = parts.Tile;

/** The `previous` control. */
export const CarouselPreviousPart = parts.Previous;

/** The `next` control. */
export const CarouselNextPart = parts.Next;

/** The play/pause control, present only when autoplay is configured. */
export const CarouselAutoplayPart = parts.Autoplay;

/** The `dots` group. */
export const CarouselDotsPart = parts.Dots;

/** The `dot` part; address one with `index`. */
export const CarouselDotPart = parts.Dot;

/** The decorative progress bar. */
export const CarouselProgressPart = parts.Progress;
