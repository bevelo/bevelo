// A scroll area whose viewport is the native scroller and whose scrollbars are
// drawn over its edges, hidden from assistive technology. The root says which
// axes overflow and which edges the view is at, and holds how far the content
// reaches past each edge as CSS variables. It can stick to the end as the
// content grows, like a chat, with a button that scrolls back there.
//
// Only flags that change what renders are render state. Edges, scrolling,
// hovering, visibility, dragging and sticking are live, written to the page
// without a render, and the per-frame numbers are CSS variables the engine in
// ../bindings/scroll-area-view writes itself.
//
// @internal — the React scroll area's primitive; not a public subpath.

import { createScrollAreaView, SCROLL_AREA_LIVE_KEYS } from "../bindings/scroll-area-view";
import type { ScrollAreaScrollOptions, ScrollAreaView, ScrollAreaViewModel } from "../bindings/scroll-area-view";
import type { AttrValue } from "../description";
import { definePrimitive } from "../primitive";
import type { PartAddress } from "../primitive";
import { mainAxis } from "./scroll-area-view-logic";
import type { ScrollAreaType, ScrollAxis } from "./scroll-area-view-logic";

export type { ScrollAreaScrollOptions } from "../bindings/scroll-area-view";
export type { ScrollAreaType } from "./scroll-area-view-logic";

export type PrimitiveScrollAreaViewOptions = {
  /**
   * When the scrollbars show: "auto" whenever the content overflows, "always"
   * even when it does not, "scroll" while scrolling, and "hover" while
   * scrolling or while the pointer is over the scroll area.
   */
  type?: ScrollAreaType;
  /** How long scrollbars stay after they stop being needed, in ms, with "scroll" and "hover". */
  scrollHideDelay?: number;
  /**
   * Keeps the end in view while the content grows: it starts at the end and
   * stays there. Scrolling toward the start lets go; back at the end it sticks again.
   */
  stickToEnd?: boolean;
};

export type PrimitiveScrollAreaViewState = ScrollAreaViewModel;

export type PrimitiveScrollAreaViewApi = {
  /** Scrolls to the end: the bottom, or the inline end when only the horizontal axis overflows. With `stickToEnd`, sticks again. */
  scrollToEnd(options?: ScrollAreaScrollOptions): void;
  /** Scrolls to the start: the top, or the inline start when only the horizontal axis overflows. */
  scrollToStart(options?: ScrollAreaScrollOptions): void;
  /** Whether the view is at the end now, even in a scroll event, before the attributes catch up. */
  isAtEnd(): boolean;
  /** Whether the view is at the start now. */
  isAtStart(): boolean;
  /** Whether the view follows the end as the content grows. */
  isSticking(): boolean;
  /** The engine the parts bind to. */
  readonly view: ScrollAreaView;
};

/** What the root, viewport and content render functions receive. */
export type ScrollAreaViewPartState = {
  readonly overflowX: boolean;
  readonly overflowY: boolean;
  /** At the start of the main axis: the top, or the inline start when only the horizontal axis overflows. */
  readonly atStart: boolean;
  /** At the end of the main axis. */
  readonly atEnd: boolean;
  readonly scrolling: boolean;
  readonly hovering: boolean;
  readonly sticking: boolean;
};

type State = ScrollAreaViewModel;

const flag = (value: boolean): "" | undefined => (value ? "" : undefined);

const atStartOf = (state: State): boolean => (mainAxis(state) === "x" ? state.atXStart : state.atYStart);
const atEndOf = (state: State): boolean => (mainAxis(state) === "x" ? state.atXEnd : state.atYEnd);
const hasScrollbars = (state: State): boolean => state.scrollbarsX + state.scrollbarsY > 0;
/** The scroll-to-end button hides at the end, and as soon as the view heads there. */
const endButtonShown = (state: State): boolean => !atEndOf(state) && !(state.stickToEnd && state.sticking);

/** The axis a scrollbar or thumb scrolls, from the scope the adapter gives it. */
function axisOf(address: PartAddress): ScrollAxis {
  return address.scope === "x" || address.scope === "horizontal" ? "x" : "y";
}

function orientationOf(axis: ScrollAxis): "horizontal" | "vertical" {
  return axis === "x" ? "horizontal" : "vertical";
}

function areaState(state: State): ScrollAreaViewPartState {
  return {
    overflowX: state.overflowX,
    overflowY: state.overflowY,
    atStart: atStartOf(state),
    atEnd: atEndOf(state),
    scrolling: state.scrollingX || state.scrollingY,
    hovering: state.hovering,
    sticking: state.stickToEnd && state.sticking,
  };
}

const overflowAttrs = (state: State): Record<string, AttrValue> => ({
  "data-overflow-x": flag(state.overflowX),
  "data-overflow-y": flag(state.overflowY),
});

const scrollAttrs = (state: State): Record<string, AttrValue> => ({
  "data-at-start": flag(atStartOf(state)),
  "data-at-end": flag(atEndOf(state)),
  "data-at-x-start": flag(state.atXStart),
  "data-at-x-end": flag(state.atXEnd),
  "data-at-y-start": flag(state.atYStart),
  "data-at-y-end": flag(state.atYEnd),
  "data-scrolling": flag(state.scrollingX || state.scrollingY),
  "data-hovering": flag(state.hovering),
  "data-sticking": flag(state.stickToEnd && state.sticking),
});

