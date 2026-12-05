// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// Layout measurement for an indicator placed inside a container: an element's
// border box from its offsets, to the fraction of a pixel, unmoved by
// transforms or scrolling, and its distance from each edge of the container's
// scrollable area.
//
// Internal module: not a public subpath.

const isTransformed = (style: CSSStyleDeclaration): boolean =>
  style.transform !== "none" ||
  style.translate !== "none" ||
  style.scale !== "none" ||
  style.rotate !== "none";

// Elements up to the offset parent can move the rects without touching the
// offsets, by a transform, or by scrolling when they aren't the offset parent.
function movesRects(node: HTMLElement, parent: HTMLElement): boolean {
  for (let el: Element | null = node; el !== null && el !== parent; ) {
    const scrolled = el !== node && (el.scrollLeft !== 0 || el.scrollTop !== 0);
    if (scrolled || isTransformed(getComputedStyle(el))) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

// offsetLeft rounds to whole pixels, so the fraction comes from the rects,
// scaled back to layout pixels. Offsets from the body skip its margin, and
// rects a pixel or more away from the offsets were moved, so the offsets stand.
function offsetIn(node: HTMLElement, parent: HTMLElement): { x: number; y: number } {
  const offset = {
    x: node.offsetLeft + parent.clientLeft,
    y: node.offsetTop + parent.clientTop,
  };
  if (parent === node.ownerDocument.body || movesRects(node, parent)) {
    return offset;
  }
  const rect = node.getBoundingClientRect();
  const parentRect = parent.getBoundingClientRect();
  const size = layoutSize(parent);
  const x = ((rect.left - parentRect.left) * size.width) / parentRect.width + parent.scrollLeft;
  const y = ((rect.top - parentRect.top) * size.height) / parentRect.height + parent.scrollTop;
  return {
    x: Math.abs(x - offset.x) < 1 ? x : offset.x,
    y: Math.abs(y - offset.y) < 1 ? y : offset.y,
  };
}

/**
 * An element's place in the page's layout: its border box's offset from the
 * start of the offset parent chain. Offsets come from layout, so transforms and
 * scrolling never move them.
 */
export function layoutOrigin(el: HTMLElement): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (let node: HTMLElement | null = el; node !== null; node = node.offsetParent as HTMLElement | null) {
    const parent = node.offsetParent as HTMLElement | null;
    if (parent === null) {
      x += node.offsetLeft;
      y += node.offsetTop;
      continue;
    }
    const offset = offsetIn(node, parent);
    x += offset.x;
    y += offset.y;
  }
  return { x, y };
}

/**
 * An element's border box size in layout pixels, keeping the fraction that
 * offsetWidth rounds away. Inline elements have no computed size, so they fall
 * back to the offsets.
 */
export function layoutSize(el: HTMLElement): { width: number; height: number } {
  const style = getComputedStyle(el);
  const total = (...names: string[]): number =>
    names.reduce((sum, name) => sum + (parseFloat(style.getPropertyValue(name)) || 0), 0);
  const contentBox = style.boxSizing !== "border-box";
  const width =
    parseFloat(style.width) +
    (contentBox ? total("padding-left", "padding-right", "border-left-width", "border-right-width") : 0);
  const height =
    parseFloat(style.height) +
    (contentBox ? total("padding-top", "padding-bottom", "border-top-width", "border-bottom-width") : 0);
  return {
    width: Number.isFinite(width) ? width : el.offsetWidth,
    height: Number.isFinite(height) ? height : el.offsetHeight,
  };
}

// A container's scrollable area. scrollWidth rounds to whole pixels, so a
// container that doesn't overflow gives its padding box at full precision.
function scrollArea(container: HTMLElement): { width: number; height: number } {
  const style = getComputedStyle(container);
  const size = layoutSize(container);
  const edge = (start: string, end: string): number =>
    (parseFloat(style.getPropertyValue(start)) || 0) + (parseFloat(style.getPropertyValue(end)) || 0);
  // Browsers differ on whether a content-box size leaves out a scrollbar or
  // its gutter, so one is taken away only while clientWidth says it's still in.
  const padding = (outer: number, border: number, offset: number, client: number): number => {
    const inner = outer - border;
    return Math.abs(inner - client) < 1 ? inner : inner - Math.max(0, offset - client - Math.round(border));
  };
  return {
    width:
      container.scrollWidth > container.clientWidth
        ? container.scrollWidth
        : padding(
            size.width,
            edge("border-left-width", "border-right-width"),
            container.offsetWidth,
            container.clientWidth,
          ),
    height:
      container.scrollHeight > container.clientHeight
        ? container.scrollHeight
        : padding(
            size.height,
            edge("border-top-width", "border-bottom-width"),
            container.offsetHeight,
            container.clientHeight,
          ),
  };
}

/** An element's box inside a container's scrollable area. */
export interface LayoutBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * An element's box inside a container's scrollable area: the offset from each
 * edge of that area, and the size. What an indicator positioned inside the
 * container needs to cover the element.
 */
export function layoutBox(el: HTMLElement, container: HTMLElement): LayoutBox {
  const at = layoutOrigin(el);
  const origin = layoutOrigin(container);
  const left = at.x - origin.x - container.clientLeft;
  const top = at.y - origin.y - container.clientTop;
  const { width, height } = layoutSize(el);
  const area = scrollArea(container);
  return {
    left,
    top,
    width,
    height,
    right: area.width - (left + width),
    bottom: area.height - (top + height),
  };
}
