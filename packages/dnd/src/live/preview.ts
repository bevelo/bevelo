// What follows the pointer: a fixed clone of the primary item (the default, which no
// clipping column can hide), the item itself ("in-place"), or a host-rendered overlay.
// This module creates and reads the preview; the writer is the one that moves it.

import { getTransformAgnosticClientRect } from "@bevelo/runtime";
import type { Point, Rect } from "@bevelo/runtime";

/** How a drag shows the item under the pointer. */
export type PreviewMode = "clone" | "in-place" | "overlay";

export interface Preview {
  readonly el: HTMLElement;
  /** True when the engine created `el` and removes it after the drop. */
  readonly owned: boolean;
  /** Read pass: the untransformed viewport top-left the writer translates from. */
  base(): Point;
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
  });
  copy.setAttribute("aria-hidden", "true");
  copy.setAttribute("data-drag-preview", "");
  copy.inert = true;
  item.ownerDocument.body.append(copy);
  return copy;
}

/** Opens the preview for a lift. "overlay" without a registered overlay falls back to a clone. */
export function openPreview(mode: PreviewMode, item: HTMLElement, overlay: HTMLElement | null, rect: Rect): Preview {
  if (mode === "clone" || (mode === "overlay" && overlay === null)) {
    const el = clone(item, rect);
    return { el, owned: true, base: () => rect };
  }
  const el = mode === "overlay" && overlay !== null ? overlay : item;
  return { el, owned: false, base: () => getTransformAgnosticClientRect(el) };
}
