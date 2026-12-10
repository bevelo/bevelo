/**
 * Compatibility names over Bevelo's carousel.
 */
import type { CarouselPrevious } from "../carousel";
import type { CarouselIndicator } from "../carousel";
import type { CarouselStepState } from "../carousel";
import type { CarouselApi } from "../carousel";
import { carouselPrimitive } from "@bevelo/core";
import type { PrimitiveCarouselOptions, PrimitiveCarouselState } from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";

export type CarouselOptions = PrimitiveCarouselOptions;
export type CarouselState = PrimitiveCarouselState;
export type CarouselPrimitive = typeof carouselPrimitive;
export type CarouselController = Controller<CarouselApi>;
export type CarouselNextState = CarouselStepState;
export type CarouselPreviousState = CarouselStepState;
export type CarouselControlProps = ComponentProps<
  typeof CarouselPrevious
>;
export type CarouselIndicatorProps = ComponentProps<
  typeof CarouselIndicator
>;
