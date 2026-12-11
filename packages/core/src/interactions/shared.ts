// What every interaction binder shares: finding marked elements, reading
// direction, and the default attr sink. Binders live in this directory
// because they are the DOM half of a behaviour — the decisions stay in
// foundation/, which never touches a document.
//
// Internal module: not a public subpath.

import type { AttrSink } from "../attaching";
import type { CellAddress } from "../foundation/cells";

/** The logical address a cell element carries, or undefined for a non-cell. */
export function cellAddressOf(element: Element | null): CellAddress | undefined {
  if (element === null) return undefined;
  const row = element.getAttribute("data-row");
  const column = element.getAttribute("data-col");
  if (row === null || column === null) return undefined;
  const r = Number(row);
  const c = Number(column);
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0) return undefined;
  return { row: r, column: c };
}

/** The logical cell hit at viewport coordinates, bounded to a grid scope. */
export function cellHitAt(
  scope: Element | Document,
  x: number,
  y: number,
  selector: string,
): CellAddress | undefined {
  const doc = scope instanceof Document ? scope : scope.ownerDocument;
  const hit = doc.elementFromPoint?.(x, y) ?? null;
  if (hit === null) return undefined;
  const cell = hit.closest(selector);
  if (cell === null || (scope instanceof Element && !scope.contains(cell))) return undefined;
  return cellAddressOf(cell);
}

/**
 * The elements a CSS selector matches under `root`, in document order, with
 * `root` itself first when it matches. The same self-inclusion rule the
 * attaching layer's `parts(role)` keeps, for the same reason: a behaviour
 * bound to a marked element should find it.
 */
export function queryParts(root: Element | Document, selector: string): Element[] {
  const found = [...root.querySelectorAll(selector)];
  if (root.nodeType === 1 && (root as Element).matches(selector)) {
    found.unshift(root as Element);
  }
  return found;
}

/**
 * The marked element `target` sits inside, bounded by `scope`: the nearest
 * ancestor-or-self matching `selector`, never climbing past `scope`. A
 * document scope has no element boundary, so the climb ends at the root.
 */
export function closestPart(
  target: EventTarget | null,
  selector: string,
  scope: Element | Document,
): Element | undefined {
  let node = target instanceof Element ? target : null;
  const boundary = scope.nodeType === 1 ? (scope as Element) : null;
  while (node !== null) {
    if (node.matches(selector)) {
      return node;
    }
    if (node === boundary) {
      return undefined;
    }
    node = node.parentElement;
  }
  return undefined;
}

/**
 * Whether the element lays out right-to-left.
 *
 * `:dir(rtl)` is the honest answer — it follows `dir=auto` resolution and
 * CSS `direction`, neither of which a `[dir]` attribute scan can see. The
 * `closest("[dir=rtl]")` fallback covers engines without `:dir()`; jsdom
 * takes it.
 */
export function isRtl(element: Element): boolean {
  try {
    return element.matches(":dir(rtl)");
  } catch {
    return element.closest("[dir=rtl]") !== null;
  }
}

/**
 * The sink a component-path bind writes through: direct attribute writes.
 * The instance owns its DOM, so there is nothing to restore — a transient
 * attribute simply stops being written, and the next patch owns whatever is
 * declared.
 */
export const directAttrs: AttrSink = {
  set(element, name, value) {
    if (value === undefined) {
      element.removeAttribute(name);
    } else {
      element.setAttribute(name, value);
    }
  },
};
