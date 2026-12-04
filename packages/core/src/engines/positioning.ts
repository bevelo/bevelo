// Where a floating element goes relative to an anchor.
//
// Two halves, deliberately separated:
//
// 1. The placement arithmetic is the popups foundation's: `solvePosition` chooses
//    the side and the position, and `solveSize` turns the room that side leaves
//    into the size a stylesheet caps with. This file holds no copy of that
//    arithmetic, so every popup flips and clamps the same way; it holds only the
//    half that needs a document.
// 2. `positionElement` is the one DOM binding in the engine: it reads the two
//    rects and the visible viewport, hands them to the solvers, writes the answer
//    onto the element and keeps it correct while the anchor moves or the floating
//    element resizes. All of its resources (a ResizeObserver, two window
//    listeners) are removed by `destroy`.
//
// Three consequences are intentional:
//
// - Coordinates are viewport coordinates, because that is what
//   getBoundingClientRect reports. The stylesheet that consumes them therefore
//   wants `position: fixed`; converting to document coordinates here would have
//   to re-add scroll offsets that the scroll listener is already reacting to.
// - The boundary is the *visible* viewport, not the layout one: an overlay that
//   fits the page but sits under the on-screen keyboard, or half outside a
//   pinch-zoom, has not fitted anything the user can see. The platform
//   foundation's viewport module decides that rectangle, so a component that
//   already asks it for another reason gets the same answer.
// - The binding writes `transform` (snapped to device pixels), `data-placement`
//   and the custom properties a stylesheet reads: `--available-width` and
//   `--available-height` (the room the chosen side leaves), `--anchor-width`,
//   `--anchor-height`, `--transform-origin` and `--arrow-offset`. It writes no
//   layout property on the popup: a max-height written from here would change
//   the measurement the next update reads, and the two would chase each other.
//
// Alignment is physical: "start" is the left/top edge regardless of writing
// direction. A positioning engine that guessed at direction would have to read
// computed styles, which is the measurement this module exists to avoid.
//
// @stable

import {
  DEFAULT_ARROW_PADDING,
  DEFAULT_OFFSET as SOLVER_OFFSET,
  DEFAULT_PADDING as SOLVER_PADDING,
} from "../foundation/popups/axis";
import { solvePosition } from "../foundation/popups/position";
import { solveSize } from "../foundation/popups/size";
import { readViewportMetrics, visibleRect } from "@bevelo/dom";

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

/**
 * The distance kept between the anchor and the floating element.
 *
 * An alias of the solver's default rather than a second number that happens to
 * hold the same value: the engine is the module a component imports, and the
 * foundation is the module that decides.
 */
export const DEFAULT_OFFSET = SOLVER_OFFSET;

/** The distance kept between the floating element and the boundary's edges. */
export const DEFAULT_PADDING = SOLVER_PADDING;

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

/**
 * The placement and viewport position of a floating element.
 *
 * The answer is `solvePosition`'s; this shape only restates it in the three
 * fields the package's public surface publishes. The viewport is the boundary, so the origin is the
 * origin.
 */
export function computePosition(input: ComputePositionInput): ComputedPosition {
  const solution = solvePosition({
    anchor: input.anchor,
    floating: input.floating,
    boundary: { x: 0, y: 0, width: input.viewport.width, height: input.viewport.height },
    placement: input.placement,
    offset: input.offset,
    padding: input.padding,
  });
  return { x: solution.x, y: solution.y, placement: solution.placement };
}

