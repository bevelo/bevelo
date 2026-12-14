// DOM bindings for the crop-rectangle cropper.
//
// The primitive is arithmetic over three facts only layout knows: the
// viewport's box, the image's natural size and the travel of a pointer
// gesture. This module is where those facts are read, so every adapter shares
// one implementation and the primitive itself stays usable with no DOM.
//
// @internal — shared across core primitive slots.

import { imageCropperViewportPoint, startDragSession } from "@bevelo/dom";
import type { DragTravel, PadPhase } from "@bevelo/dom";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";
import type {
  PrimitiveImageCropperBoxApi,
  PrimitiveImageCropperBoxOptions,
  PrimitiveImageCropperBoxState,
} from "../primitives/image-cropper-box";

type CropBoxBound<Options extends PrimitiveOptions> = PrimitiveBoundContext<
  Options,
  PrimitiveImageCropperBoxState,
  PrimitiveImageCropperBoxApi
>;

interface CropBoxDom {
  viewport: HTMLElement | null;
  image: HTMLImageElement | null;
}

const cropBoxElements = /* @__PURE__ */ new WeakMap<object, CropBoxDom>();

function elementsFor(api: PrimitiveImageCropperBoxApi): CropBoxDom {
  let found = cropBoxElements.get(api);
  if (found === undefined) {
    found = { viewport: null, image: null };
    cropBoxElements.set(api, found);
  }
  return found;
}

function measureNow(api: PrimitiveImageCropperBoxApi, dom: CropBoxDom): void {
  const rect = dom.viewport?.getBoundingClientRect();
  const image = dom.image;
  api.measure(
    { width: rect?.width ?? 0, height: rect?.height ?? 0 },
    image === null ? undefined : { width: image.naturalWidth, height: image.naturalHeight },
  );
}

/** The pointer's place in the viewport, from the option probe or the DOM. */
export function cropBoxAnchorProbe(
  options: PrimitiveImageCropperBoxOptions,
  input: unknown,
): { readonly x: number; readonly y: number } | undefined {
  return (options.measureAnchor ?? imageCropperViewportPoint)(input);
}

/** Starts a drag through the option probe or the DOM session. */
export function cropBoxDragProbe(
  options: PrimitiveImageCropperBoxOptions,
  input: unknown,
  emit: (travel: DragTravel, phase: PadPhase) => void,
): (() => void) | undefined {
  const start = options.startDrag;
  if (start !== undefined) {
    start(input, emit);
    return undefined;
  }
  return startDragSession(input, emit);
}

/** The viewport: its box, now and whenever it changes, and the wheel zoom. */
export function bindImageCropperBoxViewport<Options extends PrimitiveOptions>(
  el: Element,
  ctx: CropBoxBound<Options>,
): () => void {
  const dom = elementsFor(ctx.api);
  const node = typeof HTMLElement === "function" && el instanceof HTMLElement ? el : null;
  dom.viewport = node;
  measureNow(ctx.api, dom);

  let observer: ResizeObserver | null = null;
  if (node !== null && typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(() => {
      measureNow(ctx.api, dom);
    });
    observer.observe(node);
  }

  // React delegates wheel passively, so a part's own handler could not stop the
  // page scrolling while the crop zooms.
  const onWheel = (event: WheelEvent): void => {
    ctx.api.wheel(event);
  };
  el.addEventListener("wheel", onWheel as EventListener, { passive: false });

  return () => {
    observer?.disconnect();
    observer = null;
    el.removeEventListener("wheel", onWheel as EventListener);
    if (dom.viewport === el) {
      dom.viewport = null;
    }
  };
}

/** The image: its natural size, which arrives with the `load` event. */
export function bindImageCropperBoxImage<Options extends PrimitiveOptions>(
  el: Element,
  ctx: CropBoxBound<Options>,
): () => void {
  const dom = elementsFor(ctx.api);
  dom.image = typeof HTMLImageElement === "function" && el instanceof HTMLImageElement ? el : null;
  measureNow(ctx.api, dom);

  const onLoad = (): void => {
    measureNow(ctx.api, dom);
  };
  el.addEventListener("load", onLoad);

  return () => {
    el.removeEventListener("load", onLoad);
    if (dom.image === el) {
      dom.image = null;
    }
  };
}
