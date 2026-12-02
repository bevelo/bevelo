// A scroll area: the browser still scrolls, but the scrollbars are ours.
//
// The view-based component (components/scroll-area.ts) binds the browser's
// scroll events, measures the viewport and draws the bars. A headless primitive
// has no element to hold, so the seam is explicit:
//
//   attach(channel)   the adapter supplies measurement, scroll writing, focus
//                     and pointer capture for the elements it rendered
//   onScroll()        the viewport moved; the bars follow on the next frame
//   sync()            read the box and content size again (a host's layout change)
//   scrollTo/scrollToEnd/position   the component's instance API, unchanged
//
// Everything else the legacy component did is here:
//
// 1. The viewport keeps "overflow: auto" and the native bars are hidden with
//    "scrollbar-width: none"; the component only *describes* the scroll with its
//    own bars, so momentum scrolling, keyboard paging and find-in-page stay the
//    browser's.
// 2. Scroll events are coalesced through one scheduler frame from
//    `@bevelo/motion`, the same pattern the view-based component and the
//    virtual list use. A burst of momentum events rewrites the bars once, from
//    the frame's final reading.
// 3. The thumb is the interactive part: it carries `role="scrollbar"`, the tab
//    stop, the drag and the keys. The track is decoration. Both bars always
//    exist; an axis the orientation excludes, or one whose content fits, is
//    `hidden` rather than removed.
// 4. The region is a tab stop only while an enabled axis overflows, because a
//    region whose content fits answers the scroll keys with no-ops.
//
// The geometry maths lives here rather than being imported because the legacy
// module does not export it; the two implementations are checked against the
// same numbers (400/1600 viewport → 25% thumb, half the travel → 37.5% offset)
// in the primitive's test and the legacy test.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { createScheduler } from "@bevelo/motion";
import {
  bindScrollAreaScrollbar,
  bindScrollAreaThumb,
  bindScrollAreaViewport,
} from "../bindings/media-range-behavior";
import { definePrimitive } from "../primitive";
import { generateId } from "../id";
import type { AttrValue } from "../description";
import type { PartAddress } from "../primitive";

/** Which axes scroll; it decides which bars exist. */
export type ScrollAreaOrientation = "vertical" | "horizontal" | "both";

/** A scroll offset. This is what onScroll reports and scrollTo accepts. */
export interface ScrollPosition {
  readonly x: number;
  readonly y: number;
}

/** One axis. The internal spelling is the DOM's, so no mapping is needed. */
export type ScrollAreaAxis = "x" | "y";
type Axis = ScrollAreaAxis;

/** What the bars are computed from, read from the live element on every frame. */
export interface ScrollMetrics {
  readonly x: number;
  readonly y: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly scrollWidth: number;
  readonly scrollHeight: number;
}

const ZERO_METRICS: ScrollMetrics = {
  x: 0,
  y: 0,
  clientWidth: 0,
  clientHeight: 0,
  scrollWidth: 0,
  scrollHeight: 0,
};

/** The bar geometry for one axis, in percentages of the track. */
interface BarGeometry {
  readonly visible: boolean;
  /** Thumb offset from the start of the track, in percent. */
  readonly offset: number;
  /** Thumb length, in percent of the track. */
  readonly size: number;
  /** Pixels the viewport can still travel. */
  readonly max: number;
  /** Current offset in pixels. */
  readonly scroll: number;
}

/** The gesture the primitive remembers between pointer events. */
interface DragState {
  readonly axis: Axis;
  readonly pointerId: number;
  /** Pointer coordinate, in the axis' units, at the press. */
  readonly pointer: number;
  /** Scroll offset at the press. */
  readonly scroll: number;
  /** Track length in pixels. */
  readonly track: number;
  /** Thumb length in pixels. */
  readonly thumb: number;
}

export type PrimitiveScrollAreaOptions = {
  /** Axes that may scroll, and therefore get a bar. */
  orientation?: ScrollAreaOrientation;
  /** Thickness of both bars, in pixels. */
  scrollbarSize?: number;
  /** Accessible name of the scrolling region. */
  label?: string;
  /** Reports the position once per frame, after the browser has settled it. */
  onScroll?: (position: ScrollPosition) => void;
  /** The viewport's id. Generated from `idSeed` when absent. */
  id?: string;
  /** The adapter's document-unique seed for the generated viewport id. */
  idSeed?: string;
};

