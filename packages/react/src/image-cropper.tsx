/**
 * @stable
 */
import { createContext, createElement, Fragment, useContext, useMemo } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { imageCropperBoxPrimitive, IMAGE_CROPPER_HANDLES } from "@bevelo/core/primitives/image-cropper-box";
import type {
  ImageCropperBox,
  ImageCropperBoxChangeDetails,
  ImageCropperHandlePosition,
  ImageCropperRect,
  PrimitiveImageCropperBoxApi,
  PrimitiveImageCropperBoxOptions,
  PrimitiveImageCropperBoxState,
} from "@bevelo/core/primitives/image-cropper-box";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, PartOptions } from "./headless";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "./primitive";

// The image cropper on the headless path.
//
// `imageCropperBoxPrimitive` owns the crop: one rectangle in the image's own
// pixels, the quarter turns and mirrors over it, the drags, the grips, the
// keyboard contract and every attribute. This file owns the elements and hands
// the primitive the two facts only layout knows -- the viewport's box and the
// image's natural size -- through the parts' bindings.
//
// Two shapes share the file:
//
// - Without children the whole component is the convenience form: the viewport
//   with the image, the crop window and its eight grips, then the zoom slider
//   and the turn and mirror buttons.
// - With `ImageCropper*` parts among its children it is the composition root:
//   an instance published to the parts below, so the host decides every
//   element and where it sits.

/** The crop a host reads: the rectangle, and how the image is turned. */
export type ImageCrop = ImageCropperBox;

/** What a change or a commit reports after the crop. */
export type ImageCropChangeDetails = ImageCropperBoxChangeDetails;

/** One corner or edge a grip can hold. */
export type ImageCropHandlePosition = ImageCropperHandlePosition;

export type ImageCropperApi = PrimitiveImageCropperBoxApi;

/** The root part's state, as a host's `render` reads it. */
interface ImageCropperRootState {
  readonly crop: ImageCropperBox;
  readonly zoom: number;
  readonly disabled: boolean;
  readonly loaded: boolean;
}

/** Props for `ImageCropper`. */
export type ImageCropperProps = {
  src?: string;
  /** Crop aspect ratio (width / height); left out, a gesture may make any shape. */
  aspect?: number | undefined;
  /** `box` drags the crop over the image; `frame` pans the image under it. */
  mode?: "box" | "frame" | undefined;
  /** The shape the crop is for: a rectangle, or the circle an avatar is cut from. */
  shape?: "rectangle" | "circle" | undefined;
  /** The largest the crop may be zoomed, as a multiple of the widest crop. */
  maxZoom?: number | undefined;
  /** The crop the cropper opens on; left out, four fifths of the widest. */
  defaultCrop?: ImageCropperRect | undefined;
  disabled?: boolean | undefined;
  /** Accessible name of the cropper. */
  label?: string | undefined;
  /** Reports the crop a gesture produced. */
  onChange?: ((crop: ImageCropperBox, details: ImageCropChangeDetails) => void) | undefined;
  /** Reports the crop once the gesture that changed it has ended. */
  onCommit?: ((crop: ImageCropperBox, details: ImageCropChangeDetails) => void) | undefined;
  children?: ReactNode;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  id?: string | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?:
    | RenderProp<PartElementProps<ImageCropperRootState>, ImageCropperRootState>
    | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`crop`, `setCrop`, `rotate`, ...) while mounted. */
  controller?: Controller<ImageCropperApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The props every part takes: the host's element props and its `render`. */
export type ImageCropperPartProps = PartHostProps<PrimitiveState>;

/** The handle a part reads, with the primitive's generics filled in. */
type ImageCropperHandle_ = HeadlessHandle<
  PrimitiveImageCropperBoxOptions,
  PrimitiveImageCropperBoxState,
  PrimitiveImageCropperBoxApi
>;

const ImageCropperHandleContext = createContext<ImageCropperHandle_ | null>(null);

/** A controller for an `ImageCropper`: its api, once the cropper is mounted. */
export function createImageCropperController(): Controller<ImageCropperApi> {
  return createController<ImageCropperApi>();
}

/** One grip, a component so its `usePart` hook is not called in a loop. */
function ImageCropperGripAt(props: {
  readonly handle: ImageCropperHandle_;
  readonly index: number;
}): ReactNode {
  return usePart(props.handle as never, "handle", {}, undefined, { index: props.index });
}

/** The options the primitive takes, from the props both shapes share. */
function cropperOptions(props: ImageCropperProps): Partial<PrimitiveImageCropperBoxOptions> {
  return {
    src: props.src ?? "",
    label: props.label ?? "",
    disabled: props.disabled === true,
    mode: props.mode ?? "box",
    shape: props.shape ?? "rectangle",
    ...(props.aspect === undefined ? {} : { aspect: props.aspect }),
    ...(props.maxZoom === undefined ? {} : { maxZoom: props.maxZoom }),
    ...(props.defaultCrop === undefined ? {} : { defaultCrop: props.defaultCrop }),
    ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
    ...(props.onCommit === undefined ? {} : { onCommit: props.onCommit }),
  };
}

