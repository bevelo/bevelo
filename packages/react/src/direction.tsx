// A writing-direction provider.
//
// The headless path: `@bevelo/core`'s directionPrimitive owns the `dir`
// attribute and nothing else. The DOM's inherited direction is the context — a
// portalled panel asks its own ancestor rather than a kit context that the
// portal would leave behind — so the provider's whole job is to put the
// attribute where :dir() and every direction-aware component can read it.
//
// The host's subtree goes into the content part. Unlike the other components in
// this batch, changing `direction` at runtime does not need a remount: the
// attribute is patched on the same element.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { directionPrimitive } from "@bevelo/core";
import type { Direction as DirectionValue } from "@bevelo/core";
import type { ReactNode } from "react";
import { hostChannelProps } from "./host-channels";
import type { HostChannels, RenderableProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";

/** Everything a host may pass beyond its own channels and `render`. */
interface DirectionOwnProps {
  direction?: DirectionValue;
  /** The subtree the provider wraps. */
  children?: ReactNode;
}

/** Props for `Direction`. */
export type DirectionProps = DirectionOwnProps & HostChannels & RenderableProps;

export function Direction(props: DirectionProps): ReactNode {
  const { direction, children } = props;
  const handle = usePrimitive(
    directionPrimitive,
    direction === undefined ? {} : { direction },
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

export { DirectionRoot, DirectionSurface } from "./direction-parts";
export type { DirectionRootProps } from "./direction-parts";