export type PrimitiveScrollAreaState = {
  /** The last measured offset. */
  x: number;
  y: number;
  clientWidth: number;
  clientHeight: number;
  scrollWidth: number;
  scrollHeight: number;
  /** True between a thumb's pointerdown and its pointerup/cancel. */
  dragging: boolean;
};

/**
 * The adapter-owned viewport channel.
 *
 * The primitive never reads or writes an element. The adapter measures through
 * `read`, applies requested scrolls through `scroll`, and owns focus/pointer
 * capture for the thumb it rendered.
 */
export interface ScrollAreaViewportChannel {
  read(): ScrollMetrics;
  scroll(axis: ScrollAreaAxis, value: number): void;
  /** Length of one bar's track in pixels, or 0 when it cannot be measured. */
  trackLength(axis: ScrollAreaAxis): number;
  focusThumb?(axis: ScrollAreaAxis): void;
  captureThumb?(axis: ScrollAreaAxis, pointerId: number): void;
  releaseThumb?(axis: ScrollAreaAxis, pointerId: number): void;
}

/** The pointer facts a drag needs, already separated from the DOM target. */
export interface ScrollAreaPointerInput {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
  preventDefault(): void;
}

/** The keyboard facts a scroll key needs. */
export interface ScrollAreaKeyInput {
  readonly key: string;
  readonly defaultPrevented?: boolean;
  preventDefault(): void;
}

