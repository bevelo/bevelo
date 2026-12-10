/**
 * Compatibility names over Bevelo's hover card.
 */
import type { HoverCardContentState } from "../hover-card";
import { hoverCardPrimitive } from "@bevelo/core";
import type {
  HoverPopupChangeReason,
  PrimitiveHoverCardApi,
  PrimitiveHoverCardOptions,
} from "@bevelo/core";
import type { Controller } from "../controller";

export type HoverCardOptions = PrimitiveHoverCardOptions;
export type HoverCardApi = PrimitiveHoverCardApi;
export type HoverCardPrimitive = typeof hoverCardPrimitive;
export type HoverCardController = Controller<PrimitiveHoverCardApi>;
export type HoverCardOpenChangeReason = HoverPopupChangeReason;
export type HoverCardPayloadChangeReason =
  | "trigger-hover"
  | "trigger-focus"
  | "trigger-press"
  | "imperative";
export type HoverCardTriggerState = HoverCardContentState;
export type HoverCardArrowState = HoverCardContentState;