export interface PositionElementOptions {
  /** The preferred placement. Defaults to "bottom". */
  readonly placement?: Placement | undefined;
  readonly offset?: number | undefined;
  readonly padding?: number | undefined;
  /**
   * Shift along the anchor, measured inward from the aligned edge. See
   * `SidePointInput.alignOffset` in the popups foundation.
   */
  readonly alignOffset?: number | undefined;
  /**
   * The rectangle the floating element must stay inside, in viewport
   * coordinates. Defaults to the visible viewport; supply a collision boundary
   * (for instance a clipping ancestor's rect) to position inside that instead.
   * Read again on every update.
   */
  readonly boundary?: (() => Rect | undefined) | undefined;
  /**
   * The arrow element, read on every update. When present the binding measures
   * it and positions it against the anchor-facing edge; a missing element only
   * skips the arrow that update. The caller owns its stylesheet (size, border,
   * rotation); the binding writes `position: absolute`, `left` or `top`,
   * `data-side`, `data-align` and `data-arrow-clamped`.
   */
  readonly arrow?: (() => Element | undefined) | undefined;
  /** Distance kept between the arrow and the floating element's corners. */
  readonly arrowPadding?: number | undefined;
  /**
   * Runs once each time an anchor still on the page stops rendering (hidden,
   * or inside a hidden ancestor). The floating element stays where it was
   * rather than jumping to a corner.
   */
  readonly onAnchorHidden?: (() => void) | undefined;
}

/** A live binding between two elements and the maths above. */
export interface PositionBinding {
  /** Re-reads both rects and rewrites the transform and data-placement. */
  update(): void;
  /** Removes the observer and both window listeners. Idempotent. */
  destroy(): void;
  /** The placement currently written, i.e. the one that last decided. */
  placement(): Placement;
}

const DEFAULT_PLACEMENT: Placement = "bottom";

