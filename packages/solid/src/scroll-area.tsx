// A scroll area on Solid's headless path.
//
// The primitive owns the geometry, the coalescing frame, the drag and the
// keyboard; Solid owns every element. Two seams stay here because they need a
// live node: the viewport ref feeds the adapter channel the primitive consumes
// (`attach`), and a ResizeObserver re-measures when the box changes.
//
// The markup is the view-based component's, element for element: a
// `role=region` root, the viewport with its inner content wrapper, one bar per
// axis with the thumb inside it, and the corner when both bars exist.
//
// @stable — follows semver.

import { createEffect, onCleanup } from "solid-js";
import type { JSX } from "solid-js";
import type { Child } from "@ui-kit/core";
import { scrollAreaPrimitive } from "@ui-kit/core/primitives/scroll-area";
import type {
  ScrollAreaOrientation,
  ScrollPosition,
} from "@ui-kit/core/primitives/scroll-area";
import { createScrollAreaChannel } from "@ui-kit/dom";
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

  // The viewport, tracks and thumbs stay adapter-owned; the primitive receives
  // one channel that measures and writes through them lazily.
  let viewportNode: HTMLElement | null = null;
  const trackNodes: Record<"x" | "y", HTMLElement | null> = { x: null, y: null };
  const thumbNodes: Record<"x" | "y", HTMLElement | null> = { x: null, y: null };
  const channel = createScrollAreaChannel({
    viewport: () => viewportNode,
    track: (axis) => trackNodes[axis],
    thumb: (axis) => thumbNodes[axis],
  });
  handle.api.attach(channel);
  onCleanup(() => {
    handle.api.attach(null);
  });
  const attach = (node: unknown): void => {
    viewportNode = node instanceof HTMLElement ? node : null;
  };
  // One measurement on mount and one per box change. A content change that
  // leaves the viewport's box alone is the host's to report with `sync()`, as
  // it was for the view-based component.
  createEffect(() => {
    const node = viewportNode;
    if (node === null) {
      return;
    }
    handle.api.sync();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      handle.api.sync();
    });
    observer.observe(node);
    onCleanup(() => {
      observer.disconnect();
    });
  });

  // Every part is read once: a `when`-excluded part renders nothing, and Solid's
  // elements keep their identity across state changes.
  const content = usePart(handle, "content", () => ({
    children: contentOf(props.children),
  }));
  const viewport = usePart(handle, "viewport", () => ({
    ref: attach,
    children: content,
  }));
  const bar = (axis: "x" | "y"): JSX.Element => {
    const thumb = usePart(handle, "thumb", () => ({
      ref: (node: unknown) => {
        thumbNodes[axis] = node instanceof HTMLElement ? node : null;
      },
    }), undefined, { scope: axis });
    return usePart(handle, "scrollbar", () => ({
      ref: (node: unknown) => {
        trackNodes[axis] = node instanceof HTMLElement ? node : null;
      },
      children: thumb,
    }), undefined, { scope: axis });
  };
  const barX = bar("x");
  const barY = bar("y");
  const corner = usePart(handle, "corner", {});

  return usePart(
    handle,
    "root",
    () => ({ children: [viewport, barX, barY, corner] }),
    props.render,
  );
}
