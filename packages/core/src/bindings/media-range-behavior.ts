// Shared DOM bindings for the media, viewport and range primitives (scroll
// area, resizable, image cropper, color picker, rating).
//
// Measurement (`ResizeObserver`), scroll channels, non-passive wheel listeners
// and `@bevelo/dom` pointer/pad probes run in slot `bind()` hooks, so every
// adapter shares them and headless SSR and Node unit tests stay DOM-free.
//
// @internal — shared across core primitive slots.

import {
  createScrollAreaChannel,
  imageCropperAnchor,
  imageCropperCaptureViewport,
  imageCropperReleaseViewport,
  imageCropperViewportSize,
  ratingStarFractionForPress,
  ratingStarIndexForInput,
  resizableGroupExtent,
  resizablePrepareDrag,
  resizableReleaseDrag,
  startPadSession,
} from "@bevelo/dom";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";
import type {
  PrimitiveColorPickerApi,
  PrimitiveColorPickerOptions,
  PrimitiveColorPickerPadPoint,
  PrimitiveColorPickerState,
} from "../primitives/color-picker";
import type {
  PrimitiveImageCropperApi,
  PrimitiveImageCropperOptions,
  PrimitiveImageCropperState,
} from "../primitives/image-cropper";
import type {
  PrimitiveRatingApi,
  PrimitiveRatingOptions,
  PrimitiveRatingState,
} from "../primitives/rating";
import type {
  PrimitiveResizableApi,
  PrimitiveResizableOptions,
  PrimitiveResizableState,
} from "../primitives/resizable";
import type { ResizableDirection } from "../primitives/resizable-logic";
import type {
  PrimitiveScrollAreaApi,
  PrimitiveScrollAreaState,
} from "../primitives/scroll-area";

// ---------------------------------------------------------------------------
// ScrollArea (channel attachment + track/thumb refs + ResizeObserver)
// ---------------------------------------------------------------------------

interface ScrollAreaDomController {
  viewport: HTMLElement | null;
  readonly tracks: { x: HTMLElement | null; y: HTMLElement | null };
  readonly thumbs: { x: HTMLElement | null; y: HTMLElement | null };
  readonly channel: ReturnType<typeof createScrollAreaChannel>;
}

const scrollAreaControllers = new WeakMap<object, ScrollAreaDomController>();

function scrollAreaControllerFor(api: PrimitiveScrollAreaApi): ScrollAreaDomController {
  let controller = scrollAreaControllers.get(api);
  if (controller === undefined) {
    const tracks = { x: null as HTMLElement | null, y: null as HTMLElement | null };
    const thumbs = { x: null as HTMLElement | null, y: null as HTMLElement | null };
    const state = { viewport: null as HTMLElement | null };
    const channel = createScrollAreaChannel({
      viewport: () => state.viewport,
      track: (axis) => tracks[axis],
      thumb: (axis) => thumbs[axis],
    });
    controller = {
      get viewport() {
        return state.viewport;
      },
      set viewport(node: HTMLElement | null) {
        state.viewport = node;
      },
      tracks,
      thumbs,
      channel,
    };
    scrollAreaControllers.set(api, controller);
  }
  return controller;
}

/** Binds viewport measurement (`ResizeObserver` + channel) on scroll-area `viewport`. */
export function bindScrollAreaViewport<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveScrollAreaState, PrimitiveScrollAreaApi>,
): () => void {
  const controller = scrollAreaControllerFor(ctx.api);
  const node = typeof HTMLElement === "function" && el instanceof HTMLElement ? el : null;
  controller.viewport = node;
  ctx.api.attach(controller.channel);
  if (node !== null) {
    ctx.api.sync();
  }
  let observer: ResizeObserver | null = null;
  if (node !== null && typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(() => {
      ctx.api.sync();
    });
    observer.observe(node);
  }
  return () => {
    observer?.disconnect();
    observer = null;
    if (controller.viewport === el) {
      controller.viewport = null;
    }
    ctx.api.attach(null);
  };
}

