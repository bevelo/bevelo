/**
 * Compatibility names over Bevelo's tabs.
 *
 * A part's state is the tablist's state: every tab, panel and indicator sees
 * the selection, the direction and the disabled flag the primitive owns.
 */
import type { TabsTabIcon } from "../tabs";
import type { TabsPanel } from "../tabs";
import type { TabsTab } from "../tabs";
import { tabsPrimitive } from "@bevelo/core";
import type {
  PrimitiveTabsApi,
  PrimitiveTabsChangeReason,
  PrimitiveTabsDirection,
  PrimitiveTabsOptions,
  PrimitiveTabsState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";

export type TabsOptions = PrimitiveTabsOptions;
export type TabsState = PrimitiveTabsState;
export type TabsApi = PrimitiveTabsApi;
export type TabsPrimitive = typeof tabsPrimitive;
export type TabsValueChangeReason = PrimitiveTabsChangeReason;
export type TabsDirection = PrimitiveTabsDirection;
export type TabsOrientation = "horizontal" | "vertical";
export type TabsChangeOptions = {
  readonly reason?: PrimitiveTabsChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type TabsController = Controller<PrimitiveTabsApi>;
export type TabsListState = PrimitiveTabsState;
export type TabsTabState = PrimitiveTabsState;
export type TabsTabIconState = PrimitiveTabsState;
export type TabsPanelState = PrimitiveTabsState;
export type TabsIndicatorState = PrimitiveTabsState;
export type TabsTabProps = ComponentProps<typeof TabsTab>;
export type TabsTabIconProps = ComponentProps<typeof TabsTabIcon>;
export type TabsPanelProps = ComponentProps<typeof TabsPanel>;
