// Geometry fields: how a write names one component of an element's box.
//
// `bounds` is one value to the engine, but four facts to a collaborative document. Two people can
// move and resize the same element at once, and a store that merges field by field keeps both edits
// only if the move writes `x` and `y` and the resize writes `width` and `height`. A write of the whole
// `bounds` carries the other person's stale components with it and overwrites their edit.
//
// So the tool layer writes the four components by name, and an adapter applies each one to the
// matching component of `bounds`. A write named `bounds` is still accepted, for a host whose own
// code sets a whole box, but nothing in this package writes one.
//
// @experimental — follows the element shape; may change in any minor release.

import type { Rect } from "@bevelo/core";
import type { CanvasElement } from "./types";

/** The four field names that write one component of `bounds`. */
export const GEOMETRY_FIELDS = ["x", "y", "width", "height"] as const;

/** One of {@link GEOMETRY_FIELDS}. */
export type GeometryField = (typeof GEOMETRY_FIELDS)[number];

/** Whether a field name writes a component of `bounds`. */
export function isGeometryField(field: string): field is GeometryField {
  return field === "x" || field === "y" || field === "width" || field === "height";
}

/** The current value of a field, reading geometry fields from `bounds`. */
export function readField<T extends CanvasElement>(element: T, field: string): unknown {
  if (isGeometryField(field)) return element.bounds[field];
  return (element as unknown as Record<string, unknown>)[field];
}

/**
 * The element with one field written: a geometry field replaces that component of `bounds`, and
 * any other field replaces the property of the same name. Returns the same object when the value
 * is already stored, so a caller can tell a no-op from a change by identity.
 */
export function withField<T extends CanvasElement>(element: T, field: string, value: unknown): T {
  if (field === "id") return element;
  if (Object.is(readField(element, field), value)) return element;
  if (isGeometryField(field)) {
    if (typeof value !== "number" || !Number.isFinite(value)) return element;
    const bounds: Rect = { ...element.bounds, [field]: value };
    return { ...element, bounds } as T;
  }
  // The cast is the port's arithmetic: a caller may write any field name, and `T` cannot say which.
  return { ...element, [field]: value } as T;
}

/** Writes the components of `next` that differ from `current`, one field per call. */
export function writeGeometry(
  set: (field: GeometryField, value: number) => void,
  current: Rect,
  next: Rect,
): void {
  for (const field of GEOMETRY_FIELDS) {
    if (!Object.is(current[field], next[field])) set(field, next[field]);
  }
}
