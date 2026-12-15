// The composition surface for `Carousel`: a root that publishes the instance
// and one component per part the primitive describes. A host that wants the
// kit's whole element uses `Carousel` from its wrapper; this file is for the
// host that places the pieces itself.
//
// `CarouselRegionPart` is the root under the `region` part name: the region is
// the root element, so a composed surface and a composed region are the same
// node. `CarouselSlidePart`, `CarouselTilePart` and `CarouselDotPart` are
// repeated parts and take `index`.
//
// Hand-written: it carries no `@generated` marker, so scripts/generate-parts.mjs
// leaves it alone.
//
// @experimental — may change in any minor release.

import { carouselPrimitive } from "@bevelo/core/primitives/carousel";
import type { PrimitiveCarouselOptions } from "@bevelo/core/primitives/carousel";
import type { ReactNode } from "react";
import { createParts } from "./headless";
import type { HeadlessRootProps } from "./headless";

/** Props for the composition root: the whole component's options, plus children. */
export type CarouselRootPartProps = HeadlessRootProps<PrimitiveCarouselOptions> & {
  readonly children?: ReactNode;
};

const parts = /* @__PURE__ */ createParts(carouselPrimitive, {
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

/** The root, under the `region` part name. */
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