// A reposition that lands where the last one did leaves the attributes alone,
// so observers of the popup see only real changes.
function setChanged(element: Element, name: string, value: string): void {
  if (element.getAttribute(name) !== value) {
    element.setAttribute(name, value);
  }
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
 * The point on the popup its scale animates from: the anchor's aligned edge or
 * centre on the edge that faces the anchor, relative to the popup's corner.
 */
function transformOrigin(
  side: Side,
  align: Alignment,
  anchor: Rect,
  size: Size,
  x: number,
  y: number,
): readonly [number, number] {
  if (side === "top" || side === "bottom") {
    const along =
      align === "center"
        ? anchor.x + anchor.width / 2 - x
        : align === "start"
          ? anchor.x - x
          : anchor.x + anchor.width - x;
    return [along, side === "bottom" ? 0 : size.height];
  }
  const along =
    align === "center"
      ? anchor.y + anchor.height / 2 - y
      : align === "start"
        ? anchor.y - y
        : anchor.y + anchor.height - y;
  return [side === "right" ? 0 : size.width, along];
}

/** Whether an element renders a box, seeing through a `display: contents` one. */
function rendered(element: Element, rect: DOMRect): boolean {
  if (rect.width > 0 || rect.height > 0 || element.getClientRects().length > 0) {
    return true;
  }
  const view = element.ownerDocument.defaultView;
  if (view === null || view.getComputedStyle(element).display !== "contents") {
    return false;
  }
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  return range.getClientRects().length > 0;
}

/** The rectangle a popup must stay inside: what the user can actually see. */
function boundaryOf(doc: Document): Rect {
  const view = doc.defaultView;
  if (view === null) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  return visibleRect(readViewportMetrics(view));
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
 * The binding writes only `transform`, `data-placement` and the available-room
 * custom properties: the caller's stylesheet owns `position`, `max-*` and every
 * other property, and writing layout properties from here would make the
 * engine's measurements self-invalidating.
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
  let placed = false;
  let anchorRendered = false;

  const update = (): void => {
    if (destroyed) {
      return;
    }
    const anchorRect = anchor.getBoundingClientRect();
    const shown = anchor.isConnected && rendered(anchor, anchorRect);
    if (placed && !shown) {
      // Asked once per time the anchor hides, and only for an anchor seen
      // rendering: a removed anchor is the host's business, not a dismissal.
      if (anchor.isConnected && anchorRendered) {
        anchorRendered = false;
        options.onAnchorHidden?.();
      }
      return;
    }
    anchorRendered = shown;
    placed = true;
    const floatingRect = floating.getBoundingClientRect();
    const boundary = options.boundary?.() ?? boundaryOf(doc);
    const anchorBox: Rect = {
      x: anchorRect.x,
      y: anchorRect.y,
      width: anchorRect.width,
      height: anchorRect.height,
    };
    const content: Size = { width: floatingRect.width, height: floatingRect.height };
    const arrowElement = options.arrow?.();
    const arrowSize: Size | undefined =
      arrowElement === undefined
        ? undefined
        : (() => {
            const rect = arrowElement.getBoundingClientRect();
            return { width: rect.width, height: rect.height };
          })();
    const position = solvePosition({
      anchor: anchorBox,
      floating: content,
      boundary,
      placement: preferred,
      offset: options.offset,
      alignOffset: options.alignOffset,
      padding: options.padding,
      arrow: arrowSize,
      arrowPadding: options.arrowPadding,
    });
    current = position.placement;
    // The room this side leaves, as the numbers a stylesheet caps with
    // (`max-height: min(18rem, var(--available-height))`). The cap is published
    // rather than applied: see the module header.
    const room = solveSize({
      side: position.side,
      anchor: anchorBox,
      boundary,
      content,
      offset: options.offset,
      padding: options.padding,
    });
    // Element has no `style` in the DOM typings even though every element the
    // kit positions (an HTML overlay panel) does; a non-HTML element simply has
    // no style declaration to write.
    const styled = floating as Element & { style?: CSSStyleDeclaration };
    // On the device's pixel grid, so text inside renders the same each time.
    const ratio = doc.defaultView?.devicePixelRatio || 1;
    const snap = (value: number): number => Math.round(value * ratio) / ratio;
    const x = snap(position.x);
    const y = snap(position.y);
    const vertical = position.side === "top" || position.side === "bottom";
    if (styled.style) {
      styled.style.transform = `translate(${x}px, ${y}px)`;
      styled.style.setProperty("--available-width", `${room.maxWidth}px`);
      styled.style.setProperty("--available-height", `${room.maxHeight}px`);
      styled.style.setProperty("--anchor-width", `${anchorBox.width}px`);
      styled.style.setProperty("--anchor-height", `${anchorBox.height}px`);
      const [originX, originY] = transformOrigin(position.side, position.alignment, anchorBox, content, x, y);
      styled.style.setProperty("--transform-origin", `${Math.round(originX)}px ${Math.round(originY)}px`);
      // Where the anchor's centre falls along the edge facing it, from the start
      // of the padding box, so a ::before can draw the arrow without an element.
      const padding = options.arrowPadding ?? DEFAULT_ARROW_PADDING;
      const centre = vertical
        ? anchorBox.x + anchorBox.width / 2 - x - floating.clientLeft
        : anchorBox.y + anchorBox.height / 2 - y - floating.clientTop;
      const length = vertical ? floating.clientWidth : floating.clientHeight;
      const edge = Math.min(Math.max(centre, padding), Math.max(padding, length - padding));
      styled.style.setProperty("--arrow-offset", `${Math.round(edge)}px`);
    }
    setChanged(floating, "data-placement", current);
    setChanged(floating, "data-side", position.side);
    setChanged(floating, "data-align", position.alignment);

    if (arrowElement !== undefined && position.arrow !== undefined) {
      const arrowStyled = arrowElement as Element & { style?: CSSStyleDeclaration };
      // The solver reports the arrow's offset from the popup's border-box corner
      // along the edge facing the anchor; an absolutely positioned arrow is
      // placed from the padding box, inside the border. The arrow keeps its
      // `transform` for the stylesheet (a rotation, an entrance).
      if (arrowStyled.style) {
        const inset = vertical ? floating.clientLeft : floating.clientTop;
        const offset = `${position.arrow.offset - inset}px`;
        arrowStyled.style.position = "absolute";
        arrowStyled.style.left = vertical ? offset : "";
        arrowStyled.style.top = vertical ? "" : offset;
      }
      if (position.arrow.clamped) {
        arrowElement.setAttribute("data-arrow-clamped", "");
      } else {
        arrowElement.removeAttribute("data-arrow-clamped");
      }
      arrowElement.setAttribute("data-side", position.side);
      arrowElement.setAttribute("data-align", position.alignment);
    }
  };

  update();

  const Observer = resizeObserverFor(doc);
  const observer = Observer ? new Observer(update) : undefined;
  observer?.observe(floating);
  // The anchor's own resize is how a hidden anchor is noticed.
  observer?.observe(anchor);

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
