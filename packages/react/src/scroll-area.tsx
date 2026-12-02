/**
 * @stable
 */
import { createContext, createElement, Fragment, isValidElement, useContext, useMemo, useRef } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode, Ref } from "react";
import * as ScrollAreaParts from "./scroll-area-parts";
import type { Child } from "@bevelo/core";
import { scrollAreaPrimitive } from "@bevelo/core/primitives/scroll-area";
import type {
  PrimitiveScrollAreaApi,
  ScrollAreaOrientation,
  ScrollPosition,
} from "@bevelo/core/primitives/scroll-area";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { contentOf } from "./slot-content";
import { createPartPresenceContext, useAnnouncePart, usePartPresence } from "./part-presence";
import { mergeRefs, type PartElementProps, type PrimitiveState, type RenderProp } from "./primitive";

export type ScrollAreaApi = Omit<PrimitiveScrollAreaApi, "scrollToEnd"> & {
  isAtStart(): boolean;
  isAtEnd(): boolean;
  scrollToStart(options?: ScrollToOptions): void;
  scrollToEnd(options?: ScrollToOptions): void;
};

export type ScrollAreaType = "hover" | "scroll" | "auto" | "always";

type ScrollAreaRenderState = {
  readonly x: number;
  readonly y: number;
  readonly atStart: boolean;
  readonly atEnd: boolean;
};

type ScrollAreaHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;
const ScrollAreaCompoundContext = createContext<{
  readonly handle: ScrollAreaHandle;
  readonly viewportElRef: { current: HTMLElement | null };
} | null>(null);
const ScrollAreaPartPresence = createPartPresenceContext();
const ScrollAreaScrollbarAxisContext = createContext<"x" | "y" | null>(null);

