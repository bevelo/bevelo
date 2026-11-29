// A skeleton: the shape of content that has not arrived — the headless path.
//
// It holds no content and emits no events: the sizes are props, and the element
// is hidden from the accessibility tree, so there is no slot and no event map.
// React owns the element, so a skeleton placed inline stays inline (no container
// changes the layout it is meant to reserve).
//
// A multi-line text skeleton is a root with one line `<span>` per line; every
// other shape is one box with no children, exactly as the view-based component
// rendered it.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { skeletonPrimitive } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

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
  className?: string;
  style?: CSSProperties;
  id?: string;
  /** Replaces the root element with the host's own. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  ref?: Ref<unknown>;
} & Record<`data-${string}`, string | number | boolean | undefined>;

/** The host's own props, with the ARIA/data conventions the kit documents. */
function hostProps(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined) {
      continue;
    }
    if (name.startsWith("data-")) {
      if (value === false) {
        continue;
      }
      out[name] = value === true ? "" : value;
      continue;
    }
    if (name.startsWith("aria-")) {
      out[name] = value === true ? "true" : value === false ? "false" : value;
      continue;
    }
    out[name] = value;
  }
  return out;
}

/** One line of a multi-line text skeleton, addressed by its position. */
function SkeletonLinePart(props: { handle: unknown; index: number }): ReactNode {
  return usePart(props.handle as never, "line", {}, undefined, { index: props.index });
}

export function Skeleton(props: SkeletonProps): ReactNode {
  const { shape, lines, width, height, animated, render, ...rest } = props;
  const handle = usePrimitive(skeletonPrimitive, {
    ...(shape === undefined ? {} : { shape }),
    ...(lines === undefined ? {} : { lines }),
    ...(width === undefined ? {} : { width }),
    ...(height === undefined ? {} : { height }),
    ...(animated === undefined ? {} : { animated }),
  });
  const state = handle.state as { shape?: string; lines?: number };
  const count = state.shape === "text" ? (state.lines ?? 1) : 1;
  const children: ReactNode[] = [];
  if (count > 1) {
    for (let index = 0; index < count; index += 1) {
      children.push(
        createElement(SkeletonLinePart, {
          key: "line-" + String(index),
          handle,
          index,
        }),
      );
    }
  }

  return usePart<PrimitiveState>(
    handle as never,
    "root",
    {
      ...hostProps(rest as Record<string, unknown>),
      ...(children.length === 0 ? {} : { children }),
    },
    render,
  );
}

export { SkeletonLine } from "./skeleton-parts";
export type { SkeletonRootProps } from "./skeleton-parts";
