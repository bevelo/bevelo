// An image: a responsive picture with a frame, a load state and a fallback.
//
// This module is two surfaces with one name, and they belong together: the
// component a host renders, and the pure geometry the kit's <ImageCropper> is
// built from. The geometry is re-exported from @bevelo/core's foundation/image
// unchanged — it reads no DOM — and the component is core's imagePrimitive,
// placed by this adapter like every other one.
//
// The headless path: the primitive owns the load lifecycle, the frame's shape
// and the picture's attributes, including the `load`/`error` listeners it
// declares on the `<img>` part. React binds those listeners to the element it
// renders, which is the element-binding case: no ref, no effect, no escape
// hatch. `status` is the declared correction that wins; `onStatusChange` is the
// schema's own name.
//
// The `<img>` and the fallback are alternatives, so this wrapper renders both
// parts and lets the primitive's `when` pick one. The fallback's content is the
// host's node, or the alt text when the host gave none: a picture that failed
// still needs its alternative.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { imagePrimitive } from "@bevelo/core";
import type { ImageStatus } from "@bevelo/core";
import { createElement, Fragment } from "react";
import type { ReactNode } from "react";
import { hostChannelProps } from "./host-channels";
import type { HostChannels, RenderableProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";

/** Everything a host may pass beyond its own channels and `render`. */
interface ImageOwnProps {
  /** Image URL; an empty string means "there is no picture". */
  src?: string;
  /** The image's text alternative. */
  alt?: string;
  /** Intrinsic width in pixels; 0 means unknown. */
  width?: number;
  /** Intrinsic height in pixels; 0 means unknown. */
  height?: number;
  fit?: "cover" | "contain" | "fill";
  /** Whether the browser may defer the fetch. */
  loading?: boolean;
  srcset?: string;
  sizes?: string;
  /** The host's declared lifecycle state; a correction that wins. */
  status?: ImageStatus;
  onStatusChange?: (status: ImageStatus) => void;
  /** Painted instead of the picture when it fails; the alt text otherwise. */
  fallback?: ReactNode;
}

/** Props for `Image`. */
export type ImageProps = ImageOwnProps & HostChannels & RenderableProps;

/** Whether a host content prop is something to render (not "nothing given"). */
function present(value: ReactNode): boolean {
  return value !== undefined && value !== null && value !== false && value !== "";
}

export function Image(props: ImageProps): ReactNode {
  const {
    src,
    alt,
    width,
    height,
    fit,
    loading,
    srcset,
    sizes,
    status,
    onStatusChange,
    fallback,
  } = props;
  const handle = usePrimitive(imagePrimitive, {
    ...(src === undefined ? {} : { src }),
    ...(alt === undefined ? {} : { alt }),
    ...(width === undefined ? {} : { width }),
    ...(height === undefined ? {} : { height }),
    ...(fit === undefined ? {} : { fit }),
    ...(loading === undefined ? {} : { loading }),
    ...(srcset === undefined ? {} : { srcset }),
    ...(sizes === undefined ? {} : { sizes }),
    ...(status === undefined ? {} : { status }),
    ...(onStatusChange === undefined ? {} : { onStatusChange }),
  });

  const altText = alt ?? "";
  // The alternative is the root's name in the failed state, so the visible copy
  // would repeat it — but it is still better than an unlabelled empty box.
  const fallbackContent = present(fallback) ? fallback : altText === "" ? undefined : altText;
  const picture = usePart(handle as never, "image", {});
  const fallbackPart = usePart(handle as never, "fallback", { children: fallbackContent });

  return usePart(
    handle as never,
    "root",
    {
      ...hostChannelProps(props as unknown as Record<string, unknown>),
      children: createElement(Fragment, null, picture, fallbackPart),
    },
    props.render as never,
  );
}

// The pure half of ImageCropper, from @bevelo/core's foundation module. Nothing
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
} from "@bevelo/core/foundation/image";
export type { CropRect, Offset, Size } from "@bevelo/core/foundation/image";

/** Crops an HTMLImageElement, CanvasImageSource, or image URL/data-URI into a Blob. */
export async function cropImage(
  source:
    | string
    | (CanvasImageSource & { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number }),
  crop:
    | { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
    | { readonly crop: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } },
  options: {
    readonly type?: string;
    readonly quality?: number;
    readonly width?: number;
    readonly height?: number;
    readonly maxWidth?: number;
    readonly maxHeight?: number;
    readonly shape?: "rect" | "circle";
  } = {},
): Promise<Blob> {
  if (typeof document === "undefined") {
    return new Blob();
  }
  const rect = "crop" in crop ? crop.crop : crop;
  let imageSource:
    | (CanvasImageSource & { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number })
    | null = typeof source === "string" ? null : source;
  if (typeof source === "string") {
    imageSource = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new globalThis.Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = source;
    });
  }
  if (!imageSource) {
    return new Blob();
  }
  const srcW = imageSource.naturalWidth ?? Number(imageSource.width ?? 0);
  const srcH = imageSource.naturalHeight ?? Number(imageSource.height ?? 0);
  if (srcW <= 0 || srcH <= 0) {
    return new Blob();
  }
  const sx = Math.max(0, Math.round(rect.x * srcW));
  const sy = Math.max(0, Math.round(rect.y * srcH));
  const sw = Math.max(1, Math.round(rect.width * srcW));
  const sh = Math.max(1, Math.round(rect.height * srcH));
  let outW = options.width ?? (options.maxWidth !== undefined ? Math.min(sw, options.maxWidth) : sw);
  let outH = options.height ?? (options.maxHeight !== undefined ? Math.min(sh, options.maxHeight) : sh);
  if (options.width !== undefined && options.height === undefined) {
    outH = Math.max(1, Math.round((outW * sh) / sw));
  } else if (options.height !== undefined && options.width === undefined) {
    outW = Math.max(1, Math.round((outH * sw) / sh));
  }
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    return new Blob();
  }
  if (options.shape === "circle") {
    ctx.beginPath();
    ctx.arc(outW / 2, outH / 2, Math.min(outW, outH) / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
  }
  ctx.drawImage(imageSource, sx, sy, sw, sh, 0, 0, outW, outH);
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, options.type ?? "image/png", options.quality);
  });
  return blob ?? new Blob();
}

export {
  ImageFallback,
  ImageFrame,
} from "./image-parts";
export type { ImageRootProps } from "./image-parts";
