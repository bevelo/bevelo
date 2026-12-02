// The composition surface for `ImageCropper` on Solid: `ImageCropperRoot`
// creates the instance and provides it; each part is the primitive's element.
//
// `ImageCropperHandle` is repeated: address one grip with `index`. A composed
// surface that wants the image, the crop area or the zoom controls places them
// through the root's children; those parts are the wrapper's default chrome, not
// this public surface.
//
// This file is hand-written rather than generated: the generator emits a surface
// over the view-based description (scripts/generate-parts.mjs), and the
// primitive is the surface now. It carries no `@generated` marker, which is how
// the generator knows not to overwrite it (plan W4-41).
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { imageCropperPrimitive } from "@bevelo/core/primitives/image-cropper";
import { createParts } from "./headless";

const parts = createParts(imageCropperPrimitive, {
  grid: {},
  handle: {},
  preview: {},
});

/** The composition root: it creates the instance and renders the root part. */
export const ImageCropperRoot = parts.Root;

/** The `grid` part: the rule-of-thirds overlay. */
export const ImageCropperGrid = parts.Grid;

/** The `handle` part: one corner/edge grip; address one with `index`. */
export const ImageCropperHandle = parts.Handle;

/** The `preview` part: the live crop under the controls. */
export const ImageCropperPreview = parts.Preview;
