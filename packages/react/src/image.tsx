// An image: a responsive picture with a frame, a load state and a fallback.
//
// This module is two surfaces with one name, and they belong together: the
// component a host renders, and the pure geometry the kit's <ImageCropper> is
// built from. The geometry is re-exported from \@ui-kit/core's foundation/image
// unchanged - it reads no DOM - and the component is core's, placed by the
// adapter like every other one.
//
// `fallback` is a named slot: the core component renders the fallback's element
// when the picture fails (or has no source) and records it, so a host writes
// `fallback={<Icon name="image" />}` and React mounts the icon where the picture
// would have been; a description list or a string still converts. The slot only
// exists while the fallback is showing, so a host that needs the React fallback
// to appear on a load error it cannot predict should control the status
// (`status="error"`). `onStatusChange` is the schema's own name; the load
// lifecycle itself is the browser's, so the component reports it rather than
// owning it.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { image } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Image = createReactComponent(image, { channels: true, slots: ["fallback"] });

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

export {
  ImageFallback,
  ImageFrame,
} from "./image-parts";
export type { ImageRootProps } from "./image-parts";
