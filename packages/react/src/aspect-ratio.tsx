// An aspect-ratio box: a frame that keeps its shape while its width changes.
//
// The headless path: `@ui-kit/core`'s aspectRatioPrimitive owns the frame's
// attributes and its `aspect-ratio` declaration; React owns the element, so the
// host's `className`, `style` and `data-*` reach the same frame. The host's
// nodes go into the content part, which is where the view-based component's
// content slot was.
//
// A ratio the frame cannot hold (zero, negative, NaN, infinity) drops the
// declaration and marks the frame `data-unusable-ratio` rather than painting a
// square: the caller asked for a shape that does not exist, and hiding it would
// hide the bug.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { aspectRatioPrimitive } from "@ui-kit/core";
import type { ReactNode } from "react";
import { hostChannelProps } from "./host-channels";
import type { HostChannels, RenderableProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";

/** Everything a host may pass beyond its own channels and `render`. */
interface AspectRatioOwnProps {
  /** Width divided by height: 16 / 9 is 1.7777. */
  ratio?: number;
  /** The frame's content. */
  children?: ReactNode;
}

/** Props for `AspectRatio`. */
export type AspectRatioProps = AspectRatioOwnProps & HostChannels & RenderableProps;

export function AspectRatio(props: AspectRatioProps): ReactNode {
  const { ratio, children } = props;
  const handle = usePrimitive(
    aspectRatioPrimitive,
    ratio === undefined ? {} : { ratio },
  );
  const content = usePart(handle as never, "content", { children });
  return usePart(
    handle as never,
    "root",
    {
      ...hostChannelProps(props as unknown as Record<string, unknown>),
      children: content,
    },
    props.render as never,
  );
}

export { AspectRatioFrame, AspectRatioRoot } from "./aspect-ratio-parts";
export type { AspectRatioRootProps } from "./aspect-ratio-parts";
