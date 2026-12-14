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
//    element resizes. All of its resources (two observers, two window listeners)
//    are removed by `destroy`.
//
// Four consequences are intentional:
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
// - The binding places the popup with its margins (snapped to device pixels),
//   and writes `data-placement` and the custom properties a stylesheet reads:
//   `--available-width` and `--available-height` (the room the chosen side
//   leaves), `--anchor-width`, `--anchor-height`, `--transform-origin` and
//   `--arrow-offset`. The margins come in pairs that cancel out, `margin-left`
//   with its negative as `margin-right`, so the room the popup is laid out in,
//   and with it its size, is the same wherever it goes. It writes no property
//   that sizes the popup: a max-height written from here would change the
//   measurement the next update reads, and the two would chase each other.
// - `transform`, `translate`, `rotate` and `scale` stay the stylesheet's. A popup
//   can be turned, or grow out of `--transform-origin`, and is placed as it
//   would be without them.
//
// Alignment follows the writing direction for top and bottom placements, as
// Floating UI and the popup documentation promise; the DOM binding resolves it
// to the physical edge the numeric solver uses. The solver itself stays
// physical and measurable.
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
import { createMoveWatch } from "./anchor-moves";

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
/** A horizontal side resolved from the writing direction. */
export type LogicalSide = "inline-start" | "inline-end";
/** A physical placement, or a logical inline-side placement a DOM binding resolves. */
export type PopupPlacement =
  | Placement
  | LogicalSide
  | `${LogicalSide}-${Exclude<Alignment, "center">}`;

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

/** The measurements a function-valued offset reads. */
export interface PositionOffsetContext {
  /** The requested side before collision flipping, logical when one was requested. */
  readonly side: Side | LogicalSide;
  /** The requested alignment. */
  readonly align: Alignment;
  /** The anchor's measured size. */
  readonly anchor: Size;
  /** The floating element's measured size. */
  readonly floating: Size;
}

/** A fixed offset, or one computed from the current measurements on every positioning pass. */
export type PositionOffset = number | ((context: PositionOffsetContext) => number);

export interface ComputePositionInput {
  readonly anchor: Rect;
  readonly floating: Size;
  readonly viewport: Size;
  readonly placement: Placement;
  /** Gap from the anchor along the placement's axis. Defaults to 8. */
  readonly offset?: PositionOffset | undefined;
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
  const parts = splitPopupPlacement(input.placement);
  const context: PositionOffsetContext = {
    side: parts.side,
    align: parts.alignment,
    anchor: { width: input.anchor.width, height: input.anchor.height },
    floating: input.floating,
  };
  const solution = solvePosition({
    anchor: input.anchor,
    floating: input.floating,
    boundary: { x: 0, y: 0, width: input.viewport.width, height: input.viewport.height },
    placement: input.placement,
    offset: typeof input.offset === "function" ? input.offset(context) : input.offset,
    padding: input.padding,
  });
  return { x: solution.x, y: solution.y, placement: solution.placement };
}

/**
 * An object that supplies the rectangle an overlay anchors to.
 *
 * Unlike an element, a zero-size box is meaningful: a caret, a text selection
 * endpoint and a pointer position all have no area but still have a position.
 * The host owns the object's lifecycle, so a box never reports `onAnchorHidden`.
 */
export interface PositionAnchorBox {
  getBoundingClientRect(): Rect;
}

/** A viewport point an overlay anchors to, such as a pointer or caret position. */
export interface PositionAnchorPoint {
  readonly x: number;
  readonly y: number;
}

/** One thing a positioning binding can measure. */
export type PositionAnchorTarget = Element | PositionAnchorBox | PositionAnchorPoint;

/** A mutable reference cell holding an anchor target, such as a framework ref. */
export interface PositionAnchorReference {
  readonly current: PositionAnchorTarget | null | undefined;
}

/** The value an anchor option names before indirections are followed. */
export type PositionAnchorInput = PositionAnchorTarget | PositionAnchorReference | string | null;

/**
 * The anchor a binding measures: one element, viewport point, rectangle object,
 * CSS selector or reference cell, or a function the binding calls on every
 * update, for a caller whose anchor is replaced while the popup is open.
 */
export type PositionAnchor =
  | PositionAnchorInput
  | (() => PositionAnchorInput | undefined);

