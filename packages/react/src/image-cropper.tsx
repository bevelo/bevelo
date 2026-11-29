/**
 * @stable
 */
import { Fragment, createElement, useCallback, useEffect, useRef } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { imageCropperPrimitive, IMAGE_CROPPER_HANDLE_COUNT } from "@ui-kit/core/primitives/image-cropper";
import { imageCropperAnchor, imageCropperCaptureViewport, imageCropperReleaseViewport, imageCropperViewportSize } from "@ui-kit/dom";
import type { PrimitiveImageCropperOptions } from "@ui-kit/core/primitives/image-cropper";
import type { CropChange } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";

/**
 * The image cropper wrapper is headless: `imageCropperPrimitive` owns the zoom
 * and pan, the cover clamp, the pointer sensor and every attribute; this file
 * only places the elements and hands the primitive the two facts only layout
 * knows -- the viewport's box and the image's natural size.
 *
 * Two adapter facts:
 *
 * - The wheel listener is attached here, natively and non-passively, because
 *   React delegates `wheel` as a passive listener: a `preventDefault()` from the
 *   part's own handler could not stop the page scrolling. The primitive is told
 *   `wheelNative` so it does not publish the listener twice.
 * - The zoom slider gets a no-op `onChange`: React treats a live `value` prop
 *   without a change handler as a controlled field and warns.
 *
 * Props this wrapper gained when it moved to the primitive: `className`/`style`/
 * `id` and `data-*`/`aria-*` on the root, `ref` (the root element) and `render`.
 * The old container adapter dropped them.
 */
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
  className?: string;
  style?: CSSProperties;
  id?: string;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | { current: HTMLElement | null } | null;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type ImageCropperHandle = HeadlessHandle<PrimitiveImageCropperOptions, unknown, unknown>;

const noop = (): void => {};

/** One corner/edge grip: decorative, and repeated, so it is its own component. */
function ImageCropperGripAt(props: {
  readonly handle: ImageCropperHandle;
  readonly index: number;
}): ReactNode {
  return usePart(props.handle as never, "handle", {}, undefined, { index: props.index });
}

export function ImageCropper(props: ImageCropperProps): ReactElement {
  const {
    src = "",
    aspect,
    minZoom = 1,
    maxZoom = 4,
    zoom,
    offsetX,
    offsetY,
    disabled = false,
    label = "",
    shape = "rect",
    preview = true,
    onChange,
    onCropChange,
    render,
    ref,
    className,
    style,
    ...element
  } = props;

  const handle = usePrimitive(imageCropperPrimitive, {
    src,
    minZoom,
    maxZoom,
    disabled,
    label,
    shape,
    preview,
    wheelNative: true,
    ...(aspect === undefined ? {} : { aspect }),
    ...(zoom === undefined ? {} : { zoom }),
    ...(offsetX === undefined ? {} : { offsetX }),
    ...(offsetY === undefined ? {} : { offsetY }),
    ...(onChange === undefined ? {} : { onChange }),
    ...(onCropChange === undefined ? {} : { onCropChange }),
    measureViewport: imageCropperViewportSize,
    measureAnchor: imageCropperAnchor,
    captureViewport: imageCropperCaptureViewport,
    releaseViewport: imageCropperReleaseViewport,
  } as Partial<PrimitiveImageCropperOptions>);
  const api = handle.api;

  const viewportRef = useRef<HTMLElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const setViewport = useCallback((node: Element | null) => {
    viewportRef.current = node instanceof HTMLElement ? node : null;
  }, []);
  const setImage = useCallback((node: Element | null) => {
    imageRef.current = node instanceof HTMLImageElement ? node : null;
  }, []);

  // The two layout facts the attrs are computed from. Runs after every commit,
  // like the adapter's own option update; `measure` no-ops when nothing moved.
  useIsomorphicLayoutEffect(() => {
    const viewport = viewportRef.current;
    const image = imageRef.current;
    const rect = viewport?.getBoundingClientRect();
    api.measure(
      { width: rect?.width ?? 0, height: rect?.height ?? 0 },
      image === null
        ? undefined
        : { width: image.naturalWidth, height: image.naturalHeight },
    );
  });

  // The component's initial report, once. The legacy component reported from
  // its mount effect; a re-render is not a crop change.
  const reported = useRef(false);
  useEffect(() => {
    if (reported.current) return;
    reported.current = true;
    api.report();
  }, [api]);

  // React's delegated wheel listener is passive, so the crop viewport's zoom
  // needs its own non-passive listener.
  useIsomorphicLayoutEffect(() => {
    const node = viewportRef.current;
    if (node === null) return;
    const onWheel = (event: WheelEvent): void => api.wheel(event);
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [api]);

  const grid = usePart(handle as never, "grid");
  const grips: ReactNode[] = [];
  for (let index = 0; index < IMAGE_CROPPER_HANDLE_COUNT; index += 1) {
    grips.push(
      createElement(ImageCropperGripAt, {
        key: "grip:" + String(index),
        handle: handle as unknown as ImageCropperHandle,
        index,
      }),
    );
  }
  const crop = usePart(handle as never, "crop", {
    children: createElement(Fragment, null, grid, grips),
  });
  const image = usePart(handle as never, "image", { ref: setImage });
  const viewport = usePart(handle as never, "viewport", {
    ref: setViewport,
    children: createElement(Fragment, null, image, crop),
  });
  const zoomOut = usePart(handle as never, "zoom-out");
  const zoomSlider = usePart(handle as never, "zoom-slider", { onChange: noop });
  const zoomIn = usePart(handle as never, "zoom-in");
  const controls = usePart(handle as never, "controls", {
    children: createElement(Fragment, null, zoomOut, zoomSlider, zoomIn),
  });
  const previewPart = usePart(handle as never, "preview");

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, viewport, controls, previewPart),
    },
    render as never,
  ) as ReactElement;
}

export { ImageCropperGrid, ImageCropperHandle, ImageCropperPreview } from "./image-cropper-parts";
export type { ImageCropperRootProps } from "./image-cropper-parts";
