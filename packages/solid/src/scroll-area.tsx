// A scroll area on Solid's headless path.
//
// The primitive owns the geometry, the coalescing frame, the drag and the
// keyboard; Solid owns every element. Two seams stay here because they need a
// live node: the viewport ref feeds the adapter channel the primitive consumes
// (`attach`), and a ResizeObserver re-measures when the box changes.
//
// The markup: a
// `role=region` root, the viewport with its inner content wrapper, one bar per
// axis with the thumb inside it, and the corner when both bars exist.
//
// @stable — follows semver.

import type { JSX } from "solid-js";
import type { Child } from "@bevelo/core";
import { scrollAreaPrimitive } from "@bevelo/core/primitives/scroll-area";
import type {
  PrimitiveScrollAreaApi,
  ScrollAreaOrientation,
  ScrollPosition,
} from "@bevelo/core/primitives/scroll-area";
import { scrollAreaControllerMethods } from "@bevelo/core";
import type { ScrollAreaControllerMethods, ScrollAreaExtent } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** The imperative half of a `ScrollArea`: the primitive's api plus the edge answers and `scrollToStart`. */
export type ScrollAreaApi = PrimitiveScrollAreaApi & ScrollAreaControllerMethods;

/** A controller for a `ScrollArea`: its api, once the region is mounted. */
export function createScrollAreaController(): Controller<ScrollAreaApi> {
  return createController<ScrollAreaApi>();
}
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";
import { descriptionNodes } from "./headless-props";

export interface ScrollAreaProps {
  /** Axes that may scroll, and therefore get a bar. */
  orientation?: ScrollAreaOrientation;
  /** Thickness of both bars, in pixels. */
  scrollbarSize?: number;
  /** Accessible name of the scrolling region. */
  label?: string;
  /** The content that scrolls: Solid nodes, or a description list. */
  children?: JSX.Element | readonly Child[];
  /** Reports the position once per frame, after the browser has settled it. */
  onScroll?: (position: ScrollPosition) => void;
  /** The viewport's id. Generated when absent. */
  id?: string;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** Scrollbar visibility mode, published as `data-type` for the stylesheet. */
  type?: "hover" | "scroll" | "auto" | "always";
  /** Text direction of the region. */
  dir?: "ltr" | "rtl";
  /** Receives the component's api while mounted. */
  controller?: Controller<ScrollAreaApi>;
}

/** A node-valued prop as Solid content: a description list, or nodes as they are. */
function contentOf(value: JSX.Element | readonly Child[] | undefined): JSX.Element {
  if (value === undefined) {
    return undefined;
  }
  return Array.isArray(value)
    ? descriptionNodes(value as readonly Child[])
    : (value as JSX.Element);
}

export function ScrollArea(props: ScrollAreaProps): JSX.Element {
  const handle = usePrimitive(scrollAreaPrimitive, () => ({
    orientation: props.orientation ?? "vertical",
    scrollbarSize: props.scrollbarSize ?? 8,
    label: props.label ?? "",
    id: props.id ?? "",
    ...(props.onScroll === undefined ? {} : { onScroll: props.onScroll }),
  }));

  // Every part is read once: a `when`-excluded part renders nothing, and Solid's
  // elements keep their identity across state changes.
  const raw = handle.api as unknown as PrimitiveScrollAreaApi;
  useControllerAttach(
    props.controller,
    Object.create(
      raw,
      Object.getOwnPropertyDescriptors(scrollAreaControllerMethods(raw, () => handle.state() as unknown as ScrollAreaExtent)),
    ) as ScrollAreaApi,
  );

  const content = usePart(handle, "content", () => ({
    children: contentOf(props.children),
  }));
  const viewport = usePart(handle, "viewport", () => ({
    children: content,
  }));
  const bar = (axis: "x" | "y"): JSX.Element => {
    const thumb = usePart(handle, "thumb", () => ({}), undefined, { scope: axis });
    return usePart(handle, "scrollbar", () => ({ children: thumb }), undefined, { scope: axis });
  };
  const barX = bar("x");
  const barY = bar("y");
  const corner = usePart(handle, "corner", {});

  return usePart(
    handle,
    "root",
    () => ({
      ...(props.type === undefined ? {} : { "data-type": props.type }),
      ...(props.dir === undefined ? {} : { dir: props.dir }),
      children: [viewport, barX, barY, corner],
    }),
    props.render,
  );
}
