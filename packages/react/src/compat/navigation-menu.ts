// Compatibility type names for this entry.

import { navigationMenuPrimitive } from "@bevelo/core";
import type {
  PrimitiveNavigationMenuApi,
  PrimitiveNavigationMenuChangeOptions,
  PrimitiveNavigationMenuDismissReason,
  PrimitiveNavigationMenuOptions,
  PrimitiveNavigationMenuState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type {
  NavigationMenuIndicator,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuLinkIcon,
  NavigationMenuTrigger,
  NavigationMenuViewport,
} from "../navigation-menu";

export type NavigationMenuApi = PrimitiveNavigationMenuApi;
export type NavigationMenuChangeOptions = PrimitiveNavigationMenuChangeOptions;
export type NavigationMenuController = Controller<PrimitiveNavigationMenuApi>;
export type NavigationMenuOptions = PrimitiveNavigationMenuOptions;
export type NavigationMenuPrimitive = typeof navigationMenuPrimitive;
export type NavigationMenuState = PrimitiveNavigationMenuState;
export type NavigationMenuOrientation = "horizontal" | "vertical";
export type NavigationMenuMotion = "from-start" | "from-end" | "to-start" | "to-end";
export type NavigationMenuValueChangeReason =
  | "trigger-hover"
  | "trigger-press"
  | "escape-key"
  | "close-press"
  | "outside-press"
  | "focus-out"
  | "link-press"
  | "find-in-page"
  | "imperative";
export type NavigationMenuContentState = PrimitiveNavigationMenuState;
export type NavigationMenuIndicatorProps = ComponentProps<typeof NavigationMenuIndicator>;
export type NavigationMenuIndicatorState = PrimitiveNavigationMenuState;
export type NavigationMenuItemProps = ComponentProps<typeof NavigationMenuItem>;
export type NavigationMenuItemState = PrimitiveNavigationMenuState;
export type NavigationMenuLinkIconProps = ComponentProps<typeof NavigationMenuLinkIcon>;
export type NavigationMenuLinkIconState = PrimitiveNavigationMenuState;
export type NavigationMenuLinkProps = ComponentProps<typeof NavigationMenuLink>;
export type NavigationMenuLinkState = PrimitiveNavigationMenuState;
export type NavigationMenuListState = PrimitiveNavigationMenuState;
export type NavigationMenuTriggerProps = ComponentProps<typeof NavigationMenuTrigger>;
export type NavigationMenuTriggerState = PrimitiveNavigationMenuState;
export type NavigationMenuViewportProps = ComponentProps<typeof NavigationMenuViewport>;
export type NavigationMenuViewportState = PrimitiveNavigationMenuState;

export type { PrimitiveNavigationMenuDismissReason };
