// The scroll-snap driver of a drawer in sheet mode, on the bottom side: the
// viewport is the scroller, so a finger's drag is the browser's own scrolling.
//
// This module owns the scroller's geometry and the scroll's lifecycle, and
// nothing else. It reports the extent the scroll position stands for, and when
// a finger's scroll has ended; the engine decides what that means for the panel.
//
// Geometry. The viewport's content is a runway as tall as the viewport plus the
// closed depth, then the panel. A scroll position `top` puts the panel's edge
// `top - SCROLL_RUNWAY` px from the viewport's edge, so the extent a position
// stands for is `top - SCROLL_RUNWAY`. Every place, and the closed snap while the
// drawer may close, has a snap marker at its own `extent + SCROLL_RUNWAY`.
//
// Rules the driver keeps:
// - A finger that starts while the panel is moving holds it: snapping is off
//   until the scroll ends, so the held position stays where the finger found it.
// - The scroll's end, not the finger's lift, decides the place: a scroll that
//   ends after the finger lifted is reported once, and a finger that lifts after
//   the scroll ended is reported at once.
//
// Internal module: not a public subpath.

import { closedExtent } from "../foundation/popups/drawer-snap";

/** How far the closed place sits above the scroll origin, px. */
export const SCROLL_RUNWAY = -closedExtent("bottom");

/**
 * The extent of the closed snap marker: the panel's edge on the viewport's edge.
 * A fling that carries the panel off the screen stops here, so the drawer is
 * dismissed as it leaves the screen rather than after it has gone.
 */
export const SNAP_CLOSED_EXTENT = 0;

/** The snap type the viewport rests with. */
export const SCROLL_SNAP_TYPE = "y mandatory";

const RUNWAY_ATTRIBUTE = "data-drawer-runway";
const MARKER_ATTRIBUTE = "data-drawer-snap-marker";
/** The idle time after which a scroll counts as ended, where the browser has no `scrollend`. */
const SCROLL_END_FALLBACK_MS = 120;

/** The scroll position that rests the panel at an extent. */
export function scrollTopOf(extent: number): number {
  return extent + SCROLL_RUNWAY;
}

/** The extent a scroll position stands for. */
export function extentOfScrollTop(top: number): number {
  return top - SCROLL_RUNWAY;
}

/** The engine's side of the driver. */
export interface ScrollSnapHost {
  /** Whether a settle is moving the panel. */
  moving(): boolean;
  /** Holds the panel where it is, before the finger's scroll moves it. */
  hold(): void;
  /** The scroll moved to this extent. `touching` tells whether a finger drives it. */
  scrolled(extent: number, touching: boolean): void;
  /** The scroll has ended, or a finger that held the panel lifted. `dragged` is false for a hold that never scrolled. */
  released(dragged: boolean): void;
}

/** Lays out the runway and one marker per extent, ascending, on the viewport. */
export function layoutSnapMarkers(viewport: HTMLElement, extents: readonly number[]): void {
  removeSnapMarkers(viewport);
  const doc = viewport.ownerDocument;
  const runway = doc.createElement("div");
  runway.setAttribute(RUNWAY_ATTRIBUTE, "");
  runway.setAttribute("aria-hidden", "true");
  runway.style.cssText = `flex: none; height: calc(100% + ${SCROLL_RUNWAY}px); pointer-events: none;`;
  viewport.prepend(runway);
  for (const extent of extents) {
    const marker = doc.createElement("div");
    marker.setAttribute(MARKER_ATTRIBUTE, "");
    marker.setAttribute("aria-hidden", "true");
    marker.style.cssText =
      `position: absolute; left: 0; right: 0; height: 0; pointer-events: none; ` +
      `top: ${scrollTopOf(extent)}px; scroll-snap-align: start;`;
    viewport.append(marker);
  }
}

/** Removes the runway and the markers the layout added. */
export function removeSnapMarkers(viewport: HTMLElement): void {
  viewport.querySelectorAll(`:scope > [${RUNWAY_ATTRIBUTE}], :scope > [${MARKER_ATTRIBUTE}]`).forEach((node) => {
    node.remove();
  });
}

/**
 * Attaches the scroll-snap driver to the viewport. Returns the detach, which
 * removes its listeners and any hold it still has.
 */
export function attachScrollSnapDriver(viewport: HTMLElement, host: ScrollSnapHost): () => void {
  const win = viewport.ownerDocument.defaultView;
  const native = win !== null && "onscrollend" in viewport;
  let touching = false;
  let scrolling = false;
  let moved = false;
  let held = false;
  let heldTop = 0;
  let fallback: ReturnType<typeof setTimeout> | undefined;

  const restoreSnap = (): void => {
    viewport.style.scrollSnapType = SCROLL_SNAP_TYPE;
  };

  /** Called when no finger drives a scroll and none is in flight. */
  const release = (): void => {
    const acted = moved || held;
    moved = false;
    if (acted) {
      host.released(!held || Math.abs(viewport.scrollTop - heldTop) > 1);
    }
    if (held) {
      held = false;
      restoreSnap();
    }
  };

  const endScroll = (): void => {
    fallback = undefined;
    scrolling = false;
    if (!touching) {
      release();
    }
  };

  const onScroll = (): void => {
    scrolling = true;
    moved = true;
    host.scrolled(extentOfScrollTop(viewport.scrollTop), touching);
    if (!native) {
      if (fallback !== undefined) {
        clearTimeout(fallback);
      }
      fallback = setTimeout(endScroll, SCROLL_END_FALLBACK_MS);
    }
  };

  const onScrollEnd = (): void => {
    if (native) {
      endScroll();
    }
  };

  const onTouchStart = (): void => {
    touching = true;
    if (host.moving()) {
      // Snapping would pull a held position to the nearest marker, so it waits for the scroll's end.
      held = true;
      viewport.style.scrollSnapType = "none";
      host.hold();
      heldTop = viewport.scrollTop;
    }
  };

  const onTouchEnd = (): void => {
    touching = false;
    if (!scrolling) {
      release();
    }
  };

  viewport.addEventListener("scroll", onScroll, { passive: true });
  viewport.addEventListener("scrollend", onScrollEnd, { passive: true });
  viewport.addEventListener("touchstart", onTouchStart, { passive: true });
  viewport.addEventListener("touchend", onTouchEnd, { passive: true });
  viewport.addEventListener("touchcancel", onTouchEnd, { passive: true });

  return () => {
    viewport.removeEventListener("scroll", onScroll);
    viewport.removeEventListener("scrollend", onScrollEnd);
    viewport.removeEventListener("touchstart", onTouchStart);
    viewport.removeEventListener("touchend", onTouchEnd);
    viewport.removeEventListener("touchcancel", onTouchEnd);
    if (fallback !== undefined) {
      clearTimeout(fallback);
      fallback = undefined;
    }
    if (held) {
      held = false;
      restoreSnap();
    }
    touching = false;
    scrolling = false;
    moved = false;
  };
}