/**
 * The variables written every frame, reset inside the content for a page that
 * registered them to inherit. They do not otherwise.
 */
const CONTENT_SHIELD = ["x", "y"]
  .flatMap((axis) => ["overflow-" + axis + "-start", "overflow-" + axis + "-end", "progress-" + axis])
  .map((name) => "--scroll-area-" + name + ": initial")
  .join("; ");

function css(declarations: Record<string, string | number | undefined>): string {
  return Object.entries(declarations)
    .filter((entry): entry is [string, string | number] => entry[1] !== undefined)
    .map(([name, value]) => name + ": " + String(value))
    .join("; ");
}

const settings = (options: PrimitiveScrollAreaViewOptions): Pick<State, "type" | "scrollHideDelay" | "stickToEnd"> => ({
  type: options.type ?? "hover",
  scrollHideDelay: options.scrollHideDelay ?? 600,
  stickToEnd: options.stickToEnd ?? false,
});

export const scrollAreaViewPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveScrollAreaViewOptions,
  PrimitiveScrollAreaViewState,
  PrimitiveScrollAreaViewApi
>({
  name: "scroll-area",
  options: {
    type: "string",
    scrollHideDelay: "number",
    stickToEnd: "boolean",
  },
  state: (options) => ({
    ...settings(options),
    scrollbarsX: 0,
    scrollbarsY: 0,
    counted: false,
    overflowX: false,
    overflowY: false,
    atXStart: true,
    atXEnd: true,
    atYStart: true,
    atYEnd: true,
    scrollingX: false,
    scrollingY: false,
    hovering: false,
    visibleX: false,
    visibleY: false,
    dragging: null,
    sticking: options.stickToEnd === true,
  }),
  live: SCROLL_AREA_LIVE_KEYS,
  sync: (options, state) => {
    const next = settings(options);
    if (next.type === state.type && next.scrollHideDelay === state.scrollHideDelay && next.stickToEnd === state.stickToEnd) {
      return undefined;
    }
    // stickToEnd turned on later sticks at once, as it does from the start, and turned off stops.
    return next.stickToEnd === state.stickToEnd ? next : { ...next, sticking: next.stickToEnd };
  },
  api: ({ get, set, subscribe, onDestroy }) => {
    const view = createScrollAreaView({ get, set, subscribe });
    let { type, scrollHideDelay, stickToEnd } = get();
    let destroyed = false;
    onDestroy(() => {
      destroyed = true;
    });
    subscribe(() => {
      const state = get();
      if (state.type === type && state.scrollHideDelay === scrollHideDelay && state.stickToEnd === stickToEnd) {
        return;
      }
      ({ type, scrollHideDelay, stickToEnd } = state);
      // Once the options are handed over, so what it measures is not written beside them.
      queueMicrotask(() => {
        if (!destroyed) {
          view.refresh();
        }
      });
    });
    return {
      scrollToEnd: (options) => view.scrollToEdge("end", options),
      scrollToStart: (options) => view.scrollToEdge("start", options),
      isAtEnd: () => view.isAt("end") ?? atEndOf(get()),
      isAtStart: () => view.isAt("start") ?? atStartOf(get()),
      isSticking: () => get().stickToEnd && get().sticking,
      view,
    };
  },
  slots: () => ({
    // Positions the scrollbars, which sit over the viewport's edges.
    root: {
      tag: "div",
      state: areaState,
      attrs: (state): Record<string, AttrValue> => ({
        "data-slot": "scroll-area",
        ...overflowAttrs(state),
        style: "position: relative",
      }),
      live: scrollAttrs,
      bind: (el, ctx) => ctx.api.view.bindRoot(el),
    },
    // The native scroller. Its own scrollbars hide once custom ones are on the
    // page, and stay when there are none. Until counted, custom ones are assumed.
    viewport: {
      tag: "div",
      state: areaState,
      attrs: (state): Record<string, AttrValue> => ({
        "data-slot": "scroll-area-viewport",
        ...overflowAttrs(state),
        style: css({
          overflow: "auto",
          "scrollbar-width": !state.counted || hasScrollbars(state) ? "none" : undefined,
        }),
      }),
      live: scrollAttrs,
      bind: (el, ctx) => ctx.api.view.bindViewport(el),
    },
    // Wraps the content. It grows wider than the viewport only when there is a
    // horizontal scrollbar, so text wraps as usual otherwise.
    content: {
      tag: "div",
      state: areaState,
      attrs: (state): Record<string, AttrValue> => ({
        "data-slot": "scroll-area-content",
        ...overflowAttrs(state),
        style: (state.scrollbarsX > 0 ? "min-width: fit-content; " : "") + CONTENT_SHIELD,
      }),
      live: scrollAttrs,
    },
    // Hidden from assistive technology: the viewport scrolls natively, which
    // screen readers already use.
    scrollbar: {
      tag: "div",
      state: (state, _options, address) => {
        const axis = axisOf(address);
        return {
          orientation: orientationOf(axis),
          visible: axis === "x" ? state.visibleX : state.visibleY,
          scrolling: axis === "x" ? state.scrollingX : state.scrollingY,
          hovering: state.hovering,
          dragging: state.dragging === axis,
        };
      },
      attrs: (state, _options, address): Record<string, AttrValue> => {
        const axis = axisOf(address);
        const overflow = axis === "x" ? state.overflowX : state.overflowY;
        return {
          "data-slot": "scroll-area-scrollbar",
          "aria-hidden": "true",
          "data-orientation": orientationOf(axis),
          ...overflowAttrs(state),
          style: css({
            position: "absolute",
            "touch-action": "none",
            "user-select": "none",
            "-webkit-user-select": "none",
            ...(axis === "y"
              ? { top: 0, bottom: "var(--scroll-area-corner-height, 0px)", "inset-inline-end": 0 }
              : { bottom: 0, "inset-inline-start": 0, "inset-inline-end": "var(--scroll-area-corner-width, 0px)" }),
            display: overflow || state.type === "always" ? undefined : "none",
          }),
        };
      },
      live: (state, _options, address): Record<string, AttrValue> => {
        const axis = axisOf(address);
        return {
          "data-visible": flag(axis === "x" ? state.visibleX : state.visibleY),
          "data-scrolling": flag(axis === "x" ? state.scrollingX : state.scrollingY),
          "data-hovering": flag(state.hovering),
          "data-dragging": flag(state.dragging === axis),
        };
      },
      bind: (el, ctx) => {
        const axis = axisOf(ctx.address());
        const unbind = ctx.api.view.bindScrollbar(el, axis);
        // A hidden scrollbar must not catch presses meant for the content under it.
        const pointerEvents = (): void => {
          const state = ctx.get();
          el.style.pointerEvents = (axis === "x" ? state.visibleX : state.visibleY) ? "" : "none";
        };
        pointerEvents();
        const off = ctx.subscribeLive(pointerEvents);
        return () => {
          off();
          el.style.pointerEvents = "";
          unbind();
        };
      },
    },
    // Sized and moved by CSS variables its scrollbar holds, written once per frame.
    thumb: {
      tag: "div",
      state: (state, _options, address) => {
        const axis = axisOf(address);
        return { orientation: orientationOf(axis), dragging: state.dragging === axis };
      },
      attrs: (state, _options, address): Record<string, AttrValue> => {
        const axis = axisOf(address);
        const overflow = axis === "x" ? state.overflowX : state.overflowY;
        return {
          "data-slot": "scroll-area-thumb",
          "data-orientation": orientationOf(axis),
          style: css(
            axis === "y"
              ? {
                  height: "var(--scroll-area-thumb-height)",
                  transform: "translate3d(0, var(--scroll-area-thumb-offset, 0px), 0)",
                  display: overflow ? undefined : "none",
                }
              : {
                  width: "var(--scroll-area-thumb-width)",
                  transform: "translate3d(var(--scroll-area-thumb-offset, 0px), 0, 0)",
                  display: overflow ? undefined : "none",
                },
          ),
        };
      },
      live: (state, _options, address): Record<string, AttrValue> => ({
        "data-dragging": flag(state.dragging === axisOf(address)),
      }),
      bind: (el, ctx) => ctx.api.view.bindThumb(el, axisOf(ctx.address())),
    },
    // Where the two scrollbars meet. Only there while both show.
    corner: {
      tag: "div",
      attrs: (state): Record<string, AttrValue> => ({
        "data-slot": "scroll-area-corner",
        "aria-hidden": "true",
        style: css({
          position: "absolute",
          bottom: 0,
          "inset-inline-end": 0,
          width: "var(--scroll-area-corner-width)",
          height: "var(--scroll-area-corner-height)",
          display:
            state.overflowX && state.overflowY && state.scrollbarsX > 0 && state.scrollbarsY > 0 ? undefined : "none",
        }),
      }),
    },
    // A button that scrolls to the end, like "Jump to latest". While it should
    // not show it is inert, so it can fade out without taking focus.
    "scroll-to-end": {
      tag: "button",
      state: (state) => ({ visible: endButtonShown(state) }),
      attrs: (): Record<string, AttrValue> => ({ "data-slot": "scroll-area-scroll-to-end", type: "button" }),
      live: (state): Record<string, AttrValue> => ({
        "data-visible": flag(endButtonShown(state)),
        inert: flag(!endButtonShown(state)),
      }),
      on: (_state, _options, ctx) => ({
        click: (event) => {
          const target = event.target as Node | null;
          const active = target?.ownerDocument?.activeElement;
          // The button goes inert at the end, which would drop focus on the page.
          if (target !== null && active !== null && active !== undefined && active.contains(target)) {
            ctx.api.view.focusViewport();
          }
          ctx.api.scrollToEnd();
          event.preventDefault();
        },
      }),
    },
  }),
  agent: {
    actions: {
      scrollToEnd: {},
      scrollToStart: {},
    },
  },
});
