// What every interaction binder shares: finding marked elements, reading
// direction, and the default attr sink. Binders live in this directory
// because they are the DOM half of a behaviour — the decisions stay in
// foundation/, which never touches a document.
//
// Internal module: not a public subpath.

import { listen } from "@bevelo/runtime/events";
import type { AttrSink } from "../attaching";
import type { CellAddress, CellBounds } from "../foundation/cells";

const TEXT_ENTRY_SELECTOR = [
  "input",
  "textarea",
  "select",
  "[contenteditable]:not([contenteditable='false'])",
].join(",");

/** Whether keyboard input belongs to a text-entry control rather than its grid. */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(TEXT_ENTRY_SELECTOR) !== null;
}

/** A nonnegative finite logical count read from host state. */
export function cellCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

/** Whether a logical cell is inside a logical grid shape. */
export function cellInGrid(cell: CellAddress, rows: number, columns: number): boolean {
  return cell.row >= 0 && cell.row < rows && cell.column >= 0 && cell.column < columns;
}

/** Clamps logical bounds to a logical grid shape, or returns undefined for an empty intersection. */
export function clampCellBounds(bounds: CellBounds, rows: number, columns: number): CellBounds | undefined {
  if (rows <= 0 || columns <= 0) return undefined;
  const top = Math.max(0, bounds.top);
  const bottom = Math.min(rows - 1, bounds.bottom);
  const left = Math.max(0, bounds.left);
  const right = Math.min(columns - 1, bounds.right);
  if (bottom < top || right < left) return undefined;
  return { top, bottom, left, right };
}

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

/**
 * Binds document-level capture listeners for a pointer drag session and
 * returns a single cleanup that removes all of them.
 */
export function bindPointerSession(
  doc: Document,
  handlers: {
    readonly move: (event: PointerEvent) => void;
    readonly up: (event: PointerEvent) => void;
    readonly cancel: (event: PointerEvent) => void;
    readonly keydown?: ((event: KeyboardEvent) => void) | undefined;
    readonly keyup?: ((event: KeyboardEvent) => void) | undefined;
  },
): () => void {
  const stopMove = listen(doc, "pointermove", handlers.move, true);
  const stopUp = listen(doc, "pointerup", handlers.up, true);
  const stopCancel = listen(doc, "pointercancel", handlers.cancel, true);
  const stopKey = handlers.keydown ? listen(doc, "keydown", handlers.keydown, true) : undefined;
  const stopKeyUp = handlers.keyup ? listen(doc, "keyup", handlers.keyup, true) : undefined;
  return () => {
    stopMove();
    stopUp();
    stopCancel();
    stopKey?.();
    stopKeyUp?.();
  };
}
