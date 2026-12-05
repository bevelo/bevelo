// The DOM binding for a segmented control's sliding indicator. The primitive
// knows which segment is checked; only the DOM knows where that segment sits.
// This binding measures the checked segment inside its group, publishes the
// box as four CSS custom properties on the indicator, and says which way the
// selection moved, so a stylesheet can slide and stretch one element under the
// checked segment. Every adapter's indicator calls it, so the measurement is
// written once.
//
// The box comes from the layout, not from a rect: `offsetLeft` and
// `offsetWidth` round to whole pixels, which leaves the indicator a fraction
// off segments of fractional width, and a rect is moved by any transform over
// the group. With `followHover` the box is the segment under the pointer while
// one is, and the checked segment again when the pointer leaves.
//
// Internal module: not a public subpath.

import { layoutBox } from "./layout-box";

/** The checked segment's box, in pixels, relative to the group's padding edge. */
export interface SegmentedIndicatorBox {
  readonly top: number;
  readonly left: number;
  readonly height: number;
  readonly width: number;
}

/** Which way the selection moved from one measurement to the next. */
export type SegmentedIndicatorDirection = "none" | "left" | "right" | "up" | "down";

/** How an indicator follows its group. */
export interface SegmentedIndicatorOptions {
  /** Whether the indicator leaves the checked segment for the hovered one. */
  readonly followHover?: boolean;
}

/**
 * The direction from one box to the next along the group's axis: `none` for the
 * first measurement, an unchanged box, or a move across the axis.
 */
export function segmentedIndicatorDirection(
  previous: SegmentedIndicatorBox | null,
  next: SegmentedIndicatorBox,
  orientation: "horizontal" | "vertical",
): SegmentedIndicatorDirection {
  if (previous === null) return "none";
  if (orientation === "vertical") {
    return next.top > previous.top ? "down" : next.top < previous.top ? "up" : "none";
  }
  return next.left > previous.left ? "right" : next.left < previous.left ? "left" : "none";
}

const VARIABLES = ["top", "left", "height", "width"] as const;

function sameBox(a: SegmentedIndicatorBox | null, b: SegmentedIndicatorBox): boolean {
  return a !== null && a.top === b.top && a.left === b.left && a.height === b.height && a.width === b.width;
}

function write(
  indicator: HTMLElement,
  box: SegmentedIndicatorBox | null,
  direction: SegmentedIndicatorDirection,
): void {
  for (const name of VARIABLES) {
    const property = "--segmented-control-indicator-" + name;
    // No box is no variables: a group with nothing checked has nowhere to put
    // the indicator, and a stylesheet reading a 0px box would draw a line at
    // the group's start edge.
    if (box === null) {
      indicator.style.removeProperty(property);
    } else {
      indicator.style.setProperty(property, box[name] + "px");
    }
  }
  indicator.setAttribute("data-activation-direction", direction);
}

/**
 * Binds an indicator element inside a segmented control: it measures the
 * segment it covers now, again whenever a segment's `aria-checked` changes, a
 * pointer moves over the group with `followHover`, or the group or the segment
 * resizes, and returns the teardown.
 */
export function bindSegmentedIndicator(
  indicator: HTMLElement,
  options: SegmentedIndicatorOptions = {},
): () => void {
  let previous: SegmentedIndicatorBox | null = null;
  let resize: ResizeObserver | undefined;
  let watched: HTMLElement | undefined;
  let hovered: HTMLElement | undefined;

  const group = (): HTMLElement | null =>
    indicator.closest<HTMLElement>('[data-slot="segmented-control"]') ?? indicator.parentElement;

  const target = (root: HTMLElement): HTMLElement | null => {
    if (hovered !== undefined && root.contains(hovered)) {
      return hovered;
    }
    return root.querySelector<HTMLElement>('[data-part="control-item"][aria-checked="true"]');
  };

  const measure = (): void => {
    const root = group();
    if (root === null) return;
    const orientation = root.getAttribute("data-orientation") === "vertical" ? "vertical" : "horizontal";
    indicator.setAttribute("data-orientation", orientation);
    const segment = target(root);
    if (segment === null) {
      previous = null;
      write(indicator, null, "none");
      return;
    }
    if (segment !== watched && resize !== undefined) {
      if (watched !== undefined) resize.unobserve(watched);
      resize.observe(segment);
    }
    watched = segment;
    const measured = layoutBox(segment, root);
    const next: SegmentedIndicatorBox = {
      top: measured.top,
      left: measured.left,
      height: measured.height,
      width: measured.width,
    };
    if (sameBox(previous, next)) return;
    const direction = segmentedIndicatorDirection(previous, next, orientation);
    previous = next;
    write(indicator, next, direction);
  };

  const hover = (event: PointerEvent): void => {
    if (options.followHover !== true || event.pointerType === "touch") return;
    const over = event.target instanceof Element ? event.target : null;
    const segment = over?.closest<HTMLElement>('[data-part="control-item"]') ?? undefined;
    // A disabled segment cannot be checked, so the indicator passes it over.
    const next =
      segment !== undefined && !segment.matches('[disabled], [aria-disabled="true"]')
        ? segment
        : hovered;
    if (next !== hovered) {
      hovered = next;
      measure();
    }
  };

  const leave = (): void => {
    if (hovered === undefined) return;
    hovered = undefined;
    measure();
  };

  let checked: MutationObserver | undefined;
  let listened: HTMLElement | undefined;
  let disposed = false;
  const start = (): void => {
    const root = group();
    if (disposed || root === null) return;
    if (typeof MutationObserver !== "undefined") {
      checked = new MutationObserver(measure);
      checked.observe(root, { subtree: true, attributes: true, attributeFilter: ["aria-checked"] });
    }
    if (typeof ResizeObserver !== "undefined") {
      resize = new ResizeObserver(measure);
      resize.observe(root);
    }
    if (options.followHover === true) {
      listened = root;
      root.addEventListener("pointerover", hover);
      root.addEventListener("pointerleave", leave);
    }
    measure();
  };
  // A framework that hands over the element before inserting it (a Solid ref)
  // has no group yet; the group exists once the current task has placed it.
  if (group() === null) queueMicrotask(start);
  else start();

  return () => {
    disposed = true;
    checked?.disconnect();
    resize?.disconnect();
    listened?.removeEventListener("pointerover", hover);
    listened?.removeEventListener("pointerleave", leave);
    listened = undefined;
  };
}
