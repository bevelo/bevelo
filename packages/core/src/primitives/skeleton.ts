// A skeleton, as a primitive: the shape of content that has not arrived.
//
// It is always hidden from the accessibility tree. A screen reader gains
// nothing from ten placeholder boxes, and the one announcement worth making —
// "loading" — belongs to the loader or the spinner, which say it once.
//
// Sizes are CSS length strings, validated by the same `safeLength` the
// component uses (components/skeleton.ts) rather than trusted: a host passing
// "60%" is normal, a host passing a semicolon plus a declaration would
// otherwise write it into the style attribute. Importing the helper instead of
// copying its regex is what keeps the two paths from disagreeing about which
// lengths are legal.
//
// A multi-line text skeleton addresses one `line` part per line, by index; the
// primitive does not own elements, so the host renders each one.
//
// @experimental — the primitive shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { safeLength, skeletonLines } from "./skeleton-logic";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

export type PrimitiveSkeletonShape = "text" | "rectangular" | "circular";

export type PrimitiveSkeletonOptions = {
  shape?: PrimitiveSkeletonShape;
  /** Lines for a text skeleton; every other shape renders one box. */
  lines?: number;
  /** A CSS length; an invalid value is dropped rather than written. */
  width?: string;
  /** A CSS length; an invalid value is dropped rather than written. */
  height?: string;
  /** A still placeholder: the stylesheet's shimmer rule is off. */
  animated?: boolean;
};

export type PrimitiveSkeletonState = {
  shape: PrimitiveSkeletonShape;
  /** The number of boxes: the requested lines for text, one otherwise. */
  lines: number;
  /** The declared length, or "" when the host's value is not one. */
  width: string;
  /** The declared length, or "" when the host's value is not one. */
  height: string;
  animated: boolean;
  /** The inline declarations, or "" when the host gave no usable length. */
  style: string;
};

function derive(options: PrimitiveSkeletonOptions): PrimitiveSkeletonState {
  const shape = options.shape ?? "text";
  const width = safeLength(options.width ?? "") ?? "";
  const height = safeLength(options.height ?? "") ?? "";
  const lines = shape === "text" ? skeletonLines(options.lines ?? 1) : 1;
  const style = [
    width === "" ? "" : "width: " + width,
    height === "" ? "" : "height: " + height,
  ]
    .filter((declaration) => declaration !== "")
    .join("; ");
  return { shape, lines, width, height, animated: options.animated !== false, style };
}

export const skeletonPrimitive = definePrimitive<
  PrimitiveSkeletonOptions,
  PrimitiveSkeletonState
>({
  name: "skeleton",
  defaults: { shape: "text", lines: 1, width: "", height: "", animated: true },
  options: {
    shape: "string",
    lines: "number",
    width: "string",
    height: "string",
    animated: "boolean",
  },
  state: derive,
  sync: derive,
  slots: () => ({
    root: {
      tag: "div",
      attrs: (current) => {
        const attrs: Record<string, AttrValue> = {
          "data-slot": "skeleton",
          "data-part": "skeleton",
          "data-shape": current.shape,
          "data-lines": current.shape === "text" ? current.lines : undefined,
          "data-animated": current.animated ? "" : undefined,
          "aria-hidden": "true",
          style: current.style === "" ? undefined : current.style,
        };
        return attrs;
      },
    },
    line: {
      tag: "span",
      // A line exists only for a multi-line text skeleton; a single-line text
      // skeleton is one box with no children, exactly as the component renders
      // it.
      when: (current, _options, address) =>
        current.shape === "text" &&
        current.lines > 1 &&
        (address.index === undefined || address.index < current.lines),
      attrs: () => ({ "data-slot": "skeleton-line", "data-part": "line" }),
      state: (_current, _options, address) => ({ index: address.index }),
    },
  }),
});
