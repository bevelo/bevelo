// A writing-direction provider.
//
// `children` is React content, portalled into the provider's content slot. The
// provider writes `dir` on its own element and nothing else: the DOM's inherited
// direction is the context, so a portalled panel asks its own ancestor rather
// than a kit context that a portal would leave behind.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { direction } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Direction = createReactComponent(direction, { channels: true });

/** Props for `Direction`. */
export type DirectionProps = PropsOfComponent<typeof Direction>;
export { DirectionRoot, DirectionSurface } from "./direction-parts";
export type { DirectionRootProps } from "./direction-parts";
