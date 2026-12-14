// A carousel whose viewport scrolls natively. Fingers, wheels, trackpads,
// scrollbars and find-in-page move it, with CSS scroll snap doing the paging;
// mouse drags, the parts, keys and controllers move it with a spring. Pages
// come from the slides' measured layout, so a stylesheet decides how many
// slides show and the carousel follows.
//
// The primitive keeps the page, rotation, the measured pages and what shows,
// and builds the change reports. The DOM work (measuring, moving the
// viewport, the seamless loop, the rotation timer, keys and indicators) is in
// ../bindings/carousel-scroll.
//
// @internal — the React carousel's primitive; not a public subpath.

import { createCarouselEngine } from "../bindings/carousel-scroll";
import type { CarouselEngine } from "../bindings/carousel-scroll";
import type { AttrValue } from "../description";
import { generateId } from "../id";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { definePrimitive } from "../primitive";
import { stepPage } from "./carousel-scroll-logic";
import type { CarouselAlign, CarouselSlidesPerPage } from "./carousel-scroll-logic";

export type { CarouselAlign, CarouselSlidesPerPage } from "./carousel-scroll-logic";

/**
 * Why the page changed: the Previous or Next part, an indicator or a slide
 * peeking in, arrow keys, a finger or a mouse drag, another kind of scroll,
 * rotation, a layout change that removed the page, or a controller.
 */
export type CarouselPageChangeReason =
  | "previous-press"
  | "next-press"
  | "item-press"
  | "list-navigation"
  | "swipe"
  | "scroll"
  | "timeout"
  | "content-resize"
  | "imperative";

/** Why rotation started or stopped. */
export type CarouselPlayingChangeReason =
  | "toggle-press"
  | "focus-in"
  | "previous-press"
  | "next-press"
  | "item-press"
  | "list-navigation"
  | "swipe"
  | "scroll"
  | "imperative";

export type CarouselPageChangeDetails = ChangeDetails<CarouselPageChangeReason>;
export type CarouselPlayingChangeDetails = ChangeDetails<CarouselPlayingChangeReason>;

/** Options for the page methods. */
export type CarouselPageOptions = { readonly reason?: CarouselPageChangeReason; readonly event?: unknown };
/** Options for the rotation methods. */
export type CarouselPlayingOptions = { readonly reason?: CarouselPlayingChangeReason; readonly event?: unknown };

export type CarouselOrientation = "horizontal" | "vertical";

export type PrimitiveCarouselScrollOptions = {
  /** The current page, from 1. Pass it to control the carousel. */
  page?: number;
  /** The page it starts on, from 1, when uncontrolled. */
  defaultPage?: number;
  /** Runs when the page wants to change; `details.cancel()` stays on the page. */
  onPageChange?: (page: number, details: CarouselPageChangeDetails) => void;
  /** Runs once the slides come to rest on a page. */
  onPageChangeComplete?: (page: number) => void;
  /** Whether it rotates through the pages on its own. Pass it to control rotation. */
  playing?: boolean;
  /** Whether it starts rotating, when uncontrolled; not when the user prefers reduced motion. */
  defaultPlaying?: boolean;
  /** Runs when rotation wants to start or stop. */
  onPlayingChange?: (playing: boolean, details: CarouselPlayingChangeDetails) => void;
  /** How long each page shows while rotating, in ms. */
  interval?: number;
  orientation?: CarouselOrientation;
  /** Where a page lines up in the viewport. */
  align?: CarouselAlign;
  /** How many slides one page holds; `"auto"` fits as many as show. */
  slidesPerPage?: CarouselSlidesPerPage;
  /** Whether the slides go round. */
  loop?: boolean;
  /** Whether a fast swipe can pass over pages. */
  skipSnaps?: boolean;
  /** Whether swipes and drags coast to wherever they stop instead of a page. */
  dragFree?: boolean;
  /** Whether swiping, dragging and scrolling move the slides. */
  drag?: boolean;
  /** Whether it stops being a carousel for now: no roles, inline styles or listeners, and the controls hide. */
  disabled?: boolean;
  /** How many slides the adapter counted, for labels before the slides are measured. */
  slideCount?: number;
  /** Seeds the ids the parts point at each other with. */
  idSeed?: string;
};

