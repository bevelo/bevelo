// A skeleton: the shape of content that has not arrived.
//
// It holds no content and emits no events: the sizes are props, and the element
// is hidden from the accessibility tree, so there is no slot and no event map.
//
// `element: "direct"` because a skeleton stands in for inline content and a
// container would change the layout it is meant to reserve.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { skeleton } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Skeleton = createReactComponent(skeleton, { element: "direct", channels: true });

/** Props for `Skeleton`. */
export type SkeletonProps = PropsOfComponent<typeof Skeleton>;

export {
  SkeletonLine,
} from "./skeleton-parts";
export type { SkeletonRootProps } from "./skeleton-parts";