export type PrimitiveScrollAreaApi = {
  /** The adapter's viewport channel; null releases it. */
  attach(channel: ScrollAreaViewportChannel | null): void;
  /** Re-reads the viewport's box and content size. */
  sync(): void;
  /** Scrolls to an offset; either axis may be left out. */
  scrollTo(position: Partial<ScrollPosition>): void;
  /** Scrolls to the end of the content on the enabled axes. */
  scrollToEnd(): void;
  /** The position the viewport has right now, read through the adapter channel. */
  position(): ScrollPosition;
  /** The viewport moved; the bars and `onScroll` follow on the next frame. */
  onScroll(): void;
  /** A thumb press on one axis: starts the drag. */
  dragStart(event: ScrollAreaPointerInput, axis: ScrollAreaAxis): void;
  /** A pointer move while dragging. */
  dragMove(event: ScrollAreaPointerInput): void;
  /** A pointer up/cancel while dragging. */
  dragEnd(event: ScrollAreaPointerInput, cancelled: boolean): void;
  /** Keyboard scrolling for the region itself. */
  keyDown(event: ScrollAreaKeyInput): void;
  /** Keyboard scrolling for a thumb on one axis. */
  thumbKeyDown(event: ScrollAreaKeyInput, axis: ScrollAreaAxis): void;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Reads a number an adapter reports as possibly absent or NaN. */
function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** Percentages are written to four places: enough for a pixel, short in markup. */
function percent(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function axesFor(orientation: ScrollAreaOrientation): readonly Axis[] {
  if (orientation === "vertical") return ["y"];
  if (orientation === "horizontal") return ["x"];
  return ["x", "y"];
}

function orientationOf(options: PrimitiveScrollAreaOptions): ScrollAreaOrientation {
  return options.orientation === "horizontal" || options.orientation === "both"
    ? options.orientation
    : "vertical";
}

function axisName(axis: Axis): "horizontal" | "vertical" {
  return axis === "x" ? "horizontal" : "vertical";
}

function sizeOf(options: PrimitiveScrollAreaOptions): number {
  return Math.max(0, finite(options.scrollbarSize ?? 8));
}

function normalizedMetrics(metrics: ScrollMetrics): ScrollMetrics {
  return {
    x: finite(metrics.x),
    y: finite(metrics.y),
    clientWidth: finite(metrics.clientWidth),
    clientHeight: finite(metrics.clientHeight),
    scrollWidth: finite(metrics.scrollWidth),
    scrollHeight: finite(metrics.scrollHeight),
  };
}

function geometryOf(metrics: ScrollMetrics, axis: Axis): BarGeometry {
  const client = axis === "y" ? metrics.clientHeight : metrics.clientWidth;
  const content = axis === "y" ? metrics.scrollHeight : metrics.scrollWidth;
  const scroll = axis === "y" ? metrics.y : metrics.x;
  const max = Math.max(0, content - client);
  // A viewport with no content shows a full-length thumb rather than a
  // zero-length one: a thumb of 0% is invisible, and an empty-looking bar is
  // worse than a disabled one.
  const size = content > 0 ? clamp((client / content) * 100, 0, 100) : 100;
  const offset = max > 0 ? (scroll / max) * (100 - size) : 0;
  return {
    visible: max > 0,
    offset: percent(offset),
    size: percent(size),
    max,
    scroll,
  };
}

/**
 * The viewport id: the host's when it gave one, else the adapter's seed, else a
 * stable fallback. A seed is what keeps two scroll areas on one page apart
 * without making the id depend on render order.
 */
function viewportIdOf(options: PrimitiveScrollAreaOptions): string {
  const host = options.id ?? "";
  if (host !== "") {
    return host;
  }
  // Derived on every render, so the fallback is the fixed suffix `viewport`.
  const seed = options.idSeed ?? "";
  return generateId("scroll-area", seed === "" ? "viewport" : seed);
}

/** The axis a repeated bar/thumb part is, from its scope or its position. */
function axisOf(address: PartAddress): Axis {
  if (address.scope === "x" || address.scope === "horizontal") {
    return "x";
  }
  if (address.scope === "y" || address.scope === "vertical") {
    return "y";
  }
  return address.index === 0 ? "x" : "y";
}

export const scrollAreaPrimitive = definePrimitive<
  PrimitiveScrollAreaOptions,
  PrimitiveScrollAreaState,
  PrimitiveScrollAreaApi
>({
  name: "scroll-area",
  defaults: {
    orientation: "vertical",
    scrollbarSize: 8,
    label: "",
    id: "",
  },
  options: {
    orientation: "string",
    scrollbarSize: "number",
    label: "string",
    onScroll: "callback",
    id: "id",
    idSeed: "id",
  },
  state: () => ({ ...ZERO_METRICS, dragging: false }),
  api: ({ set, options, emit }) => {
    let viewport: ScrollAreaViewportChannel | undefined;
    let drag: DragState | undefined;
    const scheduler = createScheduler();
    let pendingFrame: number | undefined;
    // The last position onScroll heard about: a frame that reads an unchanged
    // scroll position must not be reported as a change.
    let reported: ScrollPosition = { x: 0, y: 0 };

    const measureInto = (): void => {
      if (viewport === undefined) {
        return;
      }
      const next = normalizedMetrics(viewport.read());
      // The kernel diffs the fields, so an unchanged box does not notify.
      set({ ...next });
    };

    const metrics = (): ScrollMetrics =>
      viewport === undefined ? ZERO_METRICS : normalizedMetrics(viewport.read());

    const maxScroll = (axis: Axis): number => {
      const current = metrics();
      return axis === "y"
        ? Math.max(0, current.scrollHeight - current.clientHeight)
        : Math.max(0, current.scrollWidth - current.clientWidth);
    };

    const currentScroll = (axis: Axis): number => {
      const current = metrics();
      return axis === "y" ? current.y : current.x;
    };

    const viewportExtent = (axis: Axis): number => {
      const current = metrics();
      return axis === "y" ? current.clientHeight : current.clientWidth;
    };

    const update = (): void => {
      if (viewport === undefined) {
        return;
      }
      const next = normalizedMetrics(viewport.read());
      set({ ...next });
      const position: ScrollPosition = { x: next.x, y: next.y };
      if (position.x === reported.x && position.y === reported.y) {
        return;
      }
      reported = position;
      emit("onScroll", { ...position });
    };

    const requestFrame = (): void => {
      if (pendingFrame !== undefined) {
        return;
      }
      pendingFrame = scheduler.request(() => {
        pendingFrame = undefined;
        update();
      });
    };

    /** Applies one axis' offset, clamped, then lets one frame report it. */
    const applyScroll = (axis: Axis, value: number): void => {
      if (viewport === undefined) {
        return;
      }
      const target = clamp(finite(value), 0, maxScroll(axis));
      viewport.scroll(axis, target);
      // jsdom (and a browser already resting at this offset) does not fire a
      // scroll event for this assignment, so the frame is requested here too.
      requestFrame();
    };

    const applyDrag = (state: DragState, pointer: number): void => {
      const room = state.track - state.thumb;
      if (!(room > 0)) {
        return;
      }
      const max = maxScroll(state.axis);
      if (max <= 0) {
        return;
      }
      const delta = finite(pointer) - state.pointer;
      applyScroll(state.axis, clamp(state.scroll + (delta * max) / room, 0, max));
    };

    const pointerCoordinate = (event: ScrollAreaPointerInput, axis: Axis): number =>
      axis === "y" ? event.clientY : event.clientX;

    return {
      attach(channel) {
        // Detaching does not cancel a pending frame: an adapter whose ref is
        // re-created on every render may detach and re-attach the same channel
        // around a commit, and a scroll report queued before that commit must
        // still run. A frame with no viewport measures nothing and stops.
        viewport = channel ?? undefined;
      },
      sync() {
        measureInto();
      },
      scrollTo(position) {
        if (position.x !== undefined) {
          applyScroll("x", position.x);
        }
        if (position.y !== undefined) {
          applyScroll("y", position.y);
        }
      },
      scrollToEnd() {
        for (const axis of axesFor(orientationOf(options()))) {
          applyScroll(axis, maxScroll(axis));
        }
      },
      position() {
        if (viewport === undefined) {
          return { x: 0, y: 0 };
        }
        const live = normalizedMetrics(viewport.read());
        return { x: live.x, y: live.y };
      },
      onScroll() {
        requestFrame();
      },
      dragStart(event, axis) {
        if (drag !== undefined) {
          return;
        }
        event.preventDefault();
        const geometry = geometryOf(metrics(), axis);
        if (!geometry.visible) {
          return;
        }
        const trackLength = viewport?.trackLength(axis) ?? 0;
        const thumbLength = trackLength * (geometry.size / 100);
        drag = {
          axis,
          pointerId: event.pointerId,
          pointer: pointerCoordinate(event, axis),
          scroll: geometry.scroll,
          track: trackLength,
          thumb: thumbLength,
        };
        set({ dragging: true });
        viewport?.focusThumb?.(axis);
        try {
          viewport?.captureThumb?.(axis, event.pointerId);
        } catch {
          // A synthetic input has no active pointer to capture.
        }
      },
      dragMove(event) {
        if (drag === undefined) {
          return;
        }
        event.preventDefault();
        applyDrag(drag, pointerCoordinate(event, drag.axis));
      },
      dragEnd(_event, cancelled) {
        const state = drag;
        if (state === undefined) {
          return;
        }
        drag = undefined;
        set({ dragging: false });
        // A cancelled pointer is a finished drag: the thumb stays where the
        // last move put it, because the scroll position is already real.
        void cancelled;
        try {
          viewport?.releaseThumb?.(state.axis, state.pointerId);
        } catch {
          // Nothing captured this pointer; releasing is already the state.
        }
      },
      keyDown(event) {
        if (event.defaultPrevented === true) {
          return;
        }
        const axes = axesFor(orientationOf(options()));
        const vertical = axes.includes("y");
        const horizontal = axes.includes("x");
        const lineY = Math.max(1, Math.round(viewportExtent("y") * 0.1));
        const lineX = Math.max(1, Math.round(viewportExtent("x") * 0.1));
        const pageY = Math.max(1, Math.round(viewportExtent("y")));
        const key = event.key;
        let handled = true;
        if (key === "ArrowUp" && vertical) {
          applyScroll("y", currentScroll("y") - lineY);
        } else if (key === "ArrowDown" && vertical) {
          applyScroll("y", currentScroll("y") + lineY);
        } else if (key === "ArrowLeft" && horizontal) {
          applyScroll("x", currentScroll("x") - lineX);
        } else if (key === "ArrowRight" && horizontal) {
          applyScroll("x", currentScroll("x") + lineX);
        } else if (key === "PageUp" && vertical) {
          applyScroll("y", currentScroll("y") - pageY);
        } else if (key === "PageDown" && vertical) {
          applyScroll("y", currentScroll("y") + pageY);
        } else if (key === "Home" || key === "End") {
          const atStart = key === "Home";
          if (horizontal) {
            applyScroll("x", atStart ? 0 : maxScroll("x"));
          }
          if (vertical) {
            applyScroll("y", atStart ? 0 : maxScroll("y"));
          }
        } else {
          handled = false;
        }
        if (handled) {
          event.preventDefault();
        }
      },
      thumbKeyDown(event, axis) {
        if (event.defaultPrevented === true) {
          return;
        }
        const back = axis === "y" ? "ArrowUp" : "ArrowLeft";
        const forward = axis === "y" ? "ArrowDown" : "ArrowRight";
        const step = Math.max(1, Math.round(viewportExtent(axis) * 0.1));
        let handled = true;
        if (event.key === back) {
          applyScroll(axis, currentScroll(axis) - step);
        } else if (event.key === forward) {
          applyScroll(axis, currentScroll(axis) + step);
        } else if (event.key === "Home") {
          applyScroll(axis, 0);
        } else if (event.key === "End") {
          applyScroll(axis, maxScroll(axis));
        } else {
          handled = false;
        }
        if (handled) {
          event.preventDefault();
        }
      },
    };
  },
  slots: (_state, options) => {
    const orientation = orientationOf(options);
    const axes = axesFor(orientation);
    const size = sizeOf(options);
    const viewportId = viewportIdOf(options);
    const label = options.label ?? "";

    const overflow =
      orientation === "vertical"
        ? "overflow-x: hidden; overflow-y: auto"
        : orientation === "horizontal"
          ? "overflow-x: auto; overflow-y: hidden"
          : "overflow: auto";
    // The padding keeps the content out from under the bar; box-sizing keeps
    // that padding inside the box the host gave the region.
    const padding: string[] = [];
    if (axes.includes("y")) {
      padding.push("padding-right: " + String(size) + "px");
    }
    if (axes.includes("x")) {
      padding.push("padding-bottom: " + String(size) + "px");
    }

    const viewportStyle = [
      overflow,
      "box-sizing: border-box",
      "scrollbar-width: none",
      "height: 100%",
      "width: 100%",
      ...padding,
    ].join("; ");

    const contentStyle = "min-width: " + (axes.includes("x") ? "100%" : "0") + ";";

    const barStyle = (axis: Axis): string =>
      axis === "y"
        ? "position: absolute; top: 0; right: 0; bottom: 0; width: " + String(size) + "px;"
        : "position: absolute; left: 0; right: 0; bottom: 0; height: " + String(size) + "px;";

    const thumbStyle = (geometry: BarGeometry, axis: Axis): string =>
      axis === "y"
        ? "position: absolute; left: 0; right: 0; top: " +
          String(geometry.offset) +
          "%; height: " +
          String(geometry.size) +
          "%;"
        : "position: absolute; top: 0; bottom: 0; left: " +
          String(geometry.offset) +
          "%; width: " +
          String(geometry.size) +
          "%;";

    const partState = (
      current: PrimitiveScrollAreaState,
      axis: Axis,
    ): Record<string, unknown> => {
      const geometry = geometryOf(current, axis);
      return {
        axis: axisName(axis),
        enabled: axes.includes(axis),
        visible: axes.includes(axis) && geometry.visible,
        offset: geometry.offset,
        size: geometry.size,
        max: Math.round(geometry.max),
        value: Math.round(geometry.scroll),
      };
    };

    return {
      root: {
        tag: "div",
        role: "region",
        selects: (current, opts) => {
          const orient = orientationOf(opts);
          const enabled = axesFor(orient);
          return [
            orient,
            opts.label,
            current.dragging,
            enabled.includes("x") && geometryOf(current, "x").visible,
            enabled.includes("y") && geometryOf(current, "y").visible,
          ];
        },
        state: (current) => ({
          x: current.x,
          y: current.y,
          orientation,
          dragging: current.dragging,
          scrollableX: axes.includes("x") && geometryOf(current, "x").visible,
          scrollableY: axes.includes("y") && geometryOf(current, "y").visible,
        }),
        attrs: (current): Record<string, AttrValue> => {
          // The region takes the tab stop only when there is something to
          // scroll on an axis this orientation enables; otherwise its scroll
          // keys are no-ops and the stop is dead weight in the tab order.
          const scrollable = axes.some((axis) => geometryOf(current, axis).visible);
          const visibleX = axes.includes("x") && geometryOf(current, "x").visible;
          const visibleY = axes.includes("y") && geometryOf(current, "y").visible;
          return {
            role: "region",
            "data-slot": "scroll-area",
            tabindex: scrollable ? 0 : undefined,
            "aria-label": label === "" ? undefined : label,
            "data-orientation": orientation,
            "data-scroll-x": current.x,
            "data-scroll-y": current.y,
            "data-scrollable-x": visibleX ? "" : undefined,
            "data-scrollable-y": visibleY ? "" : undefined,
            "data-dragging": current.dragging ? "" : undefined,
            style: "position: relative",
          };
        },
        on: (_current, _options, ctx) => ({
          keydown: (event) => {
            ctx.api.keyDown(event as unknown as ScrollAreaKeyInput);
          },
          // The moving pointer is captured by the thumb, so its events retarget
          // to the thumb but still bubble through the region these listeners
          // are on.
          pointermove: (event) => {
            ctx.api.dragMove(event as unknown as ScrollAreaPointerInput);
          },
          pointerup: (event) => {
            ctx.api.dragEnd(event as unknown as ScrollAreaPointerInput, false);
          },
          pointercancel: (event) => {
            ctx.api.dragEnd(event as unknown as ScrollAreaPointerInput, true);
          },
        }),
      },
      viewport: {
        tag: "div",
        selects: (current, opts) => [
          orientationOf(opts),
          sizeOf(opts),
          viewportIdOf(opts),
          current.x,
          current.y,
        ],
        state: (current) => ({ x: current.x, y: current.y }),
        attrs: (): Record<string, AttrValue> => ({
          "data-viewport": "",
          "data-slot": "scroll-area-viewport",
          id: viewportId,
          style: viewportStyle,
        }),
        bind: bindScrollAreaViewport,
        on: (_current, _options, ctx) => ({
          // Native scroll events do not bubble, so the listener is on the
          // scrolling element itself; the frame reads the final position.
          scroll: () => {
            ctx.api.onScroll();
          },
        }),
      },
      content: {
        tag: "div",
        selects: (current, opts) => [orientationOf(opts), current.x, current.y],
        state: (current) => ({ x: current.x, y: current.y }),
        attrs: (): Record<string, AttrValue> => ({
          "data-content": "",
          "data-part": "content",
          "data-slot": "scroll-area-content",
          style: contentStyle,
        }),
      },
      scrollbar: {
        tag: "div",
        selects: (current, opts, address) => {
          const axis = axisOf(address);
          const enabled = axesFor(orientationOf(opts));
          const geometry = geometryOf(current, axis);
          return [
            axis,
            sizeOf(opts),
            enabled.includes(axis) && geometry.visible,
          ];
        },
        state: (current, _options, address) => partState(current, axisOf(address)),
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const axis = axisOf(address);
          const geometry = geometryOf(current, axis);
          // Hidden rather than unmounted: a node that keeps its identity does
          // not restart a transition when the content starts overflowing.
          return {
            "data-axis": axisName(axis),
            "data-scrollbar": "",
            "data-slot": "scroll-area-scrollbar",
            hidden: axes.includes(axis) && geometry.visible ? undefined : true,
            style: barStyle(axis),
          };
        },
        bind: bindScrollAreaScrollbar,
      },
      thumb: {
        tag: "div",
        role: "scrollbar",
        selects: (current, opts, address) => {
          const axis = axisOf(address);
          const enabled = axesFor(orientationOf(opts));
          const geometry = geometryOf(current, axis);
          return [
            axis,
            viewportIdOf(opts),
            enabled.includes(axis),
            geometry.offset,
            geometry.size,
            Math.round(geometry.max),
            Math.round(geometry.scroll),
          ];
        },
        state: (current, _options, address) => partState(current, axisOf(address)),
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const axis = axisOf(address);
          const geometry = geometryOf(current, axis);
          const enabled = axes.includes(axis);
          return {
            "data-thumb": "",
            "data-slot": "scroll-area-thumb",
            "data-axis": axisName(axis),
            role: "scrollbar",
            "aria-orientation": axisName(axis),
            "aria-controls": viewportId,
            "aria-valuemin": 0,
            "aria-valuemax": Math.round(geometry.max),
            "aria-valuenow": Math.round(geometry.scroll),
            tabindex: enabled ? 0 : undefined,
            style: thumbStyle(geometry, axis),
          };
        },
        bind: bindScrollAreaThumb,
        on: (_current, _options, ctx, address) => {
          const axis = axisOf(address);
          return {
            pointerdown: (event) => {
              ctx.api.dragStart(event as unknown as ScrollAreaPointerInput, axis);
            },
            keydown: (event) => {
              ctx.api.thumbKeyDown(event as unknown as ScrollAreaKeyInput, axis);
            },
          };
        },
      },
      corner: {
        tag: "div",
        // The square where the two bars meet, only when both exist.
        when: () => orientation === "both",
        selects: (_current, opts) => [orientationOf(opts) === "both", sizeOf(opts)],
        state: () => ({ size }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "corner",
          "data-slot": "scroll-area-corner",
          "aria-hidden": "true",
          style:
            "position: absolute; right: 0; bottom: 0; width: " +
            String(size) +
            "px; height: " +
            String(size) +
            "px;",
        }),
      },
    };
  },
});
