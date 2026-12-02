// The composition surface for `ImageCropper` on Solid: `ImageCropperRootPart`
// creates the instance and provides it; each part is the primitive's element.
//
// `ImageCropperHandlePart` is repeated: address one grip with `index`. A composed
// surface that wants the image, the crop area or the zoom controls places them
// through the root's children; those parts are the wrapper's default chrome, not
// this public surface.
//
// Hand-written: it carries no `@generated` marker, so scripts/generate-parts.mjs
// leaves it alone.
//
// @experimental — may change in any minor release.

import { imageCropperPrimitive } from "@bevelo/core/primitives/image-cropper";
import { createParts } from "./headless";

const parts = createParts(imageCropperPrimitive, {
  grid: {},
  handle: {},
  preview: {},
});

/** The composition root: it creates the instance and renders the root part. */
export const ImageCropperRootPart = parts.Root;

/** The `grid` part: the rule-of-thirds overlay. */
export const ImageCropperGridPart = parts.Grid;

/** The `handle` part: one corner/edge grip; address one with `index`. */
export const ImageCropperHandlePart = parts.Handle;

/** The `preview` part: the live crop under the controls. */
export const ImageCropperPreviewPart = parts.Preview;
