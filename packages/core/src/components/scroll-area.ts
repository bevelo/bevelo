// A scroll area: the browser still scrolls, but the scrollbars are ours.
//
// Three decisions shape this file.
//
// 1. The viewport keeps "overflow: auto"; the component only *describes* the
//    scroll with its own bars. Rejected: translating content by hand, which
//    would lose native momentum scrolling, keyboard paging and find-in-page
//    staying in sync with the view. The native bars are hidden with
//    "scrollbar-width: none" so the custom ones are the only chrome.
// 2. Scroll events are coalesced through one scheduler frame, the same pattern
//    virtual-list uses. A burst of momentum events would otherwise rewrite the
//    bars per event; the frame reads the final position once.
// 3. The thumb is the interactive part of the bar: it carries
//    role="scrollbar", the tab stop, the drag machine and the keys. The track
//    is decoration. That is one focusable element per axis instead of two, and
//    the element a screen reader reports a value for is the one a pointer drags.
//    Both bars are always rendered; the axis the orientation excludes, and any
//    axis whose content fits, is hidden rather than removed.
// 4. The region itself is a tab stop only while an enabled axis overflows. A
//    scrollable region is focusable because a keyboard user needs to reach the
//    scroll keys; a region whose content fits answers those keys with no-ops,
//    so keeping tabindex=0 there adds a dead stop to the page's tab order.
//
// @stable — follows semver.

import { createScheduler } from "@ui-kit/motion";
import { defineComponent, prop } from "../component";
import { instanceIdFor, lazyInstanceId } from "../id";
import type { Child } from "../render";

/** Which axes scroll; it decides which bars exist. */
export type ScrollAreaOrientation = "vertical" | "horizontal" | "both";

/** A scroll offset. This is what onScroll reports and scrollTo accepts. */
export interface ScrollPosition {
  readonly x: number;
  readonly y: number;
}

/** One axis. The internal spelling is the DOM's, so no mapping is needed. */
type Axis = "x" | "y";

/**
 * What the bars are computed from. Read from the live element on every frame,
 * never accumulated: the browser owns the scroll position, so a cached copy
 * would drift the first time something else moved it.
 */