/** The props that are the component's own, and never the root element's. */
function elementProps(props: ImageCropperProps): Record<string, unknown> {
  const {
    src: _src,
    aspect: _aspect,
    mode: _mode,
    shape: _shape,
    maxZoom: _maxZoom,
    defaultCrop: _defaultCrop,
    disabled: _disabled,
    label: _label,
    onChange: _onChange,
    onCommit: _onCommit,
    children: _children,
    className: _className,
    style: _style,
    render: _render,
    ref: _ref,
    controller: _controller,
    ...element
  } = props;
  return element as Record<string, unknown>;
}

export function ImageCropper(props: ImageCropperProps): ReactElement {
  const { children, className, style, render, ref, controller } = props;
  const handle = usePrimitive(imageCropperBoxPrimitive, cropperOptions(props));
  const api = handle.api;
  useControllerAttach(controller, api);
  const typed = handle as unknown as ImageCropperHandle_;
  const element = elementProps(props);

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // called conditionally, so the composed shape reads them and renders the
  // host's children instead.
  const composed = children !== undefined && children !== null && children !== false;
  const grips = useMemo(
    () =>
      IMAGE_CROPPER_HANDLES.map((position, index) =>
        createElement(ImageCropperGripAt, { key: position, handle: typed, index }),
      ),
    [typed],
  );
  const grid = usePart(typed as never, "grid");
  const image = usePart(typed as never, "image", { alt: "" });
  const selection = usePart(typed as never, "selection");
  const viewport = usePart(typed as never, "viewport", {
    children: createElement(Fragment, null, image, grid, selection, ...grips),
  });
  const zoom = usePart(typed as never, "zoom");
  const rotate = usePart(typed as never, "rotate", { children: "Rotate" });
  const flip = usePart(typed as never, "flip", { children: "Flip" });

  const root = usePart(
    typed as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: composed
        ? children
        : createElement(Fragment, null, viewport, zoom, rotate, flip),
    },
    render as never,
  ) as ReactElement;

  return createElement(ImageCropperHandleContext.Provider, { value: typed }, root);
}

ImageCropper.displayName = "ImageCropper";

/** The handle a part reads, or a message that says how to give it one. */
function useImageCropperHandle(part: string): ImageCropperHandle_ {
  const handle = useContext(ImageCropperHandleContext);
  if (handle === null) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <ImageCropper> (the composition root that creates the instance).",
    );
  }
  return handle;
}

/** One part, with the host's `render` channel routed to the adapter. */
function useImageCropperPart(
  name: string,
  handle: ImageCropperHandle_,
  props: ImageCropperPartProps,
  options?: PartOptions,
): ReactNode {
  const { render, children, ...rest } = props as Record<string, unknown>;
  return usePart(
    handle as never,
    name,
    children === undefined ? rest : { ...rest, children },
    render as never,
    options,
  );
}

/** The box the image is drawn in: its real size is what gestures measure against. */
export function ImageCropperViewport(props: ImageCropperPartProps): ReactNode {
  return useImageCropperPart("viewport", useImageCropperHandle("ImageCropperViewport"), props);
}

/** The picture itself, placed and turned by the crop. */
export function ImageCropperImage(props: ImageCropperPartProps): ReactNode {
  return useImageCropperPart("image", useImageCropperHandle("ImageCropperImage"), props);
}

/** The crop window: the slider a drag and the arrow keys move. */
export function ImageCropperSelection(props: ImageCropperPartProps): ReactNode {
  return useImageCropperPart("selection", useImageCropperHandle("ImageCropperSelection"), props);
}

/** The rule-of-thirds overlay, hidden from screen readers. */
export function ImageCropperGrid(props: ImageCropperPartProps): ReactNode {
  return useImageCropperPart("grid", useImageCropperHandle("ImageCropperGrid"), props);
}

/** One grip on a corner or an edge of the crop window. */
export function ImageCropperHandle(
  props: ImageCropperPartProps & { readonly position?: ImageCropperHandlePosition | undefined },
): ReactNode {
  const { position, ...rest } = props;
  const index = Math.max(0, IMAGE_CROPPER_HANDLES.indexOf(position ?? "nw"));
  return useImageCropperPart(
    "handle",
    useImageCropperHandle("ImageCropperHandle"),
    rest as ImageCropperPartProps,
    { index },
  );
}

/** The zoom slider, in multiples of the widest crop. */
export function ImageCropperZoom(props: ImageCropperPartProps): ReactNode {
  return useImageCropperPart("zoom", useImageCropperHandle("ImageCropperZoom"), props);
}

/** Turns the image a quarter clockwise, carrying the crop with it. */
export function ImageCropperRotate(props: ImageCropperPartProps): ReactNode {
  return useImageCropperPart("rotate", useImageCropperHandle("ImageCropperRotate"), props);
}

/** Mirrors the image left to right, carrying the crop with it. */
export function ImageCropperFlip(props: ImageCropperPartProps): ReactNode {
  return useImageCropperPart("flip", useImageCropperHandle("ImageCropperFlip"), props);
}
