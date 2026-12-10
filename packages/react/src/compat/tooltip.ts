/**
 * Compatibility names over Bevelo's tooltip.
 */
import type { TooltipContentState } from "../tooltip";
import { tooltipPrimitive } from "@bevelo/core";
import type {
  PrimitiveTooltipApi,
  PrimitiveTooltipOptions,
} from "@bevelo/core";

export type TooltipOptions = PrimitiveTooltipOptions;
export type TooltipApi = PrimitiveTooltipApi;
export type TooltipPrimitive = typeof tooltipPrimitive;
export type TooltipPayloadChangeReason =
  | "trigger-hover"
  | "trigger-focus"
  | "trigger-press"
  | "imperative";
export type TooltipTriggerState = TooltipContentState;
export type TooltipArrowState = TooltipContentState;
export type TooltipShortcutState = TooltipContentState;