export type PrimitiveCarouselScrollState = {
  page: number;
  playing: boolean;
  baseId: string;
  orientation: CarouselOrientation;
  align: CarouselAlign;
  slidesPerPage: CarouselSlidesPerPage;
  loop: boolean;
  skipSnaps: boolean;
  dragFree: boolean;
  drag: boolean;
  disabled: boolean;
  interval: number;
  slideCount: number;
  /** How many pages there are, or null before the slides are measured. */
  pageCount: number | null;
  /** The slides each page holds, by their place among the slides. */
  pages: readonly (readonly number[])[];
  /** Live: the slides at least half in view, the slide holding focus, a mouse drag, a rotation pause. */
  inView: readonly number[];
  focused: number | null;
  dragging: boolean;
  paused: boolean;
};

export type PrimitiveCarouselScrollApi = {
  /** The current page, from 1. */
  getPage(): number;
  /** How many pages there are, or null before the slides are measured. */
  getPageCount(): number | null;
  /** Goes to a page, from 1, clamped. Returns false when canceled or already there. */
  setPage(page: number, options?: CarouselPageOptions): boolean;
  next(options?: CarouselPageOptions): boolean;
  previous(options?: CarouselPageOptions): boolean;
  canNext(): boolean;
  canPrevious(): boolean;
  /** How far the slides have scrolled, 0 at the first page to 1 at the last, or round the loop. */
  getProgress(): number;
  isPlaying(): boolean;
  setPlaying(playing: boolean, options?: CarouselPlayingOptions): boolean;
  play(options?: CarouselPlayingOptions): boolean;
  pause(options?: CarouselPlayingOptions): boolean;
  /** The DOM half, which the slots bind. */
  readonly engine: CarouselEngine;
};

// Changes the user made, which stop rotation.
const USER_REASONS = /* @__PURE__ */ new Set<string>(["previous-press", "next-press", "item-press", "list-navigation", "swipe", "scroll"]);

const NO_PAGES: readonly (readonly number[])[] = [];
const NONE: readonly number[] = [];

function synced(options: PrimitiveCarouselScrollOptions): Partial<PrimitiveCarouselScrollState> {
  const disabled = options.disabled === true;
  return {
    orientation: options.orientation === "vertical" ? "vertical" : "horizontal",
    align: options.align ?? "start",
    slidesPerPage: options.slidesPerPage ?? 1,
    loop: options.loop === true,
    skipSnaps: options.skipSnaps === true,
    dragFree: options.dragFree === true,
    drag: options.drag !== false,
    disabled,
    interval: options.interval ?? 5000,
    slideCount: Math.max(0, Math.floor(options.slideCount ?? 0)),
    // Turned off, it holds no measured slides, as if it never measured them.
    ...(disabled ? { pageCount: null, pages: NO_PAGES, inView: NONE } : {}),
  };
}

function canStepIn(state: PrimitiveCarouselScrollState, by: 1 | -1): boolean {
  if (state.pageCount === null) return by === 1 || state.page > 1;
  return stepPage(state.page, by, state.pageCount, state.loop) !== state.page;
}

const contentId = (state: PrimitiveCarouselScrollState): string => state.baseId + "-content";
const slideId = (state: PrimitiveCarouselScrollState, index: number): string => state.baseId + "-slide-" + String(index);

function viewportStyle(state: PrimitiveCarouselScrollState): string | undefined {
  if (state.disabled) return undefined;
  const vertical = state.orientation === "vertical";
  const overflow = state.drag ? "auto" : "hidden";
  return [
    "position: relative",
    "overflow-x: " + (vertical ? "hidden" : overflow),
    "overflow-y: " + (vertical ? overflow : "hidden"),
    "scroll-snap-type: " + (state.dragFree ? "none" : (vertical ? "y" : "x") + " mandatory"),
    "overscroll-behavior-" + (vertical ? "y" : "x") + ": contain",
  ].join("; ");
}