export interface PositionElementOptions {
  /** The preferred placement. Defaults to "bottom". */
  readonly placement?: PopupPlacement | undefined;
  readonly offset?: PositionOffset | undefined;
  readonly padding?: number | undefined;
  /**
   * Shift along the anchor, measured inward from the aligned edge. See
   * `SidePointInput.alignOffset` in the popups foundation.
   */
  readonly alignOffset?: PositionOffset | undefined;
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
  /** Re-reads both rects and rewrites the margins and data-placement. */
  update(): void;
  /** Removes the observers and both window listeners. Idempotent. */
  destroy(): void;
  /** The placement currently written, i.e. the one that last decided. */
  placement(): PopupPlacement;
}

const DEFAULT_PLACEMENT: Placement = "bottom";

// A reposition that lands where the last one did leaves the attributes alone,
// so observers of the popup see only real changes.
function setChanged(element: Element, name: string, value: string): void {
  if (element.getAttribute(name) !== value) {
    element.setAttribute(name, value);
  }
}

// Same for a style property, including a custom one: a popup's own observers,
// and a stylesheet's transitions, see only the writes that move it.
function styleChanged(element: Element, name: string, value: string): void {
  const style = (element as Element & { style?: CSSStyleDeclaration }).style;
  if (style === undefined || style.getPropertyValue(name) === value) {
    return;
  }
  style.setProperty(name, value);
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

/**
 * The rectangle an anchor occupies, or undefined when it renders nothing.
 *
 * An anchor with `display: contents` renders no box of its own, so its own rect
 * is empty while its text and children are on the screen; the rectangle its
 * contents occupy is the one a popup must line up with.
 */
function measureAnchor(target: PositionAnchorTarget): Rect | undefined {
  if (isPointAnchor(target)) {
    return { x: target.x, y: target.y, width: 0, height: 0 };
  }
  const rect = target.getBoundingClientRect();
  if (!isElementAnchor(target)) {
    return rect;
  }
  if (rect.width > 0 || rect.height > 0 || target.getClientRects().length > 0) {
    return rect;
  }
  const view = target.ownerDocument.defaultView;
  if (view === null || view.getComputedStyle(target).display !== "contents") {
    return undefined;
  }
  const range = target.ownerDocument.createRange();
  range.selectNodeContents(target);
  // A DOM whose ranges do not measure, as in a test environment, reports no
  // rectangle at all rather than throwing out of a popup's first update.
  const rects = (range as Range & { getClientRects?: () => DOMRectList }).getClientRects;
  if (typeof rects !== "function" || rects.call(range).length === 0) {
    return undefined;
  }
  return range.getBoundingClientRect();
}

/**
 * The element whose moves are an anchor's: itself, or the first one inside it
 * that renders a box when it has none of its own.
 */
function boxOf(element: Element): Element | undefined {
  if (element.getClientRects().length > 0) {
    return element;
  }
  for (const child of element.children) {
    const box = boxOf(child);
    if (box !== undefined) {
      return box;
    }
  }
  return undefined;
}

/** A value per axis: a scale factor, or a point. */
interface Axes {
  readonly x: number;
  readonly y: number;
}

function isElementAnchor(target: PositionAnchorTarget): target is Element {
  return (target as Element).nodeType === 1 && typeof (target as Element).getClientRects === "function";
}

function isPointAnchor(target: unknown): target is PositionAnchorPoint {
  if (typeof target !== "object" || target === null) {
    return false;
  }
  const candidate = target as PositionAnchorPoint & Partial<PositionAnchorBox> & { readonly nodeType?: unknown };
  return candidate.nodeType !== 1
    && typeof candidate.getBoundingClientRect !== "function"
    && typeof candidate.x === "number"
    && typeof candidate.y === "number";
}

function isAnchorReference(target: PositionAnchorInput | undefined): target is PositionAnchorReference {
  return typeof target === "object"
    && target !== null
    && "current" in target
    && typeof (target as { getBoundingClientRect?: unknown }).getBoundingClientRect !== "function";
}

/** The target an anchor option names right now. */
export function resolvePositionAnchorTarget(anchor: PositionAnchor, doc: Document): PositionAnchorTarget | undefined {
  const value = typeof anchor === "function" ? anchor() : anchor;
  if (typeof value === "string") {
    return doc.querySelector(value) ?? undefined;
  }
  if (isAnchorReference(value ?? undefined)) {
    return (value as PositionAnchorReference).current ?? undefined;
  }
  return value instanceof Element
    || typeof (value as PositionAnchorBox | null | undefined)?.getBoundingClientRect === "function"
    || isPointAnchor(value as PositionAnchorTarget)
    ? value as PositionAnchorTarget
    : undefined;
}

/**
 * How many screen pixels one of the floating element's own CSS pixels covers on
 * each axis, which an ancestor's `zoom` or a scaled containing block changes.
 *
 * The ratio is read from the containing block rather than from the floating
 * element, whose own box may be mid-animation: `offsetWidth` is a layout value
 * and transforms do not reach it, while `getBoundingClientRect` is the painted
 * box. A fixed element has no offsetParent, and `currentCSSZoom` is the whole
 * zoom above it.
 */
function scaleOf(element: Element): Axes {
  const host = (element as HTMLElement).offsetParent as HTMLElement | null;
  const ratio = (shown: number, layout: number): number => {
    const value = Math.round(shown) / layout;
    return layout > 0 && Number.isFinite(value) && value > 0 ? value : 1;
  };
  if (host !== null && typeof host.offsetWidth === "number") {
    const rect = host.getBoundingClientRect();
    return { x: ratio(rect.width, host.offsetWidth), y: ratio(rect.height, host.offsetHeight) };
  }
  const zoom = (element as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom;
  const value = typeof zoom === "number" && zoom > 0 ? zoom : 1;
  return { x: value, y: value };
}

/** Whether the element is laid out, so its offsets say where it is. */
function isLaidOut(el: HTMLElement): boolean {
  return el.offsetWidth > 0 || el.offsetHeight > 0;
}

/** The margin written on the element's start side of an axis, in its own CSS pixels. */
function writtenMargin(el: HTMLElement, side: "left" | "top"): number {
  return parseFloat(el.style.getPropertyValue(`margin-${side}`)) || 0;
}

/** Moves the element along an axis by a pair of margins that cancel out. */
function writeMargins(el: HTMLElement, x: number, y: number): void {
  styleChanged(el, "margin-left", `${x}px`);
  styleChanged(el, "margin-right", `${-x}px`);
  styleChanged(el, "margin-top", `${y}px`);
  styleChanged(el, "margin-bottom", `${-y}px`);
}

/**
 * Where the floating element's border box would start on screen with no margin
 * on it: its containing block's origin plus its own layout offsets, which are
 * measured in its own CSS pixels, less the margins written on it. Layout offsets
 * leave transforms out, which keeps the origin right for an element whose
 * entrance animates its scale.
 */
function layoutOrigin(el: HTMLElement, scale: Axes): Axes {
  const host = el.offsetParent as HTMLElement | null;
  const laidOut = isLaidOut(el);
  const left = laidOut ? Math.round(el.offsetLeft - writtenMargin(el, "left")) : 0;
  const top = laidOut ? Math.round(el.offsetTop - writtenMargin(el, "top")) : 0;
  if (host === null) {
    return { x: left * scale.x, y: top * scale.y };
  }
  const rect = host.getBoundingClientRect();
  return {
    x: rect.x + (host.clientLeft + left) * scale.x,
    y: rect.y + (host.clientTop + top) * scale.y,
  };
}

/**
 * The floating element's size on screen without its own transforms. The painted
 * box has the fraction of a pixel that layout sizes round away, so it is the
 * answer unless a transform makes the two differ by more than that.
 */
function untransformedSize(el: HTMLElement, scale: Axes): Size {
  const rect = el.getBoundingClientRect();
  if (!isLaidOut(el)) {
    return { width: rect.width, height: rect.height };
  }
  const width = el.offsetWidth * scale.x;
  const height = el.offsetHeight * scale.y;
  const turned = Math.abs(rect.width - width) > scale.x || Math.abs(rect.height - height) > scale.y;
  return turned ? { width, height } : { width: rect.width, height: rect.height };
}

/** A node as a shadow root, without naming the realm its class came from. */
function asShadowRoot(node: Node): ShadowRoot | undefined {
  return node.nodeType === 11 && "host" in node ? (node as ShadowRoot) : undefined;
}

/**
 * The shadow roots an element sits inside, following the flat tree so a slotted
 * element counts the roots it is slotted into. A scroll inside a shadow root
 * never reaches the window, so each root needs its own listener.
 */
function shadowRootsAbove(element: Element): ShadowRoot[] {
  const roots: ShadowRoot[] = [];
  let node: Node | null = element;
  while (node !== null) {
    const slot: HTMLSlotElement | null = node instanceof Element ? node.assignedSlot : null;
    if (slot !== null) {
      node = slot;
      continue;
    }
    const parent: Node | null = node.parentNode;
    if (parent === null) {
      return roots;
    }
    const root = asShadowRoot(parent);
    if (root !== undefined) {
      roots.push(root);
      node = root.host;
      continue;
    }
    node = parent;
  }
  return roots;
}

/** The rectangle a popup must stay inside: what the user can actually see. */
function boundaryOf(doc: Document): Rect {
  const view = doc.defaultView;
  if (view === null) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  return visibleRect(readViewportMetrics(view));
}

type WritingDirection = "ltr" | "rtl";

function splitPopupPlacement(placement: PopupPlacement): { side: Side | LogicalSide; alignment: Alignment } {
  const logical: LogicalSide | undefined = placement.startsWith("inline-start")
    ? "inline-start"
    : placement.startsWith("inline-end")
      ? "inline-end"
      : undefined;
  if (logical !== undefined) {
    const suffix = placement.slice(logical.length);
    return {
      side: logical,
      alignment: suffix === "-start" ? "start" : suffix === "-end" ? "end" : "center",
    };
  }
  const dash = placement.indexOf("-");
  return dash === -1
    ? { side: placement as Side, alignment: "center" }
    : { side: placement.slice(0, dash) as Side, alignment: placement.slice(dash + 1) as Alignment };
}

function placementWithAlignment(side: Side | LogicalSide, alignment: Alignment): PopupPlacement {
  return (alignment === "center" ? side : `${side}-${alignment}`) as PopupPlacement;
}

function physicalSide(side: Side | LogicalSide, direction: WritingDirection): Side {
  if (side === "inline-start") return direction === "rtl" ? "right" : "left";
  if (side === "inline-end") return direction === "rtl" ? "left" : "right";
  return side;
}

function logicalSideFor(side: Side, direction: WritingDirection): LogicalSide | Side {
  if (side === "left") return direction === "rtl" ? "inline-end" : "inline-start";
  if (side === "right") return direction === "rtl" ? "inline-start" : "inline-end";
  return side;
}

function logicalAlignment(alignment: Alignment, side: Side, direction: WritingDirection): Alignment {
  if (direction === "ltr" || (side !== "top" && side !== "bottom")) {
    return alignment;
  }
  if (alignment === "start") return "end";
  if (alignment === "end") return "start";
  return alignment;
}

function physicalPlacement(placement: PopupPlacement, direction: WritingDirection): Placement {
  const parts = splitPopupPlacement(placement);
  const side = physicalSide(parts.side, direction);
  return placementWithAlignment(side, logicalAlignment(parts.alignment, side, direction)) as Placement;
}

function directionOf(doc: Document, floating: Element): WritingDirection {
  const nearest = floating.closest("[dir]")?.getAttribute("dir") ?? doc.documentElement?.getAttribute("dir");
  return nearest === "rtl" ? "rtl" : "ltr";
}

/**
 * Positions a floating element against an anchor, and keeps it there.
 *
 * The element is positioned once immediately, so a caller that never calls
 * update() still gets a correct first frame. Afterwards a ResizeObserver on the
 * floating element and on the anchor, a window scroll listener (capture, so
 * scrolls inside nested containers count), the same listener on every shadow
 * root the two sit inside, since a scroll there never reaches the window, a
 * window resize listener and an observer that notices the anchor moving for any
 * other reason keep it correct. `destroy` removes exactly those.
 *
 * The binding writes only the margins, the data attributes and the custom
 * properties: the caller's stylesheet owns `position`, `max-*`, `transform` and
 * every other property, and writing a size from here would make the engine's
 * measurements self-invalidating.
 */
export function positionElement(
  anchor: PositionAnchor,
  floating: Element,
  options: PositionElementOptions = {},
): PositionBinding {
  const doc = floating.ownerDocument;
  const preferred = options.placement ?? DEFAULT_PLACEMENT;
  let current: PopupPlacement = preferred;
  let destroyed = false;
  let placed = false;
  let anchorRendered = false;

  const update = (): void => {
    if (destroyed) {
      return;
    }
    const target = resolvePositionAnchorTarget(anchor, doc);
    if (target === undefined) {
      return;
    }
    watch(target);
    const anchorRect = measureAnchor(target);
    const anchorElement = isElementAnchor(target) ? target : undefined;
    const rendering = anchorElement === undefined
      ? anchorRect !== undefined
      : anchorElement.isConnected && anchorRect !== undefined;
    if (placed && !rendering) {
      // Asked once per time the anchor hides, and only for an anchor seen
      // rendering: a removed anchor is the host's business, not a dismissal.
      if (anchorElement !== undefined && anchorElement.isConnected && anchorRendered) {
        anchorRendered = false;
        options.onAnchorHidden?.();
      }
      return;
    }
    anchorRendered = rendering;
    placed = true;
    const box = anchorElement === undefined || anchorRect === undefined ? undefined : boxOf(anchorElement);
    moves.watch(box, box === anchorElement ? anchorRect : box?.getBoundingClientRect());
    const boundary = options.boundary?.() ?? boundaryOf(doc);
    // The solver works in screen pixels, which is what both rects report;
    // everything written back onto the element is in its own CSS pixels.
    const scale = scaleOf(floating);
    const popup = floating as HTMLElement;
    if (popup.style.getPropertyValue("margin-left") === "") {
      // A margin from the stylesheet would move the popup once and then be
      // replaced, so it goes before the first measurement.
      writeMargins(popup, 0, 0);
    }
    const origin = layoutOrigin(popup, scale);
    const localX = (value: number): number => value / scale.x;
    const localY = (value: number): number => value / scale.y;
    const anchorBox: Rect = anchorRect ?? { x: 0, y: 0, width: 0, height: 0 };
    const content: Size = untransformedSize(popup, scale);
    const direction = directionOf(doc, anchorElement ?? popup);
    const physicalPreferred = physicalPlacement(preferred, direction);
    const requestedParts = splitPopupPlacement(preferred);
    const offsetContext = (): PositionOffsetContext => ({
      side: requestedParts.side,
      align: requestedParts.alignment,
      anchor: { width: anchorBox.width, height: anchorBox.height },
      floating: content,
    });
    const offsetValue = (value: PositionOffset | undefined, fallback: number): number =>
      typeof value === "function" ? value(offsetContext()) : value ?? fallback;
    // A gap and an edge padding run towards the side the popup faces; an
    // alignment offset and an arrow's padding run along that side.
    const vertical = physicalPreferred.startsWith("top") || physicalPreferred.startsWith("bottom");
    const facing = vertical ? scale.y : scale.x;
    const alongside = vertical ? scale.x : scale.y;
    const arrowElement = options.arrow?.();
    const arrowSize: Size | undefined =
      arrowElement === undefined
        ? undefined
        : (() => {
            const rect = arrowElement.getBoundingClientRect();
            return { width: rect.width, height: rect.height };
          })();
    const gap = offsetValue(options.offset, DEFAULT_OFFSET) * facing;
    const edgePadding = (options.padding ?? DEFAULT_PADDING) * facing;
    const position = solvePosition({
      anchor: anchorBox,
      floating: content,
      boundary,
      placement: physicalPreferred,
      offset: gap,
      alignOffset: offsetValue(options.alignOffset, 0) * alongside,
      padding: edgePadding,
      arrow: arrowSize,
      arrowPadding: (options.arrowPadding ?? DEFAULT_ARROW_PADDING) * alongside,
    });
    const outputSide = (requestedParts.side === "inline-start" || requestedParts.side === "inline-end")
      ? logicalSideFor(position.side, direction)
      : position.side;
    const outputAlignment = logicalAlignment(position.alignment, position.side, direction);
    const outputPlacement = placementWithAlignment(outputSide, outputAlignment);
    current = outputPlacement;
    // The room this side leaves, as the numbers a stylesheet caps with
    // (`max-height: min(18rem, var(--available-height))`). The cap is published
    // rather than applied: see the module header.
    const room = solveSize({
      side: position.side,
      anchor: anchorBox,
      boundary,
      content,
      offset: gap,
      padding: edgePadding,
    });
    // On the device's pixel grid, so text inside renders the same each time.
    const ratio = doc.defaultView?.devicePixelRatio || 1;
    const snap = (value: number): number => Math.round(value * ratio) / ratio;
    const screenX = snap(position.x);
    const screenY = snap(position.y);
    const x = localX(screenX - origin.x);
    const y = localY(screenY - origin.y);
    const floatingClientLeft = floating.clientLeft;
    const floatingClientTop = floating.clientTop;
    const floatingClientWidth = floating.clientWidth;
    const floatingClientHeight = floating.clientHeight;
    // The edge facing the anchor, which the arrow slides along.
    const horizontalEdge = position.side === "top" || position.side === "bottom";
    writeMargins(popup, x, y);
    styleChanged(floating, "--available-width", `${localX(room.maxWidth)}px`);
    styleChanged(floating, "--available-height", `${localY(room.maxHeight)}px`);
    styleChanged(floating, "--anchor-width", `${localX(anchorBox.width)}px`);
    styleChanged(floating, "--anchor-height", `${localY(anchorBox.height)}px`);
    const [originX, originY] = transformOrigin(
      position.side,
      position.alignment,
      anchorBox,
      content,
      screenX,
      screenY,
    );
    styleChanged(
      floating,
      "--transform-origin",
      `${Math.round(localX(originX))}px ${Math.round(localY(originY))}px`,
    );
    // Where the anchor's centre falls along the edge facing it, from the start
    // of the padding box, so a ::before can draw the arrow without an element.
    const arrowGap = options.arrowPadding ?? DEFAULT_ARROW_PADDING;
    const centre = horizontalEdge
      ? localX(anchorBox.x + anchorBox.width / 2 - screenX) - floatingClientLeft
      : localY(anchorBox.y + anchorBox.height / 2 - screenY) - floatingClientTop;
    const length = horizontalEdge ? floatingClientWidth : floatingClientHeight;
    const edge = Math.min(Math.max(centre, arrowGap), Math.max(arrowGap, length - arrowGap));
    styleChanged(floating, "--arrow-offset", `${Math.round(edge)}px`);
    setChanged(floating, "data-placement", current);
    setChanged(floating, "data-side", outputSide);
    setChanged(floating, "data-align", outputAlignment);

    if (arrowElement !== undefined && position.arrow !== undefined) {
      // The solver reports the arrow's offset from the popup's border-box corner
      // along the edge facing the anchor; an absolutely positioned arrow is
      // placed from the padding box, inside the border. The arrow keeps its
      // `transform` for the stylesheet (a rotation, an entrance).
      const inset = horizontalEdge ? floatingClientLeft : floatingClientTop;
      const local = horizontalEdge ? localX : localY;
      const offset = `${local(position.arrow.offset) - inset}px`;
      styleChanged(arrowElement, "position", "absolute");
      styleChanged(arrowElement, "left", horizontalEdge ? offset : "");
      styleChanged(arrowElement, "top", horizontalEdge ? "" : offset);
      if (position.arrow.clamped) {
        arrowElement.setAttribute("data-arrow-clamped", "");
      } else {
        arrowElement.removeAttribute("data-arrow-clamped");
      }
      arrowElement.setAttribute("data-side", outputSide);
      arrowElement.setAttribute("data-align", outputAlignment);
    }
  };

  const Observer = resizeObserverFor(doc);
  const observer = Observer ? new Observer(update) : undefined;
  observer?.observe(floating);
  const moves = createMoveWatch(doc, update);
  let watchedTarget: PositionAnchorTarget | undefined;
  let watchedElement: Element | undefined;
  let rootsWatched: ShadowRoot[] = [];
  // Follows whichever anchor the options name now: an element's own resize is
  // how a hidden anchor is noticed, and a scroll inside a shadow root it sits in
  // never reaches the window. A rectangle object has neither fact; the floating
  // element's roots still need their listeners.
  function watch(target: PositionAnchorTarget): void {
    if (target === watchedTarget) {
      return;
    }
    if (watchedElement !== undefined) {
      observer?.unobserve(watchedElement);
    }
    for (const root of rootsWatched) {
      root.removeEventListener("scroll", update, true);
    }
    watchedTarget = target;
    watchedElement = isElementAnchor(target) ? target : undefined;
    if (watchedElement !== undefined) {
      observer?.observe(watchedElement);
    }
    rootsWatched = [
      ...(watchedElement === undefined ? [] : shadowRootsAbove(watchedElement)),
      ...shadowRootsAbove(floating),
    ];
    for (const root of rootsWatched) {
      root.addEventListener("scroll", update, { capture: true, passive: true });
    }
  }

  update();

  const view = doc.defaultView;
  view?.addEventListener("scroll", update, { capture: true, passive: true });
  view?.addEventListener("resize", update);

  return {
    update,
    destroy() {
      if (destroyed) {
        return;
      }
      destroyed = true;
      observer?.disconnect();
      moves.stop();
      view?.removeEventListener("scroll", update, true);
      view?.removeEventListener("resize", update);
      for (const root of rootsWatched) {
        root.removeEventListener("scroll", update, true);
      }
    },
    placement: () => current,
  };
}
