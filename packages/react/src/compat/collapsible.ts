/**
 * Compatibility names over Bevelo's collapsible.
 */
import type { CollapsiblePanel } from "../collapsible";
import type { CollapsibleTrigger } from "../collapsible";
import { collapsiblePrimitive } from "@bevelo/core";
import type {
  CollapsibleOpenChangeReason as BeveloCollapsibleOpenChangeReason,
  PrimitiveCollapsibleApi,
  PrimitiveCollapsibleOptions,
  PrimitiveCollapsibleState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";

export type CollapsibleOptions = PrimitiveCollapsibleOptions;
export type CollapsibleState = PrimitiveCollapsibleState;
export type CollapsibleApi = PrimitiveCollapsibleApi;
export type CollapsiblePrimitive = typeof collapsiblePrimitive;
export type CollapsibleOpenChangeReason = BeveloCollapsibleOpenChangeReason;
export type CollapsibleChangeOptions = {
  readonly reason?: BeveloCollapsibleOpenChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type CollapsibleController = Controller<PrimitiveCollapsibleApi>;
export type CollapsibleTriggerState = PrimitiveCollapsibleState;
export type CollapsiblePanelState = PrimitiveCollapsibleState;
export type CollapsibleTriggerProps = ComponentProps<
  typeof CollapsibleTrigger
>;
export type CollapsiblePanelProps = ComponentProps<
  typeof CollapsiblePanel
>;