interface ScrollMetrics {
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
  /** Whether the content overflows this axis at all. */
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

/** The gesture the machine remembers. */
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

interface ScrollAreaContext {
  readonly drag: DragState | undefined;
}

interface ScrollAreaEvents {
  start: DragState;
  move: { readonly pointer: number };
  end: undefined;
  cancel: undefined;
}

type ScrollStates = "idle" | "dragging";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Reads a number the DOM reports as possibly absent or NaN in old engines. */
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

function axisName(axis: Axis): "horizontal" | "vertical" {
  return axis === "x" ? "horizontal" : "vertical";
}

function readMetrics(element: HTMLElement): ScrollMetrics {
  return {
    x: finite(element.scrollLeft),
    y: finite(element.scrollTop),
    clientWidth: finite(element.clientWidth),
    clientHeight: finite(element.clientHeight),
    scrollWidth: finite(element.scrollWidth),
    scrollHeight: finite(element.scrollHeight),
  };
}

function sameMetrics(previous: ScrollMetrics, next: ScrollMetrics): boolean {
  return (
    previous.x === next.x &&
    previous.y === next.y &&
    previous.clientWidth === next.clientWidth &&
    previous.clientHeight === next.clientHeight &&
    previous.scrollWidth === next.scrollWidth &&
    previous.scrollHeight === next.scrollHeight
  );
}

function geometryOf(metrics: ScrollMetrics, axis: Axis): BarGeometry {
  const client = axis === "y" ? metrics.clientHeight : metrics.clientWidth;
  const content = axis === "y" ? metrics.scrollHeight : metrics.scrollWidth;
  const scroll = axis === "y" ? metrics.y : metrics.x;
  const max = Math.max(0, content - client);
  // A viewport with no content (or a browser that reports no box yet) shows a
  // full-length thumb rather than a zero-length one: a thumb of 0% is invisible
  // and a bar that appears empty is worse than a bar that is simply disabled.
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

export const scrollArea = defineComponent({
  name: "scroll-area",
  props: {
    /** Axes that may scroll, and therefore get a bar. */
    orientation: prop.choice(["vertical", "horizontal", "both"], "vertical"),
    /** Thickness of both bars, in pixels. */
    scrollbarSize: prop.number(8),
    /** Accessible name of the scrolling region. */
    label: prop.text(""),
    /** The content that scrolls. */
    children: prop.list<Child>([]),
    /** Reports the position once per frame, after the browser has settled it. */
    onScroll: prop.fn<(position: ScrollPosition) => void>(),
    /** Id prefix for the viewport the scrollbars point at. Pass it for a stable
     * id in server-rendered output; generated when absent. */
    id: prop.text(""),
  },
  setup({ props, machine, signal }) {
    // Lazy: a host id consumes no counter value, and an instance that never
    // renders its bars allocates nothing.
    const autoId = lazyInstanceId("scroll-area");

    let viewport: HTMLElement | undefined;
    const tracks: Record<Axis, HTMLElement | undefined> = { x: undefined, y: undefined };
    let observer: ResizeObserver | undefined;
    let disposed = false;

    const metrics = signal<ScrollMetrics>(ZERO_METRICS);
    const scheduler = createScheduler();
    let pendingFrame: number | undefined;
    // The last position onScroll heard about: a frame that reads an unchanged
    // scroll position must not be reported as a change.
    let reported: ScrollPosition = { x: 0, y: 0 };

    const commit = (next: ScrollMetrics): void => {
      if (sameMetrics(metrics.peek(), next)) return;
      metrics.set(next);
    };

    const measure = (): void => {
      if (viewport === undefined) return;
      commit(readMetrics(viewport));
    };

    const maxScroll = (axis: Axis): number => {
      if (viewport === undefined) return 0;
      return axis === "y"
        ? Math.max(0, finite(viewport.scrollHeight) - finite(viewport.clientHeight))
        : Math.max(0, finite(viewport.scrollWidth) - finite(viewport.clientWidth));
    };

    const currentScroll = (axis: Axis): number => {
      if (viewport === undefined) return 0;
      return axis === "y" ? finite(viewport.scrollTop) : finite(viewport.scrollLeft);
    };

    const viewportExtent = (axis: Axis): number => {
      if (viewport === undefined) return 0;
      return axis === "y" ? finite(viewport.clientHeight) : finite(viewport.clientWidth);
    };

    /** Applies one axis' offset, clamped, then lets one frame report it. */
    const applyScroll = (axis: Axis, value: number): void => {
      if (disposed || viewport === undefined) return;
      const target = clamp(finite(value), 0, maxScroll(axis));
      if (axis === "y") {
        viewport.scrollTop = target;
      } else {
        viewport.scrollLeft = target;
      }
      // jsdom (and a browser already resting at this offset) does not fire a
      // scroll event for this assignment, so the frame is requested here as
      // well. The pending-frame guard keeps it to one frame per burst.
      requestFrame();
    };

    const update = (): void => {
      if (disposed || viewport === undefined) return;
      const next = readMetrics(viewport);
      commit(next);
      const position: ScrollPosition = { x: next.x, y: next.y };
      if (position.x === reported.x && position.y === reported.y) return;
      reported = position;
      props.peek().onScroll?.({ ...position });
    };

    const requestFrame = (): void => {
      if (disposed || pendingFrame !== undefined) return;
      pendingFrame = scheduler.request(() => {
        pendingFrame = undefined;
        update();
      });
    };

    const onScrollEvent = (): void => {
      requestFrame();
    };

    const applyDrag = (drag: DragState, pointer: number): void => {
      const room = drag.track - drag.thumb;
      if (!(room > 0)) return;
      const max = maxScroll(drag.axis);
      if (max <= 0) return;
      const delta = finite(pointer) - drag.pointer;
      applyScroll(drag.axis, clamp(drag.scroll + (delta * max) / room, 0, max));
    };

    const m = machine<ScrollStates, ScrollAreaContext, ScrollAreaEvents>({
      initial: "idle",
      create: () => ({ drag: undefined }),
      states: {
        idle: {
          on: {
            start: {
              // A thumb as long as its track means there is nothing to scroll;
              // the bar is hidden in that case, so the press is a no-op that
              // never enters the drag state.
              guard: (_context, event) => event.track > 0 && event.thumb < event.track,
              to: "dragging",
              assign: (_context, event) => ({ drag: { ...event } }),
            },
          },
        },
        dragging: {
          on: {
            move: {
              to: "dragging",
              effect: (context, event) => {
                const drag = context.drag;
                if (drag !== undefined) applyDrag(drag, event.pointer);
              },
            },
            end: { to: "idle", assign: () => ({ drag: undefined }) },
            // A cancelled pointer is a finished drag: the thumb stays where the
            // last move put it, because the scroll position is already real.
            cancel: { to: "idle", assign: () => ({ drag: undefined }) },
          },
        },
      },
    });

    const pointerCoordinate = (event: PointerEvent, axis: Axis): number =>
      axis === "y" ? event.clientY : event.clientX;

    const coordinates = (): ScrollMetrics =>
      viewport === undefined ? ZERO_METRICS : readMetrics(viewport);

    const onThumbPointerDown = (event: Event, axis: Axis): void => {
      if (!(event instanceof PointerEvent)) return;
      if (!m.machine.matches("idle")) return;
      event.preventDefault();
      const thumb = event.currentTarget;
      if (thumb instanceof HTMLElement) thumb.focus();
      const live = coordinates();
      const geometry = geometryOf(live, axis);
      if (!geometry.visible) return;
      const track = tracks[axis];
      const trackLength =
        track === undefined
          ? 0
          : axis === "y"
            ? finite(track.clientHeight)
            : finite(track.clientWidth);
      const thumbLength = trackLength * (geometry.size / 100);
      m.send("start", {
        axis,
        pointerId: event.pointerId,
        pointer: pointerCoordinate(event, axis),
        scroll: geometry.scroll,
        track: trackLength,
        thumb: thumbLength,
      });
      if (m.machine.matches("dragging") && thumb instanceof Element) {
        try {
          thumb.setPointerCapture?.(event.pointerId);
        } catch {
          // A synthetic event has no active pointer to capture.
        }
      }
    };

    const onPointerMove = (event: Event): void => {
      if (!(event instanceof PointerEvent)) return;
      const drag = m.context().drag;
      if (drag === undefined || !m.machine.matches("dragging")) return;
      event.preventDefault();
      m.send("move", { pointer: pointerCoordinate(event, drag.axis) });
    };

    const endDrag = (event: Event, type: "end" | "cancel"): void => {
      if (!(event instanceof PointerEvent)) return;
      const drag = m.context().drag;
      if (drag === undefined) return;
      m.send(type, undefined);
      try {
        const target = event.target;
        if (target instanceof Element) target.releasePointerCapture?.(drag.pointerId);
      } catch {
        // Nothing captured this pointer; releasing is already the desired state.
      }
    };

    const onThumbKeyDown = (event: Event, axis: Axis): void => {
      if (!(event instanceof KeyboardEvent)) return;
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
      if (handled) event.preventDefault();
    };

    /**
     * Keyboard scrolling for the region itself.
     *
     * APG makes a scrollable region focusable so keyboard users can scroll it,
     * and a region that takes the tab stop but answers no key is a dead end.
     * The bars' own keys are handled first and call preventDefault, so this
     * handler only sees keys that no bar claimed.
     */
    const onRegionKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || event.defaultPrevented) return;
      const axes = axesFor(props.peek().orientation);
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
        if (horizontal) applyScroll("x", atStart ? 0 : maxScroll("x"));
        if (vertical) applyScroll("y", atStart ? 0 : maxScroll("y"));
      } else {
        handled = false;
      }
      if (handled) event.preventDefault();
    };

    const viewportRef = (element: Element | null): void => {
      viewport = element instanceof HTMLElement ? element : undefined;
    };
    const verticalTrackRef = (element: Element | null): void => {
      tracks.y = element instanceof HTMLElement ? element : undefined;
    };
    const horizontalTrackRef = (element: Element | null): void => {
      tracks.x = element instanceof HTMLElement ? element : undefined;
    };

    return {
      api: {
        /** Scrolls to an offset; either axis may be left out. */
        scrollTo(position: Partial<ScrollPosition>): void {
          if (position.x !== undefined) applyScroll("x", position.x);
          if (position.y !== undefined) applyScroll("y", position.y);
        },
        /**
         * Scrolls to the end of the content, on the axes this orientation
         * enables. "End" means the maximum offset on both axes, which is the
         * bottom-right corner in a two-axis area.
         */
        scrollToEnd(): void {
          for (const axis of axesFor(props.peek().orientation)) {
            applyScroll(axis, maxScroll(axis));
          }
        },
        /** The position the element has right now, read from the DOM. */
        position(): ScrollPosition {
          const live = coordinates();
          return { x: live.x, y: live.y };
        },
        /**
         * Re-reads the viewport's box and content size. Hosts call it after a
         * layout change the component cannot observe (no ResizeObserver).
         */
        sync(): void {
          measure();
        },
      },
      mount() {
        const view = viewport;
        if (view !== undefined) {
          view.addEventListener("scroll", onScrollEvent, { passive: true });
          if (typeof ResizeObserver !== "undefined") {
            observer = new ResizeObserver(() => {
              measure();
            });
            observer.observe(view);
          }
        }
        // The constructor is silent about the position: the first paint renders
        // the props, and reporting a scroll nobody made would be a lie.
        measure();
        return () => {
          disposed = true;
          if (pendingFrame !== undefined) {
            scheduler.cancel(pendingFrame);
            pendingFrame = undefined;
          }
          view?.removeEventListener("scroll", onScrollEvent);
          observer?.disconnect();
          observer = undefined;
        };
      },
      view() {
        const p = props();
        const live = metrics();
        const axes = axesFor(p.orientation);
        const dragging = m.state() === "dragging";
        const size = Math.max(0, finite(p.scrollbarSize));

        const overflow =
          p.orientation === "vertical"
            ? "overflow-x: hidden; overflow-y: auto"
            : p.orientation === "horizontal"
              ? "overflow-x: auto; overflow-y: hidden"
              : "overflow: auto";
        // The padding keeps the content out from under the bar; box-sizing
        // keeps that padding inside the box the host gave the region.
        const padding: string[] = [];
        if (axes.includes("y")) padding.push("padding-right: " + size + "px");
        if (axes.includes("x")) padding.push("padding-bottom: " + size + "px");

        const viewportId = instanceIdFor(p.id, autoId);

        const viewportDescription: Child = {
          tag: "div",
          key: "viewport",
          ref: viewportRef,
          attrs: {
            "data-viewport": "",
            "data-slot": "scroll-area-viewport",
            id: viewportId,
            style: [
              overflow,
              "box-sizing: border-box",
              "scrollbar-width: none",
              "height: 100%",
              "width: 100%",
              ...padding,
            ].join("; "),
          },
          children: [
            {
              tag: "div",
              // The wrapper the reference styles: it grows to the content's
              // width on a horizontal axis and carries the content's padding,
              // which a viewport that is also the scroll box cannot do without
              // the padding becoming scroll distance.
              attrs: {
                "data-content": "",
                "data-part": "content",
                "data-slot": "scroll-area-content",
                style: "min-width: " + (axes.includes("x") ? "100%" : "0") + ";",
              },
              children: [...p.children],
            },
          ],
        };

        const bar = (axis: Axis): Child => {
          const geometry = geometryOf(live, axis);
          // A bar exists for every axis so a host can style both slots; it is
          // hidden when the orientation excludes the axis, and when the content
          // fits. Hidden is also what takes its thumb out of the tab path,
          // because a bar with nothing to scroll has nothing to offer.
          const enabled = axes.includes(axis);
          const visible = enabled && geometry.visible;
          const vertical = axis === "y";
          const trackStyle = vertical
            ? "position: absolute; top: 0; right: 0; bottom: 0; width: " + size + "px;"
            : "position: absolute; left: 0; right: 0; bottom: 0; height: " + size + "px;";
          const thumbStyle = vertical
            ? "position: absolute; left: 0; right: 0; top: " +
              geometry.offset +
              "%; height: " +
              geometry.size +
              "%;"
            : "position: absolute; top: 0; bottom: 0; left: " +
              geometry.offset +
              "%; width: " +
              geometry.size +
              "%;";
          return {
            tag: "div",
            key: "bar:" + axis,
            ref: vertical ? verticalTrackRef : horizontalTrackRef,
            attrs: {
              "data-axis": axisName(axis),
              "data-scrollbar": "",
              "data-slot": "scroll-area-scrollbar",
              // Hidden rather than unmounted: a host styles the bar, and a node
              // that keeps its identity does not restart a transition when the
              // content starts overflowing.
              hidden: visible ? undefined : true,
              style: trackStyle,
            },
            children: [
              {
                tag: "div",
                key: "thumb",
                attrs: {
                  "data-thumb": "",
                  "data-slot": "scroll-area-thumb",
                  "data-axis": axisName(axis),
                  role: "scrollbar",
                  "aria-orientation": axisName(axis),
                  "aria-controls": instanceIdFor(p.id, autoId),
                  "aria-valuemin": 0,
                  "aria-valuemax": Math.round(geometry.max),
                  "aria-valuenow": Math.round(geometry.scroll),
                  tabindex: enabled ? 0 : undefined,
                  style: thumbStyle,
                },
                on: {
                  pointerdown: (event) => {
                    onThumbPointerDown(event, axis);
                  },
                  keydown: (event) => {
                    onThumbKeyDown(event, axis);
                  },
                },
              },
            ],
          };
        };

        // Two bars, in a fixed order, so the markup does not depend on the
        // orientation and a stylesheet can address either axis.
        const children: Child[] = [viewportDescription, bar("x"), bar("y")];
        if (p.orientation === "both") {
          // The square where the two bars meet. A real element, not a gap: the
          // bars stop short of it, and a stylesheet paints it as part of the
          // frame. Purely decorative, so it is hidden from assistive tech.
          children.push({
            tag: "div",
            key: "corner",
            attrs: {
              "data-part": "corner",
              "data-slot": "scroll-area-corner",
              "aria-hidden": "true",
              style:
                "position: absolute; right: 0; bottom: 0; width: " +
                size +
                "px; height: " +
                size +
                "px;",
            },
          });
        }

        // The region takes the tab stop only when there is something to scroll
        // on an axis this orientation enables; otherwise its scroll keys are
        // all no-ops and the stop is dead weight in the page's tab order.
        const scrollable = axes.some((axis) => geometryOf(live, axis).visible);

        return {
          tag: "div",
          attrs: {
            // A named region is a landmark; the conditional tab stop is what
            // lets a keyboard user reach the scroll keys without a mouse, and
            // what keeps the region out of the tab order when nothing scrolls.
            role: "region",
            "data-slot": "scroll-area",
            tabindex: scrollable ? 0 : undefined,
            "aria-label": p.label === "" ? undefined : p.label,
            "data-orientation": p.orientation,
            "data-scroll-x": live.x,
            "data-scroll-y": live.y,
            "data-scrollable-x":
              axes.includes("x") && geometryOf(live, "x").visible ? "" : undefined,
            "data-scrollable-y":
              axes.includes("y") && geometryOf(live, "y").visible ? "" : undefined,
            "data-dragging": dragging && m.context().drag !== undefined ? "" : undefined,
            style: "position: relative",
          },
          on: {
            keydown: onRegionKeyDown,
            pointermove: onPointerMove,
            pointerup: (event) => {
              endDrag(event, "end");
            },
            pointercancel: (event) => {
              endDrag(event, "cancel");
            },
          },
          children,
        };
      },
    };
  },
});