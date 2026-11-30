/**
 * @stable
 */
import { createElement, Fragment } from "react";
import type { ReactNode, Ref } from "react";
import type { Child } from "@ui-kit/core";
import { scrollAreaPrimitive } from "@ui-kit/core/primitives/scroll-area";
import type {
  PrimitiveScrollAreaApi,
  ScrollAreaOrientation,
  ScrollPosition,
} from "@ui-kit/core/primitives/scroll-area";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import { contentOf } from "./slot-content";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

// A scroll area on the headless path.
//
// The primitive owns the geometry, the coalescing frame, the drag and the
// keyboard; React owns every element. Two seams stay in this file because they
// need a live node:
//
// - the viewport ref hands the primitive the element it scrolls (`attach`), so
//   `scrollTo`, `position` and the frame's measurement have something to read;
// - a ResizeObserver re-measures when the box changes, which is the one event
//   the primitive cannot hear from attributes.
//
// The markup is the view-based component's, element for element: a
// `role=region` root, the viewport with its inner content wrapper, one bar per
// axis with the thumb inside it, and the corner when both bars exist.
//
// `ref` is the region's element. The component's instance API (`scrollTo`,
// `scrollToEnd`, `position`, `sync`) is reached through a controller from
// `createScrollAreaController()` passed as the `controller` prop.

export type ScrollAreaProps = {
  /** Axes that may scroll, and therefore get a bar. */
  orientation?: ScrollAreaOrientation | undefined;
  /** Thickness of both bars, in pixels. */
  scrollbarSize?: number | undefined;
  /** Accessible name of the scrolling region. */
  label?: string | undefined;
  /** The content that scrolls: React nodes, or a description list. */
  children?: ReactNode | readonly Child[] | undefined;
  /** Reports the position once per frame, after the browser has settled it. */
  onScroll?: ((position: ScrollPosition) => void) | undefined;
  /** The viewport's id. Generated when absent. */
  id?: string | undefined;
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The region's element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`scrollTo`, `scrollToEnd`, `position`, `sync`) while mounted. */
  controller?: Controller<PrimitiveScrollAreaApi>;
};

export function ScrollArea(props: ScrollAreaProps): ReactNode {
  const handle = usePrimitive(scrollAreaPrimitive, {
    orientation: props.orientation ?? "vertical",
    scrollbarSize: props.scrollbarSize ?? 8,
    label: props.label ?? "",
    id: props.id ?? "",
    ...(props.onScroll === undefined ? {} : { onScroll: props.onScroll }),
  });
  const api = handle.api;
  useControllerAttach(props.controller, api);
  const capture = props.ref;

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // conditional, and a part the shape excludes renders null.
  const content = usePart(handle as never, "content", {
    children: contentOf(props.children),
  });
  const viewport = usePart(handle as never, "viewport", {
    children: content,
  });
  const thumbX = usePart(handle as never, "thumb", {}, undefined, { scope: "x" });
  const barX = usePart(handle as never, "scrollbar", { children: thumbX }, undefined, { scope: "x" });
  const thumbY = usePart(handle as never, "thumb", {}, undefined, { scope: "y" });
  const barY = usePart(handle as never, "scrollbar", { children: thumbY }, undefined, { scope: "y" });
  const corner = usePart(handle as never, "corner", {});

  return usePart(
    handle as never,
    "root",
    {
      ref: capture,
      children: createElement(Fragment, null, viewport, barX, barY, corner),
    },
    props.render as never,
  ) as ReactNode;
}

export { ScrollAreaContent, ScrollAreaCorner } from "./scroll-area-parts";
export type { ScrollAreaRootProps } from "./scroll-area-parts";

/** A controller for a `ScrollArea`: its api, once the region is mounted. */
export function createScrollAreaController(): Controller<PrimitiveScrollAreaApi> {
  return createController<PrimitiveScrollAreaApi>();
}