function itemStyle(state: PrimitiveCarouselScrollState): string | undefined {
  if (state.disabled) return undefined;
  const declarations = ["flex-shrink: 0"];
  if (state.slidesPerPage === 1) declarations.push("scroll-snap-align: " + state.align);
  if (!state.skipSnaps) declarations.push("scroll-snap-stop: always");
  return declarations.join("; ");
}

function stepAttrs(state: PrimitiveCarouselScrollState, disabled: boolean, part: string): Record<string, AttrValue> {
  return {
    type: "button",
    "aria-controls": contentId(state),
    "aria-disabled": disabled ? "true" : undefined,
    "data-disabled": disabled ? "" : undefined,
    "data-part": part,
    "data-slot": "carousel-" + part,
    hidden: state.disabled ? true : undefined,
  };
}

export const carouselScrollPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveCarouselScrollOptions,
  PrimitiveCarouselScrollState,
  PrimitiveCarouselScrollApi
>({
  name: "carousel-scroll",
  defaults: { idSeed: "" },
  options: {
    page: "number",
    defaultPage: "number",
    onPageChange: "callback",
    onPageChangeComplete: "callback",
    playing: "boolean",
    defaultPlaying: "boolean",
    onPlayingChange: "callback",
    interval: "number",
    orientation: "string",
    align: "string",
    slidesPerPage: "value",
    loop: "boolean",
    skipSnaps: "boolean",
    dragFree: "boolean",
    drag: "boolean",
    disabled: "boolean",
    slideCount: "number",
    idSeed: "id",
  },
  controlled: ["page", "playing"],
  live: ["inView", "focused", "dragging", "paused"],
  state: (options) => ({
    page: Math.max(1, Math.floor(options.page ?? options.defaultPage ?? 1)),
    playing: options.playing ?? options.defaultPlaying ?? false,
    baseId: generateId("carousel", options.idSeed),
    orientation: "horizontal",
    align: "start",
    slidesPerPage: 1,
    loop: false,
    skipSnaps: false,
    dragFree: false,
    drag: true,
    disabled: false,
    interval: 5000,
    slideCount: 0,
    pageCount: null,
    pages: NO_PAGES,
    inView: NONE,
    focused: null,
    dragging: false,
    paused: false,
    ...synced(options),
  }),
  sync: (options) => synced(options),
  api: (context) => {
    const { get, set, emit } = context;
    // The step that led to a change, which a looping track moves along.
    let heading: 1 | -1 | undefined;

    const setPlaying = (playing: boolean, reason: CarouselPlayingChangeReason, event?: unknown): boolean => {
      if (playing === get().playing) return false;
      const details = createDetails({ reason, event });
      emit("onPlayingChange", playing, details);
      if (details.canceled) return false;
      set({ playing });
      return true;
    };

    const go = (page: number, reason: CarouselPageChangeReason, event?: unknown, by?: 1 | -1): boolean => {
      engine.followDirection();
      const state = get();
      const count = state.pageCount;
      const target = count === null ? Math.max(1, page) : Math.min(Math.max(1, page), count);
      if (USER_REASONS.has(reason) && state.playing) {
        setPlaying(false, reason as CarouselPlayingChangeReason, event);
      }
      if (target === get().page) return false;
      const details = createDetails({ reason, event });
      emit("onPageChange", target, details);
      if (details.canceled) {
        engine.followLater();
        return false;
      }
      heading = by;
      set({ page: target });
      heading = undefined;
      // A controlled page that stayed moves back.
      if (get().page !== target) engine.followLater();
      return true;
    };

    const step = (by: 1 | -1, options: CarouselPageOptions = {}): boolean => {
      const { page, loop, pageCount } = get();
      const target = pageCount === null ? page + by : stepPage(page, by, pageCount, loop);
      return target !== page && target >= 1 && go(target, options.reason ?? "imperative", options.event, by);
    };

    const engine: CarouselEngine = createCarouselEngine({
      get,
      set,
      options: context.options,
      subscribe: context.subscribe,
      emitComplete: (page) => {
        emit("onPageChangeComplete", page);
      },
      go,
      setPlaying,
      heading: () => heading,
    });
    context.onDestroy(() => engine.destroy());

    return {
      getPage: () => get().page,
      getPageCount: () => get().pageCount,
      setPage: (page, options = {}) => go(page, options.reason ?? "imperative", options.event),
      next: (options) => step(1, options),
      previous: (options) => step(-1, options),
      canNext: () => canStepIn(get(), 1),
      canPrevious: () => canStepIn(get(), -1),
      getProgress: () => engine.progress(),
      isPlaying: () => get().playing,
      setPlaying: (playing, options = {}) => setPlaying(playing, options.reason ?? "imperative", options.event),
      play: (options = {}) => setPlaying(true, options.reason ?? "imperative", options.event),
      pause: (options = {}) => setPlaying(false, options.reason ?? "imperative", options.event),
      engine,
    };
  },
  slots: () => ({
    root: {
      tag: "div",
      state: (state) => ({
        page: state.page,
        pageCount: state.pageCount,
        playing: state.playing,
        orientation: state.orientation,
      }),
      attrs: (state): Record<string, AttrValue> => ({
        role: state.disabled ? undefined : "region",
        "aria-roledescription": state.disabled ? undefined : "carousel",
        "data-orientation": state.orientation,
        "data-playing": state.playing ? "" : undefined,
        "data-part": "region",
        "data-slot": "carousel",
      }),
      live: (state): Record<string, AttrValue> => ({
        "data-paused": state.playing && state.paused ? "" : undefined,
      }),
      bind: (el, ctx) => ctx.api.engine.bindRoot(el),
    },
    viewport: {
      tag: "div",
      state: (state) => ({ orientation: state.orientation, dragging: state.dragging }),
      attrs: (state): Record<string, AttrValue> => ({
        "data-orientation": state.orientation,
        "data-part": "viewport",
        "data-slot": "carousel-viewport",
        style: viewportStyle(state),
      }),
      live: (state): Record<string, AttrValue> => ({
        "data-dragging": state.dragging ? "" : undefined,
      }),
      on: (_state, _options, ctx): Record<string, (event: Event) => void> => ({
        keydown: (event) => ctx.api.engine.onViewportKeyDown(event as KeyboardEvent),
      }),
      bind: (el, ctx) => ctx.api.engine.bindViewport(el),
    },
    content: {
      tag: "div",
      state: (state) => ({ orientation: state.orientation }),
      attrs: (state): Record<string, AttrValue> => ({
        id: contentId(state),
        // Slides coming into view are read out, except while rotating.
        "aria-live": state.disabled ? undefined : state.playing ? "off" : "polite",
        "aria-atomic": state.disabled ? undefined : "false",
        "data-orientation": state.orientation,
        "data-part": "track",
        "data-slot": "carousel-content",
        // Inline, so a server-rendered carousel lays out before it hydrates. A
        // grid sets the variable, since a class can't beat an inline style.
        style: state.disabled
          ? undefined
          : state.orientation === "vertical"
            ? "display: var(--carousel-display, flex); flex-direction: column"
            : "display: var(--carousel-display, flex)",
      }),
      bind: (el, ctx) => ctx.api.engine.bindContent(el),
    },
    item: {
      tag: "div",
      state: (state, _options, address) => {
        const index = address.index ?? 0;
        return {
          index,
          active: state.pages[state.page - 1]?.includes(index) === true,
          count: state.pageCount === null ? state.slideCount : state.pages.flat().length,
        };
      },
      attrs: (state, _options, address): Record<string, AttrValue> => {
        const index = address.index ?? 0;
        const count = state.pages.length > 0 ? state.pages.flat().length : state.slideCount;
        return {
          id: slideId(state, index),
          role: state.disabled ? undefined : "group",
          "aria-roledescription": state.disabled ? undefined : "slide",
          "aria-label": state.disabled || count === 0 ? undefined : String(index + 1) + " of " + String(count),
          "data-orientation": state.orientation,
          "data-index": index,
          "data-part": "slide",
          "data-slot": "carousel-item",
          style: itemStyle(state),
        };
      },
      // Slides out of view leave the tab order and the accessibility tree,
      // except one that holds focus, until focus leaves it.
      live: (state, _options, address): Record<string, AttrValue> => {
        const index = address.index ?? 0;
        const inView = !state.disabled && state.inView.includes(index);
        const hidden = !state.disabled && state.pageCount !== null && !inView && state.focused !== index;
        return {
          inert: hidden ? "" : undefined,
          "aria-hidden": hidden ? "true" : undefined,
          "data-active": state.pages[state.page - 1]?.includes(index) === true ? "" : undefined,
          "data-in-view": inView ? "" : undefined,
        };
      },
      bind: (el, ctx) => ctx.api.engine.bindItem(el),
    },
    previous: {
      tag: "button",
      state: (state) => ({ disabled: !canStepIn(state, -1) }),
      attrs: (state): Record<string, AttrValue> => stepAttrs(state, !canStepIn(state, -1), "previous"),
      press: (ctx, event) => {
        ctx.api.previous({ reason: "previous-press", event });
      },
    },
    next: {
      tag: "button",
      state: (state) => ({ disabled: !canStepIn(state, 1) }),
      attrs: (state): Record<string, AttrValue> => stepAttrs(state, !canStepIn(state, 1), "next"),
      press: (ctx, event) => {
        ctx.api.next({ reason: "next-press", event });
      },
    },
    "indicator-group": {
      tag: "div",
      state: (state) => ({ page: state.page, pageCount: state.pageCount }),
      attrs: (state): Record<string, AttrValue> => ({
        role: "tablist",
        "data-part": "dots",
        "data-slot": "carousel-indicator-group",
        hidden: state.disabled ? true : undefined,
      }),
      on: (_state, _options, ctx): Record<string, (event: Event) => void> => ({
        keydown: (event) => ctx.api.engine.onIndicatorKeyDown(event as KeyboardEvent),
      }),
    },
    indicator: {
      tag: "button",
      state: (state, _options, address) => {
        const page = (address.index ?? -1) + 1;
        return { page, selected: page > 0 && page === state.page };
      },
      attrs: (state, _options, address): Record<string, AttrValue> => {
        const page = (address.index ?? -1) + 1;
        const selected = page > 0 && page === state.page;
        const slides = state.pages[page - 1];
        return {
          id: state.baseId + "-indicator-" + String(page),
          role: "tab",
          type: "button",
          tabindex: selected ? 0 : -1,
          "aria-selected": selected ? "true" : "false",
          "aria-controls": slides === undefined || slides.length === 0 ? undefined : slides.map((slide) => slideId(state, slide)).join(" "),
          "data-selected": selected ? "" : undefined,
          "data-part": "dot",
          "data-slot": "carousel-indicator",
          hidden: state.pageCount !== null && page > state.pageCount ? true : undefined,
        };
      },
      press: (ctx, event, address) => {
        ctx.api.engine.pressIndicator(event, (address.index ?? -1) + 1);
      },
      bind: (el, ctx) => ctx.api.engine.bindIndicator(el, () => (ctx.address().index ?? -1) + 1),
    },
    "play-toggle": {
      tag: "button",
      state: (state) => ({ playing: state.playing, paused: state.paused }),
      attrs: (state): Record<string, AttrValue> => ({
        type: "button",
        "aria-controls": contentId(state),
        "data-playing": state.playing ? "" : undefined,
        "data-part": "autoplay",
        "data-slot": "carousel-play-toggle",
        hidden: state.disabled ? true : undefined,
      }),
      live: (state): Record<string, AttrValue> => ({
        "data-paused": state.playing && state.paused ? "" : undefined,
      }),
      press: (ctx, event) => {
        ctx.api.setPlaying(!ctx.api.isPlaying(), { reason: "toggle-press", event });
      },
    },
  }),
  agent: {
    actions: {
      setPage: { args: { page: "number" } },
      next: {},
      previous: {},
      play: {},
      pause: {},
    },
  },
});
