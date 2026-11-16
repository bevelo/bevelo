// Where a floating element goes relative to an anchor.
//
// Two halves, deliberately separated:
//
// 1. `computePosition` is pure arithmetic over rectangles. Anchor, floating size
//    and viewport arrive as numbers, so every placement, every flip and every
//    clamp is testable without a browser — and the same result comes back in
//    jsdom, in a hidden tab and in a real page, because nothing here measures.
// 2. `positionElement` is the one DOM binding in the engine: it reads the two
//    rects, hands them to the pure function, writes the result onto the element
//    and keeps it correct while the anchor moves or the floating element
//    resizes. All of its resources (a ResizeObserver, two window listeners) are
//    removed by `destroy`.
//
// Two consequences are intentional:
//
// - Coordinates are viewport coordinates, because that is what
//   getBoundingClientRect reports. The stylesheet that consumes them therefore
//   wants `position: fixed`; converting to document coordinates here would have
//   to re-add scroll offsets that the scroll listener is already reacting to.
// - Flipping has an order, not a preference score: preferred side, then the
//   opposite side, then the two perpendicular sides, then clamping. The returned
//   placement says which one actually fit, so a stylesheet can hang its
//   transform-origin on it.
//
// Alignment is physical: "start" is the left/top edge regardless of writing
// direction. A positioning engine that guessed at direction would have to read
// computed styles, which is the measurement this module exists to avoid.
//
// @stable — follows semver.

export const PLACEMENTS = [
  "top",
  "top-start",
  "top-end",
  "bottom",
  "bottom-start",
  "bottom-end",
  "left",
  "left-start",
  "left-end",
  "right",
  "right-start",
  "right-end",
] as const;

export type Placement = (typeof PLACEMENTS)[number];

export type Side = "top" | "bottom" | "left" | "right";
export type Alignment = "start" | "center" | "end";

/** A rectangle in viewport coordinates, as getBoundingClientRect reports it. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The size of something that has no position yet. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The distance kept between the anchor and the floating element. */
export const DEFAULT_OFFSET = 8;

/** The distance kept between the floating element and the viewport edge. */
export const DEFAULT_PADDING = 8;

export interface ComputePositionInput {
  readonly anchor: Rect;
  readonly floating: Size;
  readonly viewport: Size;
  readonly placement: Placement;
  /** Gap from the anchor along the placement's axis. Defaults to 8. */
  readonly offset?: number | undefined;
  /** Minimum distance from the viewport edge. Defaults to 8. */
  readonly padding?: number | undefined;
}

export interface ComputedPosition {
  /** Left edge, in viewport coordinates. */
  readonly x: number;
  /** Top edge, in viewport coordinates. */
  readonly y: number;
  /** The placement that was used, after any flip. */
  readonly placement: Placement;
}

const OPPOSITE: Record<Side, Side> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

/**
 * Which sides are tried when neither the preferred side nor its opposite fits.
 *
 * A fixed order rather than "the side with more room": choosing by available
 * space makes the answer depend on numbers that change on every scroll, so the
 * overlay would jump between sides at the boundary. A fixed order means the
 * result is a function of the preferred placement, which is what a caller can
 * reason about and test.
 */
const PERPENDICULAR: Record<Side, readonly Side[]> = {
  top: ["right", "left"],
  bottom: ["right", "left"],
  left: ["top", "bottom"],
  right: ["top", "bottom"],
};

function splitPlacement(placement: Placement): { side: Side; alignment: Alignment } {
  const dash = placement.indexOf("-");
  if (dash === -1) {
    return { side: placement as Side, alignment: "center" };
  }
  return {
    side: placement.slice(0, dash) as Side,
    alignment: placement.slice(dash + 1) as Alignment,
  };
}

function joinPlacement(side: Side, alignment: Alignment): Placement {
  return (alignment === "center" ? side : `${side}-${alignment}`) as Placement;
}

