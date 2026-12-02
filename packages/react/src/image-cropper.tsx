/**
 * @stable
 */
import { createContext, Fragment, createElement, useContext } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import * as ImageCropperParts from "./image-cropper-parts";
import { imageCropperPrimitive, IMAGE_CROPPER_HANDLE_COUNT } from "@bevelo/core/primitives/image-cropper";
import type { PrimitiveImageCropperOptions } from "@bevelo/core/primitives/image-cropper";
import type { CropChange } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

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
  /** Alias for `aspect`. */
  aspectRatio?: number | undefined;
  minWidth?: number | undefined;
  minHeight?: number | undefined;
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
  /** Interaction mode (`"crop"` or `"frame"`). */
  mode?: "crop" | "frame" | string | undefined;
  /** The shape the crop is for: a rectangle, or the circle an avatar is cut from. */
  shape?: "rect" | "circle";
  /** Draw the live preview of the crop under the controls. Defaults to true. */
  preview?: boolean;
  /** Controlled crop rectangle. */
  crop?: CropChange | undefined;
  /** Reports every change with the crop the component would produce. */
  onChange?: (change: CropChange) => void;
  /** Older name for `onChange`; folded by the kernel, one call per change. */
  onCropChange?: (change: CropChange) => void;
  children?: ReactNode;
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

const ImageCropperCompoundContext = createContext<{
  readonly src: string;
  readonly shape: "rect" | "circle";
} | null>(null);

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
    aspectRatio,
    minWidth: _minWidth,
    minHeight: _minHeight,
    minZoom = 1,
    maxZoom = 4,
    zoom,
    offsetX,
    offsetY,
    disabled = false,
    label = "",
    mode: _mode,
    shape = "rect",
    preview = true,
    crop: _crop,
    onChange,
    onCropChange,
    children,
    render,
    ref,
    className,
    style,
    ...element
  } = props;

  const resolvedAspect = aspect ?? aspectRatio;

  const handle = usePrimitive(imageCropperPrimitive, {
    src,
    minZoom,
    maxZoom,
    disabled,
    label,
    shape,
    preview,
    ...(resolvedAspect === undefined ? {} : { aspect: resolvedAspect }),
    ...(zoom === undefined ? {} : { zoom }),
    ...(offsetX === undefined ? {} : { offsetX }),
    ...(offsetY === undefined ? {} : { offsetY }),
    ...(onChange === undefined ? {} : { onChange }),
    ...(onCropChange === undefined ? {} : { onCropChange }),
  } as Partial<PrimitiveImageCropperOptions>);

  if (children !== undefined) {
    return createElement(
      ImageCropperCompoundContext.Provider,
      { value: { src, shape } },
      usePart(
        handle as never,
        "root",
        {
          ...element,
          className,
          style,
          ref,
          children,
        },
        render as never,
      ) as ReactElement,
    );
  }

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
  const image = usePart(handle as never, "image");
  const viewport = usePart(handle as never, "viewport", {
    children: createElement(Fragment, null, image, crop),
  });
  const zoomOut = usePart(handle as never, "zoom-out", { children: "\u2212" });
  const zoomSlider = usePart(handle as never, "zoom-slider", { onChange: noop });
  const zoomIn = usePart(handle as never, "zoom-in", { children: "+" });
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

export type ImageCrop = CropChange;

export function ImageCropperViewport(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { "data-part": "viewport", ...props });
}
export function ImageCropperImage({ src, ...props }: ComponentPropsWithoutRef<"img">): ReactNode {
  const ctx = useContext(ImageCropperCompoundContext);
  return createElement("img", { "data-part": "image", src: src ?? (ctx?.src || undefined), ...props });
}
export function ImageCropperSelection(props: ComponentPropsWithoutRef<"div">): ReactNode {
  return createElement("div", { "data-part": "crop", ...props });
}
export function ImageCropperZoom(props: ComponentPropsWithoutRef<"input">): ReactNode {
  return createElement("input", { type: "range", "data-part": "zoom-slider", ...props });
}
export function ImageCropperRotate(props: Omit<ComponentPropsWithoutRef<"button">, "type">): ReactNode {
  return createElement("button", { type: "button", "data-part": "rotate", ...props });
}
export function ImageCropperFlip({
  axis: _axis,
  direction: _direction,
  ...props
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  readonly axis?: "horizontal" | "vertical" | undefined;
  readonly direction?: "horizontal" | "vertical" | string | undefined;
}): ReactNode {
  return createElement("button", { type: "button", "data-part": "flip", ...props });
}

export function ImageCropperGrid(
  props: ComponentPropsWithoutRef<"div"> & {
    readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  },
): ReactNode {
  const ctx = useContext(ImageCropperCompoundContext);
  if (ctx === null) {
    return ImageCropperParts.ImageCropperGrid(props as never);
  }
  const { render: _render, ...rest } = props;
  return createElement("div", {
    "data-part": "grid",
    "data-slot": "image-cropper-grid",
    "aria-hidden": "true",
    ...rest,
  });
}

export function ImageCropperHandle(
  props: ComponentPropsWithoutRef<"div"> & {
    readonly index?: number | undefined;
    readonly position?: string | undefined;
    readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  },
): ReactNode {
  const ctx = useContext(ImageCropperCompoundContext);
  if (ctx === null) {
    return ImageCropperParts.ImageCropperHandle(props as never);
  }
  const { index: _index, position, render: _render, ...rest } = props;
  return createElement("div", {
    "data-part": "handle",
    "data-slot": "image-cropper-handle",
    ...(position !== undefined ? { "data-position": position } : {}),
    ...rest,
  });
}

export { ImageCropperPreview } from "./image-cropper-parts";
export type { ImageCropperRootProps } from "./image-cropper-parts";
