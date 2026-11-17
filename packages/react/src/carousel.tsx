/**
 * @stable
 */
import { carousel } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Carousel = createReactComponent(carousel);

/** Props for `Carousel`. */
export type CarouselProps = PropsOfComponent<typeof Carousel>;

export {
  CarouselAutoplay,
  CarouselDot,
  CarouselDots,
  CarouselNext,
  CarouselPrevious,
  CarouselProgress,
  CarouselRegion,
  CarouselSlide,
  CarouselTile,
  CarouselTrack,
  CarouselViewport,
} from "./carousel-parts";
export type { CarouselRootProps } from "./carousel-parts";