/** The offset of the floating element's cross axis inside the anchor's. */
function alignmentOffset(anchorSize: number, floatingSize: number, alignment: Alignment): number {
  switch (alignment) {
    case "start":
      return 0;
    case "end":
      return anchorSize - floatingSize;
    default:
      return (anchorSize - floatingSize) / 2;
  }
}

function coordinatesFor(
  side: Side,
  alignment: Alignment,
  anchor: Rect,
  floating: Size,
  offset: number,
): { x: number; y: number } {
  switch (side) {
    case "top":
      return {
        x: anchor.x + alignmentOffset(anchor.width, floating.width, alignment),
        y: anchor.y - floating.height - offset,
      };
    case "bottom":
      return {
        x: anchor.x + alignmentOffset(anchor.width, floating.width, alignment),
        y: anchor.y + anchor.height + offset,
      };
    case "left":
      return {
        x: anchor.x - floating.width - offset,
        y: anchor.y + alignmentOffset(anchor.height, floating.height, alignment),
      };
    default:
      return {
        x: anchor.x + anchor.width + offset,
        y: anchor.y + alignmentOffset(anchor.height, floating.height, alignment),
      };
  }
}

/**
 * Whether a side has room for the floating element along the axis it grows in.
 *
 * Only the placement's own axis decides a flip. A "bottom-start" that runs off
 * the right edge has room below the anchor — it needs shifting along the cross
 * axis, not a new side — and flipping for it would put the overlay above the
 * anchor for no reason. The cross axis is the clamp's job, below.
 */
function overflowsMainAxis(
  side: Side,
  position: { x: number; y: number },
  floating: Size,
  viewport: Size,
  padding: number,
): boolean {
  switch (side) {
    case "top":
      return position.y < padding;
    case "bottom":
      return position.y + floating.height > viewport.height - padding;
    case "left":
      return position.x < padding;
    default:
      return position.x + floating.width > viewport.width - padding;
  }
}

/**
 * Clamps one axis into the padded viewport.
 *
 * When the floating element is wider than the padded viewport both bounds
 * cannot hold at once; the lower bound wins, so the element's leading edge stays
 * visible and its trailing edge is the part that overflows. That is the useful
 * failure: an overlay too big for its viewport should still start on screen.
 */
function clampAxis(value: number, size: number, viewport: number, padding: number): number {
  const max = viewport - size - padding;
  return Math.min(Math.max(value, padding), Math.max(padding, max));
}

/**
 * The placement and viewport position of a floating element.
 *
 * Order of preference: the placement asked for, the opposite side (a flip), the
 * perpendicular sides, and finally the preferred side clamped into the padded
 * viewport. A candidate wins when its own axis has room; the cross axis is then
 * clamped, which is what keeps a wide panel that runs off the right edge below
 * its anchor instead of flipping above it. Nothing is measured, so the same
 * numbers always give the same answer.
 */
export function computePosition(input: ComputePositionInput): ComputedPosition {
  const offset = input.offset ?? DEFAULT_OFFSET;
  const padding = input.padding ?? DEFAULT_PADDING;
  const { side, alignment } = splitPlacement(input.placement);

  const candidates: Side[] = [side, OPPOSITE[side], ...PERPENDICULAR[side]];
  for (const candidate of candidates) {
    const position = coordinatesFor(candidate, alignment, input.anchor, input.floating, offset);
    if (!overflowsMainAxis(candidate, position, input.floating, input.viewport, padding)) {
      return {
        // A fitting candidate still goes through the clamp so that a fractional
        // viewport edge cannot leave it one pixel outside the padding.
        x: clampAxis(position.x, input.floating.width, input.viewport.width, padding),
        y: clampAxis(position.y, input.floating.height, input.viewport.height, padding),
        placement: joinPlacement(candidate, alignment),
      };
    }
  }

  const fallback = coordinatesFor(side, alignment, input.anchor, input.floating, offset);
  return {
    x: clampAxis(fallback.x, input.floating.width, input.viewport.width, padding),
    y: clampAxis(fallback.y, input.floating.height, input.viewport.height, padding),
    placement: input.placement,
  };
}

