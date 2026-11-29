// An image: a responsive picture with a frame, a load state and a fallback.
//
// This module is two surfaces with one name, and they belong together: the
// component a host renders, and the pure geometry the kit's <ImageCropper> is
// built from. The geometry is re-exported from @ui-kit/core's foundation/image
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

import { imagePrimitive } from "@ui-kit/core";
import type { ImageStatus } from "@ui-kit/core";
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

// The pure half of ImageCropper, from @ui-kit/core's foundation module. Nothing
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
} from "@ui-kit/core/foundation/image";
export type { CropRect, Offset, Size } from "@ui-kit/core/foundation/image";

export {
  ImageFallback,
  ImageFrame,
} from "./image-parts";
export type { ImageRootProps } from "./image-parts";
