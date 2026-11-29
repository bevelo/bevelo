// An image: a responsive picture with a frame, a load state and a fallback.
//
// The lifecycle is a signal rather than a machine, for the same reason avatar's
// is: loading, loaded and error are things the browser said, not decisions this
// primitive makes. Error is terminal — a late load from the previous source must
// not bring the picture back — and a status the host declares is a correction
// that wins. The text alternative follows the state: a picture that failed still
// needs its alternative, so a failed frame's role becomes img, named by the alt,
// and the fallback (or the alt text) is painted where the picture would be. The
// rejected alternative was an empty frame: a named image containing nothing.
//
// The frame's shape is only written when both numbers are usable; a width
// without a height is an intrinsic size, not an aspect.
//
// The load and error listeners are the `<img>` part's own `on` map: the adapter
// binds them to the element it renders, which is the element-binding case this
// primitive exists to exercise. No listener needs a ref, an effect or a
// framework-specific escape hatch.
//
// The `<img>` and the fallback are alternative parts: exactly one of them exists
// at a time, decided by the status. The adapter renders the one it gets and puts
// the host's fallback content (or the alt text) inside it.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

export type PrimitiveImageStatus = "loading" | "loaded" | "error";

export type PrimitiveImageFit = "cover" | "contain" | "fill";

export type PrimitiveImageOptions = {
  /** Image URL; an empty string means "there is no picture". */
  src?: string;
  /** The image's text alternative. */
  alt?: string;
  /** Intrinsic width in pixels; 0 means unknown. */
  width?: number;
  /** Intrinsic height in pixels; 0 means unknown. */
  height?: number;
  fit?: PrimitiveImageFit;
  /** Whether the browser may defer the fetch. */
  loading?: boolean;
  srcset?: string;
  sizes?: string;
  /** The host's declared lifecycle state; a correction that wins. */
  status?: PrimitiveImageStatus;
  onStatusChange?: (status: PrimitiveImageStatus) => void;
};

export type PrimitiveImageState = {
  status: PrimitiveImageStatus;
  /**
   * The source the status was last computed for. Internal: the browser's
   * lifecycle is the state a render function needs, and these two only exist so
   * `sync` can tell a changed input from an unchanged one without a closure.
   */
  lastSrc: string;
  /** The declared status the last correction was applied for. Internal. */
  lastDeclared: PrimitiveImageStatus | undefined;
};

export type PrimitiveImageApi = {
  /** The picture loaded; a late load after an error is ignored. */
  loaded(): void;
  /** The picture failed; terminal. */
  failed(): void;
  readonly status: PrimitiveImageStatus;
};

function initialStatus(src: string, declared: PrimitiveImageStatus | undefined): PrimitiveImageStatus {
  return declared ?? (src === "" ? "error" : "loading");
}

function isFramed(options: PrimitiveImageOptions): boolean {
  const width = options.width ?? 0;
  const height = options.height ?? 0;
  return Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0;
}

function hasFailed(status: PrimitiveImageStatus, options: PrimitiveImageOptions): boolean {
  return status === "error" || (options.src ?? "") === "";
}

export const imagePrimitive = definePrimitive<
  PrimitiveImageOptions,
  PrimitiveImageState,
  PrimitiveImageApi
>({
  name: "image",
  defaults: {
    src: "",
    alt: "",
    width: 0,
    height: 0,
    fit: "cover",
    loading: true,
    srcset: "",
    sizes: "",
  },
  options: {
    src: "string",
    alt: "string",
    width: "number",
    height: "number",
    fit: "string",
    loading: "boolean",
    srcset: "string",
    sizes: "string",
    status: "string",
    onStatusChange: "callback",
  },
  state: (options) => ({
    status: initialStatus(options.src ?? "", options.status),
    lastSrc: options.src ?? "",
    lastDeclared: options.status,
  }),
  // The source is applied first and the declared status second, which is the
  // reverse of avatar's order and deliberate: a status that arrives together
  // with a new source describes the new source (a cached picture the host
  // already knows is loaded), so the declaration is the later word rather than
  // the earlier one.
  sync: (options, state) => {
    const src = options.src ?? "";
    const patch: Partial<PrimitiveImageState> = {};
    let status = state.status;
    let changed = false;
    if (src !== state.lastSrc) {
      patch.lastSrc = src;
      status = src === "" ? "error" : "loading";
      changed = true;
    }
    if (options.status !== state.lastDeclared) {
      patch.lastDeclared = options.status;
      status = initialStatus(src, options.status);
      changed = true;
    }
    if (!changed) {
      return undefined;
    }
    patch.status = status;
    return patch;
  },
  api: ({ get, set, emit }) => {
    const report = (next: PrimitiveImageStatus): void => {
      if (get().status === next) {
        return;
      }
      set({ status: next });
      emit("onStatusChange", next);
    };
    return {
      loaded() {
        // A load after an error is a race from the previous source, not
        // permission to come back: the primitive promised not to retry.
        if (get().status === "error") {
          return;
        }
        report("loaded");
      },
      failed() {
        report("error");
      },
      get status() {
        return get().status;
      },
    };
  },
  slots: (state, options) => {
    const src = options.src ?? "";
    const alt = options.alt ?? "";
    const fit = options.fit ?? "cover";
    const framed = isFramed(options);
    const failed = hasFailed(state.status, options);
    const shape = framed
      ? "aspect-ratio: " + String(options.width ?? 0) + " / " + String(options.height ?? 0)
      : undefined;
    const frame = {
      tag: "div",
      state: () => ({ status: state.status, failed }),
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": "image",
        "data-part": "frame",
        "data-state": state.status,
        "data-fit": fit,
        style: shape,
        // A failed picture still needs its alternative, and the root is its
        // name in that state; a successful picture names itself through the img.
        role: failed && alt !== "" ? "img" : undefined,
        "aria-label": failed && alt !== "" ? alt : undefined,
      }),
    };
    return {
      root: frame,
      // The generated composition surface's own name for the same element.
      frame,
      image: {
        tag: "img",
        when: () => !failed,
        state: () => ({ status: state.status }),
        attrs: (): Record<string, AttrValue> => ({
          src,
          // An empty alt makes the picture decorative; the wrapper then has no
          // name either, which is the point of a decorative image.
          alt,
          srcset: (options.srcset ?? "") === "" ? undefined : options.srcset,
          sizes: (options.sizes ?? "") === "" ? undefined : options.sizes,
          width: framed ? options.width : undefined,
          height: framed ? options.height : undefined,
          loading: options.loading === false ? "eager" : "lazy",
          decoding: "async",
          draggable: "false",
          "data-slot": "image-content",
          "data-part": "image",
          style: framed
            ? "display: block; width: 100%; height: 100%; object-fit: " + fit
            : "display: block; max-width: 100%; height: auto; object-fit: " + fit,
        }),
        on: (_current, _currentOptions, ctx) => ({
          load: () => ctx.api.loaded(),
          error: () => ctx.api.failed(),
        }),
      },
      fallback: {
        tag: "span",
        when: () => failed,
        state: () => ({ status: state.status }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "image-fallback",
          "data-part": "fallback",
          // The alternative is the root's name in this state, so the visible
          // copy would repeat it.
          "aria-hidden": "true",
        }),
      },
    };
  },
});
