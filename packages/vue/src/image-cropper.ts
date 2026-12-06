// The Vue adapter for `ImageCropper`: the primitive owns
// the crop machine (zoom, pan, the sensor); the dom probes measure the
// viewport and capture the drag; Vue owns the elements. The measurement runs
// after every commit; the initial report runs once, on mount. Vue's
// listeners attach directly and are not passive, so the wheel
// zoom needs no workaround. `v-model:zoom`, `v-model:offsetX` and
// `v-model:offsetY` bind the fields of the reported crop.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import type { DefineComponent, VNodeChild } from "vue";
import { imageCropperPrimitive, IMAGE_CROPPER_HANDLE_COUNT } from "@bevelo/core/primitives/image-cropper";
import type { PrimitiveImageCropperOptions } from "@bevelo/core/primitives/image-cropper";
import type { CropChange } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(imageCropperPrimitive);

/** Props for `ImageCropper`. */
export type ImageCropperProps = Partial<Omit<PrimitiveImageCropperOptions, "children" | "idSeed">> & {
  readonly id?: string | undefined;
};

export const ImageCropper: DefineComponent<ImageCropperProps> = defineComponent({
  name: "ImageCropper",
  inheritAttrs: false,
  props: {
    ...schema.props,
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
  emits: {
    ...schema.emits,
    "update:zoom": (_zoom: number) => true,
    "update:offsetX": (_offsetX: number) => true,
    "update:offsetY": (_offsetY: number) => true,
  },
  setup(props, { attrs, emit }) {
    const handle = usePrimitive(imageCropperPrimitive, schema.bind(props, () => ({
      onChange: (change: CropChange) => {
        emit("update:zoom", change.zoom);
        emit("update:offsetX", change.offsetX);
        emit("update:offsetY", change.offsetY);
        emit("change", change);
      },
    } as Partial<PrimitiveImageCropperOptions>)));

    return () => {
      void handle.revision.value;
      const grid = renderPart(handle, "grid", { key: "grid" });
      const grips: VNodeChild[] = [];
      for (let index = 0; index < IMAGE_CROPPER_HANDLE_COUNT; index += 1) {
        grips.push(renderPart(handle, "handle", { key: "grip:" + String(index) }, undefined, { index }));
      }
      const crop = renderPart(handle, "crop", { key: "crop" }, [grid, ...(grips)]);
      const image = renderPart(handle, "image", { key: "image" });
      const viewport = renderPart(handle, "viewport", { key: "viewport" }, [image, crop]);
      const noop = (): void => {};
      const zoomOut = renderPart(handle, "zoom-out", { key: "zoom-out" });
      const zoomSlider = renderPart(handle, "zoom-slider", { key: "zoom-slider", onChange: noop });
      const zoomIn = renderPart(handle, "zoom-in", { key: "zoom-in" });
      const controls = renderPart(handle, "controls", { key: "controls" }, [zoomOut, zoomSlider, zoomIn]);
      const previewPart = renderPart(handle, "preview", { key: "preview" });

      const host: Record<string, unknown> = { id: props.id };
      for (const [key, value] of Object.entries(attrs)) {
        host[key] = value;
      }
      return renderPart(handle, "root", host, [viewport, controls, previewPart]);
    };
  },
}) as unknown as DefineComponent<ImageCropperProps>;
