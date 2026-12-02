// The composition surface for `Carousel` on Solid: `CarouselRoot` creates the
// instance and provides it; each part is the primitive's element.
//
// `CarouselRegion` is the root under the view-based component's part name: the
// region was always the root element, so a composed surface and a composed
// region are the same node. `CarouselSlide`, `CarouselTile` and `CarouselDot`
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
import { createParts } from "./headless";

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
export const CarouselRoot = parts.Root;

/** The region under the view-based component's part name. */
export const CarouselRegion = parts.Root;

/** The `viewport` part: the clipping box. */
export const CarouselViewport = parts.Viewport;

/** The `track` part: the translated rail. */
export const CarouselTrack = parts.Track;

/** The `slide` part; address one with `index`. */
export const CarouselSlide = parts.Slide;

/** The `tile` part inside a slide; address one with `index`. */
export const CarouselTile = parts.Tile;

/** The `previous` control. */
export const CarouselPrevious = parts.Previous;

/** The `next` control. */
export const CarouselNext = parts.Next;

/** The play/pause control, present only when autoplay is configured. */
export const CarouselAutoplay = parts.Autoplay;

/** The `dots` group. */
export const CarouselDots = parts.Dots;

/** The `dot` part; address one with `index`. */
export const CarouselDot = parts.Dot;

/** The decorative progress bar. */
export const CarouselProgress = parts.Progress;
