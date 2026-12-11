// Copy, cut, paste and duplicate, as data.
//
// The session cannot reach the system clipboard (it attaches no DOM), so copying produces a payload
// and pasting takes one. A host moves the payload through `copy`/`paste` DOM events with
// `serializeClipboard` and `parseClipboard`, which keep binary fields (an ink stroke's bytes) intact.
//
// What a copy takes:
// - every selected element and, for a container, every member at any depth;
// - every connector whose two endpoints are both in that set, so a copied pair stays connected.
//
// What a paste does:
// - gives every element a fresh id from the host's `newId`, and rewrites the references the session
//   knows about: the parent field, and a connector's two endpoint ids. A host with other references
//   between elements rewrites them in its `remap` policy;
// - keeps the copied stacking order among the pasted elements and places them above everything;
// - moves the pasted elements by an offset, so a paste in place is visible as a new copy;
// - makes the pasted top-level elements top level: a parent that was not copied is dropped.
//
// @experimental — may change in any minor release.

import type { Rect } from "./surface";
import { isFreeEnd } from "./connector";
import { withField } from "./fields";
import { NO_AREA, unionBoxes } from "./geometry";
import type { CanvasElement } from "./types";

/** The clipboard format's identifier, for a host's `DataTransfer` type. */
export const CANVAS_CLIPBOARD_TYPE = "application/x-bevelo-canvas+json";

/** What `copy` produces and `paste` takes. */
export interface CanvasClipboard<T extends CanvasElement = CanvasElement> {
  readonly version: 1;
  /** The copied elements, ascending by order. */
  readonly elements: readonly T[];
  /** The ids that were selected; the rest came along as members or connectors. */
  readonly roots: readonly string[];
  /** The union of the copied roots' bounds. */
  readonly bounds: Rect;
}

/** The fields the session rewrites on paste. */
export interface ClipboardReferences<T extends CanvasElement> {
  readonly parentField?: string | undefined;
  readonly isConnector?: ((element: T) => boolean) | undefined;
  /** Host policy for any other references between elements. Returns the element with them rewritten. */
  readonly remap?: ((element: T, ids: ReadonlyMap<string, string>) => T) | undefined;
}

/** Collects the payload for a set of root ids. */
export function collectClipboard<T extends CanvasElement>(
  roots: readonly string[],
  all: readonly T[],
  descendantsOf: (id: string) => readonly string[],
  references: ClipboardReferences<T>,
): CanvasClipboard<T> | undefined {
  const byId = new Map(all.map((element) => [element.id, element]));
  const taken = new Set<string>();
  for (const id of roots) {
    if (!byId.has(id)) continue;
    taken.add(id);
    for (const member of descendantsOf(id)) taken.add(member);
  }
  if (taken.size === 0) return undefined;
  // A connector between two copied elements comes along, so the copy stays connected.
  for (const element of all) {
    if (taken.has(element.id) || references.isConnector?.(element) !== true) continue;
    // A free end needs nothing copied with it; an attached end needs its element.
    const ends = element as unknown as { fromId?: unknown; toId?: unknown; fromPoint?: unknown; toPoint?: unknown };
    const fromTaken = isFreeEnd(ends.fromPoint) || (typeof ends.fromId === "string" && taken.has(ends.fromId));
    const toTaken = isFreeEnd(ends.toPoint) || (typeof ends.toId === "string" && taken.has(ends.toId));
    if (fromTaken && toTaken) taken.add(element.id);
  }
  const elements = all.filter((element) => taken.has(element.id));
  const rootBoxes = roots.map((id) => byId.get(id)?.bounds).filter((box): box is Rect => box !== undefined);
  return { version: 1, elements, roots: roots.filter((id) => byId.has(id)), bounds: unionBoxes(rootBoxes) ?? NO_AREA };
}

/** The pasted elements, with fresh ids, rewritten references, new order keys and an offset. */
export function preparePaste<T extends CanvasElement>(
  payload: CanvasClipboard<T>,
  options: {
    readonly newId: () => string;
    readonly orders: (count: number) => readonly string[];
    readonly dx: number;
    readonly dy: number;
    readonly references: ClipboardReferences<T>;
  },
): { readonly elements: readonly T[]; readonly roots: readonly string[] } {
  const ids = new Map<string, string>();
  for (const element of payload.elements) ids.set(element.id, options.newId());
  const orders = options.orders(payload.elements.length);
  const { parentField, isConnector, remap } = options.references;
  const elements = payload.elements.map((element, index) => {
    let next = { ...element, id: ids.get(element.id)!, order: orders[index]! } as T;
    if (parentField !== undefined) {
      const parent = (element as unknown as Record<string, unknown>)[parentField];
      next = withField(next, parentField, typeof parent === "string" ? ids.get(parent) : undefined);
    }
    if (isConnector?.(element) === true) {
      const ends = element as unknown as { fromId: string; toId: string; fromPoint?: unknown; toPoint?: unknown };
      next = withField(withField(next, "fromId", ids.get(ends.fromId) ?? ends.fromId), "toId", ids.get(ends.toId) ?? ends.toId);
      for (const field of ["fromPoint", "toPoint"] as const) {
        const point = ends[field];
        if (isFreeEnd(point)) next = withField(next, field, { x: point.x + options.dx, y: point.y + options.dy });
      }
    }
    if (remap !== undefined) next = remap(next, ids);
    // Connector bounds are derived from the endpoints, which move with the paste.
    return withField(withField(next, "x", next.bounds.x + options.dx), "y", next.bounds.y + options.dy);
  });
  const roots = payload.roots.map((id) => ids.get(id)).filter((id): id is string => id !== undefined);
  return { elements, roots };
}

const BYTES = "__uiKitCanvasBytes";

/** The payload as JSON text. Binary fields (`Uint8Array`) are kept as base64. */
export function serializeClipboard<T extends CanvasElement>(payload: CanvasClipboard<T>): string {
  return JSON.stringify(payload, (_key, value: unknown) => {
    if (value instanceof Uint8Array) {
      let text = "";
      for (const byte of value) text += String.fromCharCode(byte);
      return { [BYTES]: btoa(text) };
    }
    return value;
  });
}

/** Reads a payload written by {@link serializeClipboard}, or `undefined` when the text is not one. */
export function parseClipboard<T extends CanvasElement>(text: string): CanvasClipboard<T> | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text, (_key, field: unknown) => {
      if (field !== null && typeof field === "object" && BYTES in field) {
        const raw = atob(String((field as Record<string, unknown>)[BYTES]));
        const bytes = new Uint8Array(raw.length);
        for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
        return bytes;
      }
      return field;
    });
  } catch {
    return undefined;
  }
  const payload = value as Partial<CanvasClipboard<T>> | null;
  if (payload === null || typeof payload !== "object" || payload.version !== 1 || !Array.isArray(payload.elements)) {
    return undefined;
  }
  return payload as CanvasClipboard<T>;
}
