// What follows the pointer: the item itself (the default), a fixed clone of the primary item,
// or a host-rendered overlay. Each is a strategy a coordinator imports only when it uses it.
// This module creates and reads the preview; the writer is the one that moves it.

import type { Point, Rect } from "@bevelo/runtime";

export interface Preview {
  readonly el: HTMLElement;
  /** True when the engine created `el` and removes it after the drop. */
  readonly owned: boolean;
  /** Read pass: the viewport top-left the writer translates from; absent, the element's layout rect. */
  readonly base?: () => Point;
  /** Write pass: constrains the desired viewport top-left before it becomes a translate. */
  readonly constrain?: (position: Point) => Point;
}

/** Computed styles a clone keeps, since it leaves the selectors that styled it. */
const KEPT = ["color", "font", "line-height", "letter-spacing", "text-align", "background-color", "border-radius", "padding"];

function clone(item: HTMLElement, rect: Rect): HTMLElement {
  const copy = item.cloneNode(true) as HTMLElement;
  for (const node of [copy, ...copy.querySelectorAll("[id],[tabindex],[name]")]) {
    node.removeAttribute("id");
    node.removeAttribute("tabindex");
    node.removeAttribute("name");
  }
  const computed = item.ownerDocument.defaultView?.getComputedStyle(item);
  copy.removeAttribute("style");
  if (computed !== undefined) for (const name of KEPT) copy.style.setProperty(name, computed.getPropertyValue(name));
  Object.assign(copy.style, {
    position: "fixed",
    left: rect.x + "px",
    top: rect.y + "px",
    width: rect.width + "px",
    height: rect.height + "px",
    margin: "0",
    boxSizing: "border-box",
    pointerEvents: "none",
    zIndex: "2147483647",
    // varsChannel moves the clone through these; styleChannel's transform composes with 0px.
    translate: "var(--bevelo-drag-x, 0px) var(--bevelo-drag-y, 0px)",
  });
  copy.setAttribute("aria-hidden", "true");
  copy.setAttribute("data-drag-preview", "");
  copy.inert = true;
  item.ownerDocument.body.append(copy);
  return copy;
}

/** Builds the preview at lift from the item, the registered overlay element and the item's layout rect. */
export type PreviewStrategy = (item: HTMLElement, overlay: HTMLElement | null, rect: Rect) => Preview;

const inPlace = (el: HTMLElement): Preview => ({ el, owned: false });

/** The item itself follows the pointer. The default. */
export const inPlacePreview: PreviewStrategy = (item) => inPlace(item);

/** A fixed clone of the item, which no clipping column can hide. */
export const clonePreview: PreviewStrategy = (item, _overlay, rect) => ({ el: clone(item, rect), owned: true, base: () => rect });

/** The element registered with `overlay`; a clone while none is registered. */
export const overlayPreview: PreviewStrategy = (item, overlay, rect) =>
  overlay === null ? clonePreview(item, overlay, rect) : inPlace(overlay);
