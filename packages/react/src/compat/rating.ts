/**
 * Compatibility names over Bevelo's rating.
 */
import type { RatingApi } from "../rating";
import { ratingPrimitive } from "@bevelo/core";
import type {
  PrimitiveRatingOptions,
  PrimitiveRatingState,
  RatingRadiosChangeReason,
} from "@bevelo/core";
import type { Controller } from "../controller";

export type RatingOptions = PrimitiveRatingOptions;
export type RatingState = PrimitiveRatingState;
export type RatingPrimitive = typeof ratingPrimitive;
export type RatingValueChangeReason = RatingRadiosChangeReason;
export type RatingChangeOptions = {
  readonly reason?: RatingRadiosChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type RatingController = Controller<RatingApi>;
