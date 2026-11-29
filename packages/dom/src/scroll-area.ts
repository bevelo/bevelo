// DOM measurement and imperative scroll effects for a scroll-area viewport.
// The primitive owns the geometry and input policy; this binding is the edge
// that reads boxes, writes scroll offsets, focuses thumbs and owns pointer
// capture on the elements the framework adapter rendered.
//
// @stable — follows semver.

/** One scroll axis, spelled the way the primitive spells it. */
export type ScrollAreaDomAxis = "x" | "y";

/** The elements a framework adapter rendered for one scroll area. */
export interface ScrollAreaDomElements {
  viewport(): HTMLElement | null;
  track(axis: ScrollAreaDomAxis): HTMLElement | null;
  thumb(axis: ScrollAreaDomAxis): HTMLElement | null;
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/**
 * Create the imperative channel a scroll-area primitive consumes.
 *
 * Every method reads the element lazily, so the channel may be created before
 * the refs resolve and keeps working when a framework re-renders the same node.
 */
export function createScrollAreaChannel(elements: ScrollAreaDomElements) {
  return {
    read() {
      const viewport = elements.viewport();
      if (viewport === null) {
        return {
          x: 0,
          y: 0,
          clientWidth: 0,
          clientHeight: 0,
          scrollWidth: 0,
          scrollHeight: 0,
        };
      }
      return {
        x: finite(viewport.scrollLeft),
        y: finite(viewport.scrollTop),
        clientWidth: finite(viewport.clientWidth),
        clientHeight: finite(viewport.clientHeight),
        scrollWidth: finite(viewport.scrollWidth),
        scrollHeight: finite(viewport.scrollHeight),
      };
    },
    scroll(axis: ScrollAreaDomAxis, value: number) {
      const viewport = elements.viewport();
      if (viewport === null) {
        return;
      }
      if (axis === "y") {
        viewport.scrollTop = value;
      } else {
        viewport.scrollLeft = value;
      }
    },
    trackLength(axis: ScrollAreaDomAxis) {
      const track = elements.track(axis);
      if (track === null) {
        return 0;
      }
      return axis === "y" ? finite(track.clientHeight) : finite(track.clientWidth);
    },
    focusThumb(axis: ScrollAreaDomAxis) {
      elements.thumb(axis)?.focus();
    },
    captureThumb(axis: ScrollAreaDomAxis, pointerId: number) {
      elements.thumb(axis)?.setPointerCapture?.(pointerId);
    },
    releaseThumb(axis: ScrollAreaDomAxis, pointerId: number) {
      elements.thumb(axis)?.releasePointerCapture?.(pointerId);
    },
  };
}
