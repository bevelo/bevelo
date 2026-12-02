// The DOM binding for a segmented control's sliding indicator. The primitive
// knows which segment is checked; only the DOM knows where that segment sits.
// This binding measures the checked segment inside its group, publishes the
// box as four CSS custom properties on the indicator, and says which way the
// selection moved, so a stylesheet can slide and stretch one element under the
// checked segment. Every adapter's indicator calls it, so the measurement is
// written once.
//
// Internal module: not a public subpath.

/** The checked segment's box, in pixels, relative to the group's padding edge. */
export interface SegmentedIndicatorBox {
  readonly top: number;
  readonly left: number;
  readonly height: number;
  readonly width: number;
}

/** Which way the selection moved from one measurement to the next. */
export type SegmentedIndicatorDirection = "none" | "left" | "right" | "up" | "down";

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

const ZERO: SegmentedIndicatorBox = { top: 0, left: 0, height: 0, width: 0 };

function sameBox(a: SegmentedIndicatorBox | null, b: SegmentedIndicatorBox): boolean {
  return a !== null && a.top === b.top && a.left === b.left && a.height === b.height && a.width === b.width;
}

function write(indicator: HTMLElement, box: SegmentedIndicatorBox, direction: SegmentedIndicatorDirection): void {
  indicator.style.setProperty("--segmented-control-indicator-top", box.top + "px");
  indicator.style.setProperty("--segmented-control-indicator-left", box.left + "px");
  indicator.style.setProperty("--segmented-control-indicator-height", box.height + "px");
  indicator.style.setProperty("--segmented-control-indicator-width", box.width + "px");
  indicator.setAttribute("data-activation-direction", direction);
}

/**
 * Binds an indicator element inside a segmented control: it measures the
 * checked segment now, again whenever a segment's `aria-checked` changes or
 * the group or the segment resizes, and returns the teardown.
 */
export function bindSegmentedIndicator(indicator: HTMLElement): () => void {
  let previous: SegmentedIndicatorBox | null = null;
  let resize: ResizeObserver | undefined;
  let watched: HTMLElement | undefined;

  const group = (): HTMLElement | null =>
    indicator.closest<HTMLElement>('[data-slot="segmented-control"]') ?? indicator.parentElement;

  const measure = (): void => {
    const root = group();
    if (root === null) return;
    const orientation = root.getAttribute("data-orientation") === "vertical" ? "vertical" : "horizontal";
    indicator.setAttribute("data-orientation", orientation);
    const target = root.querySelector<HTMLElement>('[data-part="control-item"][aria-checked="true"]');
    if (target === null) {
      previous = null;
      write(indicator, ZERO, "none");
      return;
    }
    if (target !== watched && resize !== undefined) {
      if (watched !== undefined) resize.unobserve(watched);
      resize.observe(target);
    }
    watched = target;
    const next: SegmentedIndicatorBox = {
      top: target.offsetTop,
      left: target.offsetLeft,
      height: target.offsetHeight,
      width: target.offsetWidth,
    };
    if (sameBox(previous, next)) return;
    const direction = segmentedIndicatorDirection(previous, next, orientation);
    previous = next;
    write(indicator, next, direction);
  };

  let checked: MutationObserver | undefined;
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
  };
}
