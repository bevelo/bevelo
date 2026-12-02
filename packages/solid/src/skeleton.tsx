// A skeleton: the shape of content that has not arrived — the Solid headless
// path.
//
// It holds no content and emits no events: the sizes are props, and the element
// is hidden from the accessibility tree. Solid owns the element, so a skeleton
// placed inline stays inline (no container changes the layout it reserves).
//
// A multi-line text skeleton is a root with one line `<span>` per line; the rows
// are an `<Index>` over the primitive's line count, so a changed `lines` prop
// adds or removes rows instead of recreating the component. Every other shape is
// one box with no children.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { Index, Show, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { skeletonPrimitive } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";

export type SkeletonProps = {
  shape?: "text" | "rectangular" | "circular";
  /** Lines for a text skeleton; every other shape renders one box. */
  lines?: number;
  /** A CSS length; an invalid value is dropped rather than written. */
  width?: string;
  /** A CSS length; an invalid value is dropped rather than written. */
  height?: string;
  /** A still placeholder: the stylesheet's shimmer rule is off. */
  animated?: boolean;
  class?: string;
  style?: JSX.CSSProperties | string;
  id?: string;
  ref?: unknown;
} & Record<`data-${string}`, string | number | boolean | undefined>;

/** One line of a multi-line text skeleton, addressed by its position. */
function SkeletonLinePart(props: { handle: unknown; index: number }): JSX.Element {
  return usePart(props.handle as never, "line", {}, undefined, { index: props.index });
}

export function Skeleton(props: SkeletonProps): JSX.Element {
  const [options, element] = splitProps(props, [
    "shape",
    "lines",
    "width",
    "height",
    "animated",
    "style",
  ]);
  const handle = usePrimitive(skeletonPrimitive, () => ({
    ...(options.shape === undefined ? {} : { shape: options.shape }),
    ...(options.lines === undefined ? {} : { lines: options.lines }),
    ...(options.width === undefined ? {} : { width: options.width }),
    ...(options.height === undefined ? {} : { height: options.height }),
    ...(options.animated === undefined ? {} : { animated: options.animated }),
  }));
  const state = () =>
    handle.state() as { shape?: string; lines?: number; width?: string; height?: string };
  const count = (): number => (state().shape === "text" ? (state().lines ?? 1) : 1);

  // The primitive's inline size is a declaration string, and the Solid adapter
  // replaces a string style with an object one. Composing the two here — from
  // the lengths the primitive already validated — keeps the height a host only
  // overrides the width of. A host that passes a style *string* takes over.
  const style = (): JSX.CSSProperties | string | undefined => {
    const given = options.style;
    if (given === undefined || typeof given === "string") {
      return given;
    }
    const current = state();
    const declared: JSX.CSSProperties = {};
    if (current.width !== undefined && current.width !== "") {
      declared.width = current.width;
    }
    if (current.height !== undefined && current.height !== "") {
      declared.height = current.height;
    }
    return { ...declared, ...given };
  };

  return usePart(handle as never, "root", () => ({
    ...(element as Record<string, unknown>),
    style: style(),
    children: (
      <Show when={count() > 1}>
        <Index each={Array.from({ length: count() })}>
          {(_unused, index) => <SkeletonLinePart handle={handle} index={index} />}
        </Index>
      </Show>
    ),
  }));
}
