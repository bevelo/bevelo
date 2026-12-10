/**
 * Compatibility names over Bevelo's scroll area.
 */
import type { ScrollAreaApi, ScrollAreaScrollbar, ScrollAreaType } from "../scroll-area";
import { scrollAreaPrimitive } from "@bevelo/core";
import type { PrimitiveScrollAreaState } from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";

export interface ScrollAreaOptions {
  readonly type?: ScrollAreaType | undefined;
  readonly scrollHideDelay?: number | undefined;
  readonly stickToEnd?: boolean | undefined;
}
export type ScrollAreaState = PrimitiveScrollAreaState;
export type ScrollAreaPrimitive = typeof scrollAreaPrimitive;
export type ScrollAreaController = Controller<ScrollAreaApi>;
export type ScrollAreaScrollToEndState = { readonly visible: boolean };
export type ScrollAreaScrollbarProps = ComponentProps<
  typeof ScrollAreaScrollbar
>;
export type ScrollAreaThumbState = {
  readonly orientation: "vertical" | "horizontal";
  readonly dragging: boolean;
};
