/**
 * @stable
 */
import { createContext, createElement, useContext, useEffect, useReducer, useRef } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode, Ref } from "react";
import { scrollAreaViewPrimitive } from "@bevelo/core";
import type {
  PrimitiveScrollAreaViewApi,
  PrimitiveScrollAreaViewOptions,
  ScrollAreaViewPartState,
  ScrollAreaViewType,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

export type { ScrollAreaScrollOptions } from "@bevelo/core";

/** When the scrollbars show. */
export type ScrollAreaType = ScrollAreaViewType;

/** What a scroll area's controller does. */
export type ScrollAreaApi = Omit<PrimitiveScrollAreaViewApi, "view">;

/** What the root's render function and function children receive. */
export type ScrollAreaState = ScrollAreaViewPartState;

/** What a scrollbar's render function receives. */
export type ScrollAreaScrollbarState = {
  readonly orientation: "vertical" | "horizontal";
  /** Whether it should show now, by `type`. */
  readonly visible: boolean;
  readonly scrolling: boolean;
  readonly hovering: boolean;
  readonly dragging: boolean;
};

type Handle = HeadlessHandle<Record<string, unknown>, unknown, PrimitiveScrollAreaViewApi>;

const ScrollAreaContext = createContext<Handle | null>(null);
const OrientationContext = createContext<"vertical" | "horizontal">("vertical");

function useHandle(part: string): Handle {
  const handle = useContext(ScrollAreaContext);
  if (handle === null) {
    throw new Error(`ScrollArea${part} must be inside a ScrollArea.`);
  }
  return handle;
}

export type ScrollAreaProps = {
  /**
   * When the scrollbars show: "auto" whenever the content overflows, "always"
   * even when it does not, "scroll" while scrolling, and "hover" (the default)
   * while scrolling or while the pointer is over the scroll area. Each
   * scrollbar has `data-visible` while it should show.
   */
  type?: ScrollAreaType | undefined;
  /** How long scrollbars stay after they stop being needed, in ms, with "scroll" and "hover". Defaults to 600. */
  scrollHideDelay?: number | undefined;
  /**
   * Keeps the end in view while the content grows, like a chat: it starts at
   * the end and stays there. Scrolling toward the start lets go, and back at
   * the end it sticks again.
   */
  stickToEnd?: boolean | undefined;
  /** The parts, or a function of the root's state that returns them. */
  children?: ReactNode | ((state: ScrollAreaState) => ReactNode) | undefined;
  className?: string | ((state: ScrollAreaState) => string | undefined) | undefined;
  style?: CSSProperties | ((state: ScrollAreaState) => CSSProperties | undefined) | undefined;
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  ref?: Ref<HTMLElement> | undefined;
  /** Drives it from anywhere. Create one with `createScrollAreaController()`. */
  controller?: Controller<ScrollAreaApi> | undefined;
  dir?: "ltr" | "rtl" | undefined;
  id?: string | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/**
 * The root's state for a function child, recording which fields it read, so
 * the root renders again only when one of those changes. Scrolling between the
 * edges changes none of them and renders nothing.
 */
function useTrackedState(handle: Handle, tracking: boolean): ScrollAreaState | undefined {
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const read = useRef(new Set<keyof ScrollAreaState>());
  const shown = useRef<ScrollAreaState | undefined>(undefined);
  const current = (): ScrollAreaState => handle.part("root")?.state as unknown as ScrollAreaState;
  useEffect(() => {
    if (!tracking) {
      return undefined;
    }
    const check = (): void => {
      const before = shown.current;
      if (before === undefined) {
        return;
      }
      const now = current();
      for (const key of read.current) {
        if (now[key] !== before[key]) {
          rerender();
          return;
        }
      }
    };
    check();
    return handle.instance.subscribeLive(check);
  });
  if (!tracking) {
    return undefined;
  }
  const snapshot = current();
  shown.current = snapshot;
  read.current = new Set();
  const keys = read.current;
  return new Proxy(snapshot, {
    get(target, key) {
      if (typeof key === "string") {
        keys.add(key as keyof ScrollAreaState);
      }
      return target[key as keyof ScrollAreaState];
    },
  });
}

/**
 * Groups the parts. The scrollbars are placed against it.
 */
export function ScrollArea(props: ScrollAreaProps): ReactNode {
  const { type, scrollHideDelay, stickToEnd, controller, children, render, ref, ...element } = props;
  const options = { type, scrollHideDelay, stickToEnd } as PrimitiveScrollAreaViewOptions;
  const handle = usePrimitive(scrollAreaViewPrimitive, options) as unknown as Handle;
  useControllerAttach(controller, handle.api);
  const state = useTrackedState(handle, typeof children === "function");
  const root = usePart(
    handle as never,
    "root",
    {
      ...element,
      ref,
      children: typeof children === "function" ? children(state!) : children,
    },
    render as never,
  );
  return createElement(ScrollAreaContext.Provider, { value: handle }, root);
}

type ScrollAreaPartProps<State> = Omit<ComponentPropsWithoutRef<"div">, "className" | "style" | "children"> & {
  readonly ref?: Ref<HTMLDivElement> | undefined;
  readonly render?: RenderProp<PartElementProps<State>, State> | undefined;
  readonly className?: string | ((state: State) => string | undefined) | undefined;
  readonly style?: CSSProperties | ((state: State) => CSSProperties | undefined) | undefined;
  readonly children?: ReactNode | undefined;
};

function partProps(rest: Record<string, unknown>, children: ReactNode | undefined): Record<string, unknown> {
  return children === undefined ? rest : { ...rest, children };
}

/**
 * The native scroller. Keyboard, wheel, touch, find in page and screen readers scroll it.
 */
export function ScrollAreaViewport({ render, children, ...rest }: ScrollAreaPartProps<ScrollAreaState>): ReactNode {
  const handle = useHandle("Viewport");
  return usePart(handle as never, "viewport", partProps(rest, children), render as never);
}

/** Wraps the content inside the viewport. */
export function ScrollAreaContent({ render, children, ...rest }: ScrollAreaPartProps<ScrollAreaState>): ReactNode {
  const handle = useHandle("Content");
  return usePart(handle as never, "content", partProps(rest, children), render as never);
}

/** A scrollbar for one axis, over the viewport's edge. */
export function ScrollAreaScrollbar({
  orientation = "vertical",
  render,
  children,
  ...rest
}: ScrollAreaPartProps<ScrollAreaScrollbarState> & {
  /** The axis it scrolls. */
  readonly orientation?: "vertical" | "horizontal" | undefined;
}): ReactNode {
  const handle = useHandle("Scrollbar");
  const bar = usePart(handle as never, "scrollbar", partProps(rest, children), render as never, {
    scope: orientation === "horizontal" ? "x" : "y",
  });
  return createElement(OrientationContext.Provider, { value: orientation }, bar);
}

/** The part of the scrollbar that shows where the view is, and drags. */
export function ScrollAreaThumb({ render, children, ...rest }: ScrollAreaPartProps<PrimitiveState>): ReactNode {
  const handle = useHandle("Thumb");
  const orientation = useContext(OrientationContext);
  return usePart(handle as never, "thumb", partProps(rest, children), render as never, {
    scope: orientation === "horizontal" ? "x" : "y",
  });
}

/** Where the two scrollbars meet. */
export function ScrollAreaCorner({ render, children, ...rest }: ScrollAreaPartProps<PrimitiveState>): ReactNode {
  const handle = useHandle("Corner");
  return usePart(handle as never, "corner", partProps(rest, children), render as never);
}

/** A button that scrolls to the end, like "Jump to latest". Name it with its content. */
export function ScrollAreaScrollToEnd({
  render,
  children,
  ...rest
}: Omit<ScrollAreaPartProps<PrimitiveState>, "ref"> & { readonly ref?: Ref<HTMLButtonElement> | undefined }): ReactNode {
  const handle = useHandle("ScrollToEnd");
  return usePart(handle as never, "scroll-to-end", partProps(rest, children), render as never);
}

/** A controller for a `ScrollArea`: it scrolls and reads the area from anywhere, once mounted. */
export function createScrollAreaController(): Controller<ScrollAreaApi> {
  return createController<ScrollAreaApi>();
}
