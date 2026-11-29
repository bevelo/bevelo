/**
 * @stable
 */
import { createElement, Fragment, useCallback, useMemo, useRef } from "react";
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
import { createScrollAreaChannel } from "@ui-kit/dom";
import { usePart, usePrimitive } from "./headless";
import { contentOf } from "./slot-content";
import { useIsomorphicLayoutEffect } from "./primitive";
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

  // The viewport node: the channel measures it and `scrollTo` writes through it.
  // The callback is stable, so the only cost of the adapter's per-render ref
  // chaining is re-attaching the same node, which `attach` treats as a no-op.
  const viewportNode = useRef<HTMLElement | null>(null);
  const trackNodes = useRef<Record<"x" | "y", HTMLElement | null>>({ x: null, y: null });
  const thumbNodes = useRef<Record<"x" | "y", HTMLElement | null>>({ x: null, y: null });
  const channel = useMemo(
    () =>
      createScrollAreaChannel({
        viewport: () => viewportNode.current,
        track: (axis) => trackNodes.current[axis],
        thumb: (axis) => thumbNodes.current[axis],
      }),
    [],
  );
  const attachViewport = useCallback((node: unknown) => {
    viewportNode.current = node instanceof HTMLElement ? node : null;
  }, []);
  useIsomorphicLayoutEffect(() => {
    api.attach(channel);
    return () => {
      api.attach(null);
    };
  }, [api, channel]);
  // One measurement on mount and one per box change. A content change that
  // leaves the viewport's box alone is the host's to report with `sync()`, as
  // it was for the view-based component.
  useIsomorphicLayoutEffect(() => {
    const node = viewportNode.current;
    if (node === null) {
      return;
    }
    api.sync();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      api.sync();
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [api]);

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // conditional, and a part the shape excludes renders null.
  const content = usePart(handle as never, "content", {
    children: contentOf(props.children),
  });
  const viewport = usePart(handle as never, "viewport", {
    ref: attachViewport,
    children: content,
  });
  const thumbX = usePart(
    handle as never,
    "thumb",
    {
      ref: (node: unknown) => {
        thumbNodes.current.x = node instanceof HTMLElement ? node : null;
      },
    },
    undefined,
    { scope: "x" },
  );
  const barX = usePart(
    handle as never,
    "scrollbar",
    {
      ref: (node: unknown) => {
        trackNodes.current.x = node instanceof HTMLElement ? node : null;
      },
      children: thumbX,
    },
    undefined,
    { scope: "x" },
  );
  const thumbY = usePart(
    handle as never,
    "thumb",
    {
      ref: (node: unknown) => {
        thumbNodes.current.y = node instanceof HTMLElement ? node : null;
      },
    },
    undefined,
    { scope: "y" },
  );
  const barY = usePart(
    handle as never,
    "scrollbar",
    {
      ref: (node: unknown) => {
        trackNodes.current.y = node instanceof HTMLElement ? node : null;
      },
      children: thumbY,
    },
    undefined,
    { scope: "y" },
  );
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
