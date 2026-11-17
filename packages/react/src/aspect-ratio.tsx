// An aspect-ratio box: a frame that keeps its shape while its width changes.
//
// `children` is React content, portalled into the frame's content slot. The
// component is imported by subpath because core's root barrel already spends
// `aspectRatio` on the geometry function in foundation/image, which this package
// re-exports from ./image.
//
// @experimental - the core primitive is new; the shape may change in any minor
// release.

import { aspectRatio as aspectRatioBox } from "@ui-kit/core/aspect-ratio";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const AspectRatio = createReactComponent(aspectRatioBox, { channels: true });

/** Props for `AspectRatio`. */
export type AspectRatioProps = PropsOfComponent<typeof AspectRatio>;

export { AspectRatioFrame, AspectRatioRoot } from "./aspect-ratio-parts";
export type { AspectRatioRootProps } from "./aspect-ratio-parts";
