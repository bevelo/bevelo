/**
 * Compatibility names over Bevelo's accordion.
 *
 * The row state is what an item's header, trigger and panel each receive: the
 * item's own value, label, open state and disabled flag, plus the tab stop the
 * trigger takes.
 */
import type { AccordionPanel } from "../accordion";
import type { AccordionHeader } from "../accordion";
import type { AccordionItem } from "../accordion";
import type { AccordionTrigger } from "../accordion";
import { accordionPrimitive } from "@bevelo/core";
import type {
  AccordionChangeReason,
  PrimitiveAccordionApi,
  PrimitiveAccordionOptions,
  PrimitiveAccordionState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";

/** What an item's header, trigger or panel hands its render function. */
export interface AccordionItemState {
  readonly value: string;
  readonly label: string;
  readonly open: boolean;
  readonly state: "open" | "closed";
  readonly disabled: boolean;
  readonly index: number;
  readonly [key: string]: unknown;
}

export type AccordionOptions = PrimitiveAccordionOptions;
export type AccordionState = PrimitiveAccordionState;
export type AccordionApi = PrimitiveAccordionApi;
export type AccordionPrimitive = typeof accordionPrimitive;
export type AccordionValueChangeReason = AccordionChangeReason;
export type AccordionChangeOptions = {
  readonly reason?: AccordionChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type AccordionController = Controller<PrimitiveAccordionApi>;
export type AccordionHeaderState = AccordionItemState & { readonly level: string };
export type AccordionTriggerState = AccordionItemState & { readonly tabStop?: boolean };
export type AccordionPanelState = AccordionItemState & { readonly content?: unknown };
export type AccordionItemProps = ComponentProps<typeof AccordionItem>;
export type AccordionHeaderProps = ComponentProps<typeof AccordionHeader>;
export type AccordionTriggerProps = ComponentProps<typeof AccordionTrigger>;
export type AccordionPanelProps = ComponentProps<typeof AccordionPanel>;
