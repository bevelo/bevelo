// Accessibility: a reading order for a canvas, and an outline a host can render for assistive tech.
//
// A canvas is one bitmap to a screen reader. The session cannot fix that by itself, because it adds
// no DOM (session.ts). What it provides instead:
//
// - `readingOrder`: elements top to bottom in rows, left to right within a row. Tab and Shift+Tab
//   move the selection in this order, so keyboard users can reach every element.
// - `accessibleOutline`: the elements as a tree (frames and groups contain their members), labelled
//   by the host's `describe`, in reading order. A host renders it as a visually hidden list or tree
//   next to the canvas, with each item selecting its element.
// - Announcements: the session calls the host's `announce` with a short sentence after a selection
//   change, a move, a delete, an arrange or a group change. A host puts it in an `aria-live` region.
//
// @experimental — first cut of canvas accessibility; may change in any minor release.

import type { Rect } from "@bevelo/core";
import type { CanvasStructure } from "./structure";
import type { CanvasDocument, CanvasElement } from "./types";

/** One item of the accessible outline. */
export interface AccessibleNode {
  readonly id: string;
  readonly label: string;
  readonly bounds: Rect;
  readonly children: readonly AccessibleNode[];
}

/**
 * Elements in reading order: rows top to bottom, left to right within a row.
 *
 * Two elements share a row when their vertical extents overlap by at least half the smaller height.
 * Elements are placed in rows in order of their top edge; ties break by id so the order is stable.
 */
export function readingOrder<T extends CanvasElement>(elements: readonly T[]): T[] {
  const sorted = [...elements].sort(
    (left, right) => left.bounds.y - right.bounds.y || left.bounds.x - right.bounds.x || (left.id < right.id ? -1 : 1),
  );
  const rows: { top: number; bottom: number; items: T[] }[] = [];
  for (const element of sorted) {
    const top = element.bounds.y;
    const bottom = top + element.bounds.height;
    const row = rows.find((candidate) => {
      const overlap = Math.min(candidate.bottom, bottom) - Math.max(candidate.top, top);
      const smaller = Math.min(candidate.bottom - candidate.top, bottom - top);
      return overlap >= smaller / 2;
    });
    if (row === undefined) {
      rows.push({ top, bottom, items: [element] });
    } else {
      row.items.push(element);
      row.top = Math.min(row.top, top);
      row.bottom = Math.max(row.bottom, bottom);
    }
  }
  rows.sort((left, right) => left.top - right.top);
  return rows.flatMap((row) =>
    row.items.sort((left, right) => left.bounds.x - right.bounds.x || (left.id < right.id ? -1 : 1)),
  );
}

/** A box covering every element a document can hold. */
const WHOLE: Rect = { x: -Number.MAX_VALUE, y: -Number.MAX_VALUE, width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY };

/**
 * The document as a labelled tree in reading order. Top-level elements are the roots; a frame or
 * group lists its members as children.
 */
export function accessibleOutline<T extends CanvasElement>(
  document: CanvasDocument<T>,
  structure: CanvasStructure,
  describe: (element: T) => string,
): AccessibleNode[] {
  const all = document.list(WHOLE);
  const byId = new Map(all.map((element) => [element.id, element]));
  const node = (element: T): AccessibleNode => ({
    id: element.id,
    label: describe(element),
    bounds: element.bounds,
    children: readingOrder(
      structure
        .childrenOf(element.id)
        .map((id) => byId.get(id))
        .filter((child): child is T => child !== undefined),
    ).map(node),
  });
  return readingOrder(all.filter((element) => structure.parentOf(element.id) === undefined)).map(node);
}