export type ScrollAreaProps = {
  /** Axes that may scroll, and therefore get a bar. */
  orientation?: ScrollAreaOrientation | undefined;
  /** Thickness of both bars, in pixels. */
  scrollbarSize?: number | undefined;
  /** Accessible name of the scrolling region. */
  label?: string | undefined;
  /** Scrollbar visibility mode. */
  type?: ScrollAreaType | undefined;
  /** Text direction for RTL layout. */
  dir?: "ltr" | "rtl" | undefined;
  /** The content that scrolls: React nodes, description list, or render function. */
  children?: ReactNode | readonly Child[] | ((state: ScrollAreaRenderState) => ReactNode) | undefined;
  /** Reports the position once per frame, after the browser has settled it. */
  onScroll?: ((position: ScrollPosition) => void) | undefined;
  /** The viewport's id. Generated when absent. */
  id?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The region's element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api while mounted. */
  controller?: Controller<ScrollAreaApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

function hasScrollAreaCompound(node: ReactNode): boolean {
  if (
    node === null ||
    node === undefined ||
    typeof node === "boolean" ||
    typeof node === "string" ||
    typeof node === "number"
  ) {
    return false;
  }
  if (Array.isArray(node)) {
    return node.some((item) => hasScrollAreaCompound(item as ReactNode));
  }
  if (!isValidElement(node)) {
    return false;
  }
  if (
    node.type === ScrollAreaViewport ||
    node.type === ScrollAreaContent ||
    node.type === ScrollAreaScrollbar ||
    node.type === ScrollAreaCorner ||
    node.type === ScrollAreaParts.ScrollAreaContentPart ||
    node.type === ScrollAreaParts.ScrollAreaCornerPart
  ) {
    return true;
  }
  const nested = (node.props as { readonly children?: ReactNode } | null)?.children;
  return nested !== undefined && hasScrollAreaCompound(nested);
}

export function ScrollArea(props: ScrollAreaProps): ReactNode {
  const {
    orientation = "vertical",
    scrollbarSize = 8,
    label = "",
    id = "",
    onScroll,
    type,
    dir,
    children,
    render,
    ref: capture,
    controller,
    ...element
  } = props;

  const viewportElRef = useRef<HTMLElement | null>(null);
  const handle = usePrimitive(scrollAreaPrimitive, {
    orientation,
    scrollbarSize,
    label,
    id,
    ...(onScroll === undefined ? {} : { onScroll }),
  });
  const api = handle.api;
  const state = handle.state as {
    readonly x?: number;
    readonly y?: number;
    readonly clientWidth?: number;
    readonly clientHeight?: number;
    readonly scrollWidth?: number;
    readonly scrollHeight?: number;
  };
  const controllerApi = useMemo<ScrollAreaApi>(
    () => ({
      ...api,
      isAtStart: () => {
        const el = viewportElRef.current;
        if (el) return el.scrollTop <= 0 && el.scrollLeft <= 0;
        return (state.y ?? 0) <= 0 && (state.x ?? 0) <= 0;
      },
      isAtEnd: () => {
        const el = viewportElRef.current;
        if (el) {
          const maxY = Math.max(0, el.scrollHeight - el.clientHeight);
          const maxX = Math.max(0, el.scrollWidth - el.clientWidth);
          return el.scrollTop >= maxY - 1 && el.scrollLeft >= maxX - 1;
        }
        const maxY = Math.max(0, (state.scrollHeight ?? 0) - (state.clientHeight ?? 0));
        const maxX = Math.max(0, (state.scrollWidth ?? 0) - (state.clientWidth ?? 0));
        return (state.y ?? 0) >= maxY - 1 && (state.x ?? 0) >= maxX - 1;
      },
      scrollToStart: (options) => {
        const el = viewportElRef.current;
        if (el) el.scrollTo({ top: 0, left: 0, ...options });
        api.scrollTo({ x: 0, y: 0 });
      },
      scrollToEnd: (options) => {
        const el = viewportElRef.current;
        if (el) el.scrollTo({ top: el.scrollHeight, left: el.scrollWidth, ...options });
        api.scrollToEnd();
      },
    }),
    [api, state.x, state.y, state.clientWidth, state.clientHeight, state.scrollWidth, state.scrollHeight],
  );
  useControllerAttach(controller, controllerApi);
  const x = state.x ?? 0;
  const y = state.y ?? 0;
  const maxY = Math.max(0, (state.scrollHeight ?? 0) - (state.clientHeight ?? 0));
  const maxX = Math.max(0, (state.scrollWidth ?? 0) - (state.clientWidth ?? 0));
  const renderState: ScrollAreaRenderState = {
    x,
    y,
    atStart: y <= 0 && x <= 0,
    atEnd: y >= maxY && x >= maxX,
  };

  const isFnChildren = typeof children === "function";
  const resolvedChildren = isFnChildren ? children(renderState) : children;
  // The walk settles server markup and the first render; a part wrapped in a
  // host component announces itself once mounted.
  const [partsMounted, announcePart] = usePartPresence();
  const isCompound =
    isFnChildren || partsMounted || hasScrollAreaCompound(resolvedChildren as ReactNode);

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // conditional, and a part the shape excludes renders null.
  const content = usePart(handle as never, "content", {
    children: isCompound ? undefined : contentOf(resolvedChildren as ReactNode | readonly Child[]),
  });
  const viewport = usePart(handle as never, "viewport", {
    children: content,
  });
  const thumbX = usePart(handle as never, "thumb", {}, undefined, { scope: "x" });
  const barX = usePart(handle as never, "scrollbar", { children: thumbX }, undefined, { scope: "x" });
  const thumbY = usePart(handle as never, "thumb", {}, undefined, { scope: "y" });
  const barY = usePart(handle as never, "scrollbar", { children: thumbY }, undefined, { scope: "y" });
  const corner = usePart(handle as never, "corner", {});

  const root = usePart(
    handle as never,
    "root",
    {
      ...element,
      ...(dir === undefined ? {} : { dir }),
      ...(type === undefined ? {} : { "data-type": type }),
      ref: capture,
      children: isCompound
        ? (resolvedChildren as ReactNode)
        : createElement(Fragment, null, viewport, barX, barY, corner),
    },
    render as never,
  ) as ReactNode;

  return createElement(
    ScrollAreaPartPresence.Provider,
    { value: announcePart },
    createElement(
      ScrollAreaCompoundContext.Provider,
      { value: { handle: handle as unknown as ScrollAreaHandle, viewportElRef } },
      root,
    ),
  );
}

type ScrollAreaPartProps = ComponentPropsWithoutRef<"div"> & {
  readonly ref?: Ref<HTMLDivElement> | undefined;
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
};

export function ScrollAreaViewport({ render, children, ref, ...rest }: ScrollAreaPartProps): ReactNode {
  useAnnouncePart(ScrollAreaPartPresence);
  const ctx = useContext(ScrollAreaCompoundContext);
  if (ctx === null) {
    return createElement("div", { "data-part": "viewport", ref, ...rest }, children);
  }
  const mergedRef = ref ? mergeRefs(ctx.viewportElRef, ref) : ctx.viewportElRef;
  return usePart(
    ctx.handle as never,
    "viewport",
    children === undefined ? { ...rest, ref: mergedRef } : { ...rest, ref: mergedRef, children },
    render as never,
  );
}

export function ScrollAreaContent(props: ScrollAreaPartProps): ReactNode {
  useAnnouncePart(ScrollAreaPartPresence);
  const ctx = useContext(ScrollAreaCompoundContext);
  if (ctx === null) {
    return ScrollAreaParts.ScrollAreaContentPart(props as never);
  }
  const { render, children, ...rest } = props;
  return usePart(
    ctx.handle as never,
    "content",
    children === undefined ? rest : { ...rest, children },
    render as never,
  );
}

export function ScrollAreaScrollbar({
  orientation = "vertical",
  render,
  children,
  ...rest
}: ScrollAreaPartProps & { readonly orientation?: "vertical" | "horizontal" | undefined }): ReactNode {
  useAnnouncePart(ScrollAreaPartPresence);
  const ctx = useContext(ScrollAreaCompoundContext);
  const axis: "x" | "y" = orientation === "horizontal" ? "x" : "y";
  if (ctx === null) {
    return createElement(
      ScrollAreaScrollbarAxisContext.Provider,
      { value: axis },
      createElement("div", { "data-part": "scrollbar", "data-orientation": orientation, ...rest }, children),
    );
  }
  const bar = usePart(
    ctx.handle as never,
    "scrollbar",
    children === undefined ? rest : { ...rest, children },
    render as never,
    { scope: axis },
  );
  return createElement(ScrollAreaScrollbarAxisContext.Provider, { value: axis }, bar);
}

export function ScrollAreaThumb({ render, children, ...rest }: ScrollAreaPartProps): ReactNode {
  const ctx = useContext(ScrollAreaCompoundContext);
  const axis = useContext(ScrollAreaScrollbarAxisContext) ?? "y";
  if (ctx === null) {
    return createElement("div", { "data-part": "thumb", ...rest }, children);
  }
  return usePart(
    ctx.handle as never,
    "thumb",
    children === undefined ? rest : { ...rest, children },
    render as never,
    { scope: axis },
  );
}

export function ScrollAreaCorner(props: ScrollAreaPartProps): ReactNode {
  useAnnouncePart(ScrollAreaPartPresence);
  const ctx = useContext(ScrollAreaCompoundContext);
  if (ctx === null) {
    return ScrollAreaParts.ScrollAreaCornerPart(props as never);
  }
  const { render, children, ...rest } = props;
  return usePart(
    ctx.handle as never,
    "corner",
    children === undefined ? rest : { ...rest, children },
    render as never,
  );
}


/** A controller for a `ScrollArea`: its api, once the region is mounted. */
export function createScrollAreaController(): Controller<ScrollAreaApi> {
  return createController<ScrollAreaApi>();
}
