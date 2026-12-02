// An image: a responsive picture with a frame, a load state and a fallback.
//
// The Solid headless path: `@bevelo/core`'s imagePrimitive owns the load
// lifecycle, the frame's shape and the picture's attributes, including the
// `load`/`error` listeners it declares on the `<img>` part. Solid binds those
// listeners to the element it renders (`on:load` / `on:error`, so the raw Event
// arrives), which is the element-binding case: no ref, no effect, no escape
// hatch. `status` is the declared correction that wins; `onStatusChange` is the
// schema's own name.
//
// The `<img>` and the fallback are alternatives, so this wrapper renders both
// parts and lets the primitive's `when` pick one. The fallback's content is the
// host's node, or the alt text when the host gave none.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import type { JSX } from "solid-js";
import { imagePrimitive } from "@bevelo/core";
import type { ImageStatus } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";

/** The host's own channels: its class spellings, style and data-/aria- attributes. */
function channels(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const name of Object.keys(props)) {
    if (name === "class" || name === "className" || name === "style") {
      out[name] = props[name];
      continue;
    }
    if (name.startsWith("data-") || name.startsWith("aria-")) {
      out[name] = props[name];
    }
  }
  return out;
}

/** Props for `Image`. */
export interface ImageProps {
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
  fallback?: JSX.Element;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
}

/** Whether a host content prop is something to render (not "nothing given"). */
function present(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false && value !== "";
}

export function Image(props: ImageProps): JSX.Element {
  const handle = usePrimitive(
    imagePrimitive,
    () => ({
      ...(props.src === undefined ? {} : { src: props.src }),
      ...(props.alt === undefined ? {} : { alt: props.alt }),
      ...(props.width === undefined ? {} : { width: props.width }),
      ...(props.height === undefined ? {} : { height: props.height }),
      ...(props.fit === undefined ? {} : { fit: props.fit }),
      ...(props.loading === undefined ? {} : { loading: props.loading }),
      ...(props.srcset === undefined ? {} : { srcset: props.srcset }),
      ...(props.sizes === undefined ? {} : { sizes: props.sizes }),
      ...(props.status === undefined ? {} : { status: props.status }),
      ...(props.onStatusChange === undefined ? {} : { onStatusChange: props.onStatusChange }),
    }),
  );

  const defaults = imagePrimitive.defaults;
  const altText = (): string => props.alt ?? defaults.alt ?? "";
  // The alternative is the root's name in the failed state, so the visible copy
  // would repeat it — but it is still better than an unlabelled empty box.
  const fallbackContent = (): JSX.Element | string | undefined =>
    present(props.fallback) ? props.fallback : altText() === "" ? undefined : altText();

  const picture = usePart(handle, "image", {});
  const fallbackPart = usePart(handle, "fallback", () => ({ children: fallbackContent() }));

  return usePart(handle, "root", () => ({
    ...channels(props as unknown as Record<string, unknown>),
    children: (
      <>
        {picture}
        {fallbackPart}
      </>
    ),
  }));
}