/** Registers an x/y scrollbar track element with the shared scroll channel. */
export function bindScrollAreaScrollbar<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveScrollAreaState, PrimitiveScrollAreaApi>,
): () => void {
  const controller = scrollAreaControllerFor(ctx.api);
  const axis = el.getAttribute("data-axis") === "x" ? "x" : "y";
  if (typeof HTMLElement === "function" && el instanceof HTMLElement) {
    controller.tracks[axis] = el;
  }
  return () => {
    if (controller.tracks[axis] === el) {
      controller.tracks[axis] = null;
    }
  };
}

/** Registers an x/y scrollbar thumb element with the shared scroll channel. */
export function bindScrollAreaThumb<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveScrollAreaState, PrimitiveScrollAreaApi>,
): () => void {
  const controller = scrollAreaControllerFor(ctx.api);
  const axis = el.getAttribute("data-axis") === "x" ? "x" : "y";
  if (typeof HTMLElement === "function" && el instanceof HTMLElement) {
    controller.thumbs[axis] = el;
  }
  return () => {
    if (controller.thumbs[axis] === el) {
      controller.thumbs[axis] = null;
    }
  };
}

// ---------------------------------------------------------------------------
// ImageCropper (ResizeObserver + initial measure/report + non-passive wheel)
// ---------------------------------------------------------------------------

interface ImageCropperDomController {
  viewport: HTMLElement | null;
  image: HTMLImageElement | null;
  reported: boolean;
  nativeWheel: boolean;
}

const imageCropperControllers = new WeakMap<object, ImageCropperDomController>();

function imageCropperControllerFor(api: PrimitiveImageCropperApi): ImageCropperDomController {
  let controller = imageCropperControllers.get(api);
  if (controller === undefined) {
    controller = { viewport: null, image: null, reported: false, nativeWheel: false };
    imageCropperControllers.set(api, controller);
  }
  return controller;
}

function measureCropperNow(
  api: PrimitiveImageCropperApi,
  controller: ImageCropperDomController,
): void {
  const rect = controller.viewport?.getBoundingClientRect();
  const image = controller.image;
  api.measure(
    { width: rect?.width ?? 0, height: rect?.height ?? 0 },
    image === null ? undefined : { width: image.naturalWidth, height: image.naturalHeight },
  );
}

/** True when `bindImageCropperViewport` already owns the native non-passive wheel listener. */
export function imageCropperHasNativeWheel(api: PrimitiveImageCropperApi): boolean {
  return imageCropperControllers.get(api)?.nativeWheel === true;
}

/** Measures viewport box or falls back to primitive option override. */
export function cropperViewportProbe(
  options: PrimitiveImageCropperOptions,
  input: unknown,
): { readonly width: number; readonly height: number } | undefined {
  return (options.measureViewport ?? imageCropperViewportSize)(input);
}

/** Measures zoom anchor or falls back to primitive option override. */
export function cropperAnchorProbe(
  options: PrimitiveImageCropperOptions,
  input: unknown,
  box: { readonly width: number; readonly height: number },
): { readonly x: number; readonly y: number } | undefined {
  return (options.measureAnchor ?? imageCropperAnchor)(input, box);
}

/** Captures viewport pointer via override or `@bevelo/dom` default. */
export function cropperCaptureProbe(
  options: PrimitiveImageCropperOptions,
  input: unknown,
): void {
  (options.captureViewport ?? imageCropperCaptureViewport)(input);
}

/** Releases viewport pointer capture via override or `@bevelo/dom` default. */
export function cropperReleaseProbe(
  options: PrimitiveImageCropperOptions,
  input: unknown,
): void {
  (options.releaseViewport ?? imageCropperReleaseViewport)(input);
}

/** Binds viewport measurement, `ResizeObserver`, initial crop report, and non-passive wheel zoom. */
export function bindImageCropperViewport<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveImageCropperState, PrimitiveImageCropperApi>,
): () => void {
  const controller = imageCropperControllerFor(ctx.api);
  const node = typeof HTMLElement === "function" && el instanceof HTMLElement ? el : null;
  controller.viewport = node;
  controller.nativeWheel = true;

  measureCropperNow(ctx.api, controller);
  if (!controller.reported) {
    controller.reported = true;
    ctx.api.report();
  }

  let observer: ResizeObserver | null = null;
  if (node !== null && typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(() => {
      measureCropperNow(ctx.api, controller);
    });
    observer.observe(node);
  }

  const onWheel = (event: WheelEvent): void => {
    ctx.api.wheel(event);
  };
  el.addEventListener("wheel", onWheel as EventListener, { passive: false });

  return () => {
    observer?.disconnect();
    observer = null;
    el.removeEventListener("wheel", onWheel as EventListener);
    controller.nativeWheel = false;
    if (controller.viewport === el) {
      controller.viewport = null;
    }
  };
}

