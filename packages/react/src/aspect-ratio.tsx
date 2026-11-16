// An aspect-ratio box: a frame that keeps its shape while its width changes.
//
// `children` is React content, portalled into the frame's content slot.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { aspectRatio } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const AspectRatio = createReactComponent(aspectRatio);

/** Props for `AspectRatio`. */
export type AspectRatioProps = PropsOfComponent<typeof AspectRatio>;
