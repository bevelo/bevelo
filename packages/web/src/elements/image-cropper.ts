// <bevelo-image-cropper> — strict custom element: the image in a viewport with a
// crop box (grid and resize handles), zoom controls and an optional preview.
// The primitive owns pan, zoom and the crop rectangle; `bevelo-change` reports it.
//
// @experimental — the distribution's shape may change in any minor release.

import { IMAGE_CROPPER_HANDLE_COUNT, imageCropperPrimitive } from "@bevelo/core/primitives/image-cropper";
import { defineStrictElement } from "../strict/element";

export const UiImageCropperElement = defineStrictElement(imageCropperPrimitive, {
  tag: "bevelo-image-cropper",
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part }) => {
    const handles = Array.from({ length: IMAGE_CROPPER_HANDLE_COUNT }, (_, index) => part("handle", [], { key: `grip:${index}` }, { index }));
    return [
      part("root", [
        part("viewport", [part("image"), part("crop", [part("grid"), ...handles])]),
        part("controls", [part("zoom-out"), part("zoom-slider"), part("zoom-in")]),
        part("preview"),
      ]),
    ];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-image-cropper": InstanceType<typeof UiImageCropperElement>;
  }
}