/** Binds image natural dimension reads (including async `load`) for `ImageCropper`. */
export function bindImageCropperImage<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveImageCropperState, PrimitiveImageCropperApi>,
): () => void {
  const controller = imageCropperControllerFor(ctx.api);
  const img = typeof HTMLImageElement === "function" && el instanceof HTMLImageElement ? el : null;
  controller.image = img;
  measureCropperNow(ctx.api, controller);

  const onLoad = (): void => {
    measureCropperNow(ctx.api, controller);
  };
  el.addEventListener("load", onLoad);

  return () => {
    el.removeEventListener("load", onLoad);
    if (controller.image === el) {
      controller.image = null;
    }
  };
}

// ---------------------------------------------------------------------------
// Rating (`@bevelo/dom` star index + fraction fallbacks)
// ---------------------------------------------------------------------------

/** Resolves the star index from pointer/key input using option probe or DOM default. */
export function ratingStarIndexProbe(
  options: PrimitiveRatingOptions,
  input: unknown,
): number | undefined {
  return (options.starIndexForInput ?? ratingStarIndexForInput)(input);
}

/** Resolves press fraction inside a star using option probe or DOM default. */
export function ratingStarFractionProbe(
  options: PrimitiveRatingOptions,
  input: unknown,
  index: number,
): number | undefined {
  return (options.starFractionForPress ?? ratingStarFractionForPress)(input, index);
}

/** No-op mount hook identifying DOM binding ownership on rating `root`. */
export function bindRatingRoot<Options extends PrimitiveOptions>(
  _el: Element,
  _ctx: PrimitiveBoundContext<Options, PrimitiveRatingState, PrimitiveRatingApi>,
): void {}

// ---------------------------------------------------------------------------
// Resizable (`@bevelo/dom` measurement + capture fallbacks)
// ---------------------------------------------------------------------------

/** Measures group extent via explicit option override or `@bevelo/dom` default. */
export function resizableMeasureGroupProbe(
  options: PrimitiveResizableOptions,
  input: unknown,
  direction: ResizableDirection,
): number {
  return (options.measureGroup ?? resizableGroupExtent)(input, direction);
}

/** Prepares separator drag via explicit option override or `@bevelo/dom` default. */
export function resizablePrepareDragProbe(
  options: PrimitiveResizableOptions,
  input: unknown,
): boolean {
  return (options.prepareDrag ?? resizablePrepareDrag)(input);
}

/** Releases separator drag capture via explicit option override or `@bevelo/dom` default. */
export function resizableReleaseDragProbe(
  options: PrimitiveResizableOptions,
  input: unknown,
): void {
  (options.releaseDrag ?? resizableReleaseDrag)(input);
}

/** No-op mount hook marking DOM ownership on resizable `root`. */
export function bindResizableRoot<Options extends PrimitiveOptions>(
  _el: Element,
  _ctx: PrimitiveBoundContext<Options, PrimitiveResizableState, PrimitiveResizableApi>,
): void {}

// ---------------------------------------------------------------------------
// ColorPicker (`@bevelo/dom` pad session fallback)
// ---------------------------------------------------------------------------

/** Starts a color-picker pointer drag session via override or `@bevelo/dom` default. */
export function colorPickerPadSessionProbe(
  options: PrimitiveColorPickerOptions,
  input: unknown,
  selector: string,
  emit: (point: PrimitiveColorPickerPadPoint) => void,
): void {
  (options.startPadSession ?? startPadSession)(input, selector, emit);
}

/** No-op mount hook marking DOM ownership on color-picker interactive surfaces. */
export function bindColorPickerSurface<Options extends PrimitiveOptions>(
  _el: Element,
  _ctx: PrimitiveBoundContext<Options, PrimitiveColorPickerState, PrimitiveColorPickerApi>,
): void {}
