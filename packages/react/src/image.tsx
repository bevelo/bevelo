// An image: a responsive picture with a frame, a load state and a fallback.
//
// This module is two surfaces with one name, and they belong together: the
// component a host renders, and the pure geometry the kit's <ImageCropper> is
// built from. The geometry is re-exported from \@ui-kit/core's foundation/image
// unchanged - it reads no DOM - and the component is core's, placed by the
// adapter like every other one.
//
// `fallback` is a description list (write it with `toChildren`), because the
// fallback is painted where the picture would have been. `onStatusChange` is the
// schema's own name; the load lifecycle itself is the browser's, so the component
// reports it rather than owning it.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { image } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Image = createReactComponent(image, { channels: true });

/** Props for `Image`. */
export type ImageProps = PropsOfComponent<typeof Image>;

// The pure half of ImageCropper, from @ui-kit/core's foundation module. Nothing
// here reads an image or the DOM.
export {
  aspectRatio,
  clampOffset,
  clampZoom,
  computeCrop,
  dataUrlBytes,
  fitContain,
  maxOffset,
  scaleBy,
} from "@ui-kit/core/foundation/image";
export type { CropRect, Offset, Size } from "@ui-kit/core/foundation/image";