export interface PositionElementOptions {
  /** The preferred placement. Defaults to "bottom". */
  readonly placement?: Placement | undefined;
  readonly offset?: number | undefined;
  readonly padding?: number | undefined;
}

/** A live binding between two elements and the maths above. */
export interface PositionBinding {
  /** Re-reads both rects and rewrites the transform and data-placement. */
  update(): void;
  /** Removes the observer and both window listeners. Idempotent. */
  destroy(): void;
  /** The placement currently written, i.e. the one that last fit. */
  placement(): Placement;
}

const DEFAULT_PLACEMENT: Placement = "bottom";

function viewportSize(doc: Document): Size {
  const view = doc.defaultView;
  const width = view?.innerWidth ?? doc.documentElement.clientWidth;
  const height = view?.innerHeight ?? doc.documentElement.clientHeight;
  // A hidden tab can report zero; the document element's box is the fallback
  // that still describes the layout viewport.
  if (width <= 0 || height <= 0) {
    return {
      width: doc.documentElement.clientWidth || width,
      height: doc.documentElement.clientHeight || height,
    };
  }
  return { width, height };
}

function resizeObserverFor(doc: Document): typeof ResizeObserver | undefined {
  const view = doc.defaultView as
    | (Window & { ResizeObserver?: typeof ResizeObserver })
    | null;
  if (view && typeof view.ResizeObserver === "function") {
    return view.ResizeObserver;
  }
  // jsdom ships no ResizeObserver; an engine without one still positions, it
  // just cannot notice content changes on its own.
  if (typeof globalThis.ResizeObserver === "function") {
    return globalThis.ResizeObserver;
  }
  return undefined;
}

/**
 * Positions a floating element against an anchor, and keeps it there.
 *
 * The element is positioned once immediately, so a caller that never calls
 * update() still gets a correct first frame. Afterwards one ResizeObserver on
 * the floating element and one window scroll listener (capture, so scrolls
 * inside nested containers count) and one resize listener keep it correct.
 * `destroy` removes exactly those.
 *
 * The binding writes only `transform` and `data-placement`: the caller's
 * stylesheet owns `position` and every other property, and writing layout
 * properties from here would make the engine's measurements self-invalidating.
 */
export function positionElement(
  anchor: Element,
  floating: Element,
  options: PositionElementOptions = {},
): PositionBinding {
  const doc = floating.ownerDocument;
  const preferred = options.placement ?? DEFAULT_PLACEMENT;
  let current: Placement = preferred;
  let destroyed = false;

  const update = (): void => {
    if (destroyed) {
      return;
    }
    const anchorRect = anchor.getBoundingClientRect();
    const floatingRect = floating.getBoundingClientRect();
    const position = computePosition({
      anchor: {
        x: anchorRect.x,
        y: anchorRect.y,
        width: anchorRect.width,
        height: anchorRect.height,
      },
      floating: { width: floatingRect.width, height: floatingRect.height },
      viewport: viewportSize(doc),
      placement: preferred,
      offset: options.offset,
      padding: options.padding,
    });
    current = position.placement;
    // Element has no `style` in the DOM typings even though every element the
    // kit positions (an HTML overlay panel) does; a non-HTML element simply has
    // no style declaration to write.
    const styled = floating as Element & { style?: CSSStyleDeclaration };
    if (styled.style) {
      styled.style.transform = `translate(${position.x}px, ${position.y}px)`;
    }
    floating.setAttribute("data-placement", current);
  };

  update();

  const Observer = resizeObserverFor(doc);
  const observer = Observer ? new Observer(update) : undefined;
  observer?.observe(floating);

  const view = doc.defaultView;
  view?.addEventListener("scroll", update, true);
  view?.addEventListener("resize", update);

  return {
    update,
    destroy() {
      if (destroyed) {
        return;
      }
      destroyed = true;
      observer?.disconnect();
      view?.removeEventListener("scroll", update, true);
      view?.removeEventListener("resize", update);
    },
    placement: () => current,
  };
}
