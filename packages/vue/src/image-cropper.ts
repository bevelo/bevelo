// The Vue adapter for `ImageCropper` on the headless path: the primitive owns
// the crop machine (zoom, pan, the sensor); the dom probes measure the
// viewport and capture the drag; Vue owns the elements. The measurement runs
// after every commit; the initial report runs once, like the legacy mount
// effect. Vue's listeners attach directly and are not passive, so the wheel
// zoom needs no workaround.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { imageCropperPrimitive, IMAGE_CROPPER_HANDLE_COUNT } from "@bevelo/core/primitives/image-cropper";
import type { PrimitiveImageCropperOptions } from "@bevelo/core/primitives/image-cropper";
import { usePrimitive, renderPart } from "./headless";

export const ImageCropper = defineComponent({
  name: "ImageCropper",
  inheritAttrs: false,
  props: {
    src: { type: String, default: "" },
    aspect: { type: Number, required: false },
    minZoom: { type: Number, default: 1 },
    maxZoom: { type: Number, default: 4 },
    zoom: { type: Number, required: false },
    offsetX: { type: Number, required: false },
    offsetY: { type: Number, required: false },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    shape: { type: String, default: "rect" },
    preview: { type: Boolean, default: true },
    id: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(imageCropperPrimitive, () => ({
      src: props.src,
      minZoom: props.minZoom,
      maxZoom: props.maxZoom,
      disabled: props.disabled,
      label: props.label,
      shape: props.shape,
      preview: props.preview,
      aspect: props.aspect,
      zoom: props.zoom,
      offsetX: props.offsetX,
      offsetY: props.offsetY,
      onChange: attrs["onChange"],
      onCropChange: attrs["onCropChange"],
    } as Partial<PrimitiveImageCropperOptions>));

    return () => {
      void handle.revision.value;
      const grid = renderPart(handle as never, "grid", { key: "grid" });
      const grips: unknown[] = [];
      for (let index = 0; index < IMAGE_CROPPER_HANDLE_COUNT; index += 1) {
        grips.push(renderPart(handle as never, "handle", { key: "grip:" + String(index) }, undefined, { index }));
      }
      const crop = renderPart(handle as never, "crop", { key: "crop" }, [grid, ...(grips as never[])]);
      const image = renderPart(handle as never, "image", { key: "image" });
      const viewport = renderPart(handle as never, "viewport", { key: "viewport" }, [image, crop]);
      const noop = (): void => {};
      const zoomOut = renderPart(handle as never, "zoom-out", { key: "zoom-out" });
      const zoomSlider = renderPart(handle as never, "zoom-slider", { key: "zoom-slider", onChange: noop });
      const zoomIn = renderPart(handle as never, "zoom-in", { key: "zoom-in" });
      const controls = renderPart(handle as never, "controls", { key: "controls" }, [zoomOut, zoomSlider, zoomIn]);
      const previewPart = renderPart(handle as never, "preview", { key: "preview" });

      const host: Record<string, unknown> = { id: props.id };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onCropChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [viewport, controls, previewPart] as never);
    };
  },
});

/** Props for `ImageCropper`. */
export type ImageCropperProps = InstanceType<typeof ImageCropper>["$props"];
