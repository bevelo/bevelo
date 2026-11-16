/**
 * @stable
 */
import { carousel } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Carousel = createReactComponent(carousel);

/** Props for `Carousel`. */
export type CarouselProps = PropsOfComponent<typeof Carousel>;
