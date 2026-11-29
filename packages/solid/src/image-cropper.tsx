// The Solid wrapper for the image cropper, on the headless primitive.
//
// The primitive owns the zoom and pan, the cover clamp, the pointer sensor and
// every attribute. This file places the elements and hands the primitive the two
// facts only layout knows -- the viewport's box and the image's natural size --
// from a ref and an effect that runs after each render.
//
// Solid's native listeners are not passive, so the primitive's `on:wheel` can
// stop the page scrolling; the wrapper leaves `wheelNative` off.
//
// @stable — follows semver.

import { For, createEffect } from "solid-js";
import type { JSX } from "solid-js";
import {
  IMAGE_CROPPER_HANDLE_COUNT,
  imageCropperPrimitive,
} from "@ui-kit/core/primitives/image-cropper";
import { imageCropperAnchor, imageCropperCaptureViewport, imageCropperReleaseViewport, imageCropperViewportSize } from "@ui-kit/dom";
import type { PrimitiveImageCropperOptions } from "@ui-kit/core/primitives/image-cropper";
import type { CropChange, PrimitiveOptions } from "@ui-kit/core";
import { hostProps } from "./headless-props";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

export type ImageCropperProps = {
  src?: string;
  /** Crop aspect ratio (width / height); undefined crops the whole viewport. */
  aspect?: number;
  minZoom?: number;
  maxZoom?: number;
  /** Controlled zoom. Left out, the cropper keeps its own. */
  zoom?: number;
  /** Controlled horizontal pan, in pixels, from the image's centre. */
  offsetX?: number;
  /** Controlled vertical pan, in pixels, from the image's centre. */
  offsetY?: number;
  disabled?: boolean;
  label?: string;
  /** The shape the crop is for: a rectangle, or the circle an avatar is cut from. */
  shape?: "rect" | "circle";
  /** Draw the live preview of the crop under the controls. Defaults to true. */
  preview?: boolean;
  /** Reports every change with the crop the component would produce. */
  onChange?: (change: CropChange) => void;
  /** Older name for `onChange`; folded by the kernel, one call per change. */
  onCropChange?: (change: CropChange) => void;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  id?: string;
  /** Replace the root's element. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type ImageCropperHandle = HeadlessHandle<PrimitiveOptions, unknown, unknown>;

/** The option names this wrapper owns; the rest are element props. */
const OWNED = [
  "src",
  "aspect",
  "minZoom",
  "maxZoom",
  "zoom",
  "offsetX",
  "offsetY",
  "disabled",
  "label",
  "shape",
  "preview",
  "onChange",
  "onCropChange",
] as const;

/** One corner/edge grip; repeated, so it is its own component. */
function GripAt(props: {
  readonly handle: ImageCropperHandle;
  readonly index: number;
}): JSX.Element {
  return usePart(props.handle, "handle", {}, undefined, { index: props.index });
}

export function ImageCropper(props: ImageCropperProps): JSX.Element {
  const handle = usePrimitive(imageCropperPrimitive, () => {
    const options: Partial<PrimitiveImageCropperOptions> = {
      src: props.src ?? "",
      minZoom: props.minZoom ?? 1,
      maxZoom: props.maxZoom ?? 4,
      disabled: props.disabled === true,
      label: props.label ?? "",
      shape: props.shape ?? "rect",
      preview: props.preview !== false,
      measureViewport: imageCropperViewportSize,
      measureAnchor: imageCropperAnchor,
      captureViewport: imageCropperCaptureViewport,
      releaseViewport: imageCropperReleaseViewport,
    };
    if (props.aspect !== undefined) options.aspect = props.aspect;
    if (props.zoom !== undefined) options.zoom = props.zoom;
    if (props.offsetX !== undefined) options.offsetX = props.offsetX;
    if (props.offsetY !== undefined) options.offsetY = props.offsetY;
    if (props.onChange !== undefined) options.onChange = props.onChange;
    if (props.onCropChange !== undefined) options.onCropChange = props.onCropChange;
    return options;
  });
  const presented = handle as unknown as ImageCropperHandle;
  const api = handle.api;

  let viewportElement: HTMLElement | undefined;
  let imageElement: HTMLImageElement | undefined;
  const setViewport = (node: Element): void => {
    viewportElement = node instanceof HTMLElement ? node : undefined;
  };
  const setImage = (node: Element): void => {
    imageElement = node instanceof HTMLImageElement ? node : undefined;
  };

  // The two layout facts the attrs are computed from, after every render.
  // Reading the revision subscribes this effect to a state change, so a zoom
  // that changes the crop box is measured again before the next paint.
  createEffect(() => {
    handle.revision();
    const rect = viewportElement?.getBoundingClientRect();
    api.measure(
      { width: rect?.width ?? 0, height: rect?.height ?? 0 },
      imageElement === undefined
        ? undefined
        : { width: imageElement.naturalWidth, height: imageElement.naturalHeight },
    );
  });

  // The component's initial report, once, after the first measurement.
  let reported = false;
  createEffect(() => {
    handle.revision();
    if (reported) return;
    reported = true;
    api.report();
  });

  const gripIndexes = Array.from({ length: IMAGE_CROPPER_HANDLE_COUNT }, (_value, index) => index);

  // The nested views are built once; only the autoplay-style text and the
  // element props need an accessor.
  const grid = usePart(presented, "grid");
  const grips = (
    <For each={gripIndexes}>{(index) => <GripAt handle={presented} index={index} />}</For>
  );
  const cropView = (
    <>
      {grid}
      {grips}
    </>
  );
  const crop = usePart(presented, "crop", { children: cropView });
  const image = usePart(presented, "image", { ref: setImage });
  const viewportView = (
    <>
      {image}
      {crop}
    </>
  );
  const viewport = usePart(presented, "viewport", { ref: setViewport, children: viewportView });
  const zoomOut = usePart(presented, "zoom-out");
  const zoomSlider = usePart(presented, "zoom-slider");
  const zoomIn = usePart(presented, "zoom-in");
  const controlsView = (
    <>
      {zoomOut}
      {zoomSlider}
      {zoomIn}
    </>
  );
  const controls = usePart(presented, "controls", { children: controlsView });
  const preview = usePart(presented, "preview");
  const view = (
    <>
      {viewport}
      {controls}
      {preview}
    </>
  );

  return usePart(
    presented,
    "root",
    () => ({
      ...hostProps(props as Record<string, unknown>, OWNED),
      children: view,
    }),
    props.render,
  );
}

export { ImageCropperGrid, ImageCropperHandle, ImageCropperPreview } from "./image-cropper-parts";
