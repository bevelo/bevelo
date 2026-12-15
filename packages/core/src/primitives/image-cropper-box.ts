// A cropper whose value is a rectangle of the image.
//
// The model is one rectangle in the image's own pixels, plus the quarter turns
// and mirrors applied to the image, and nothing else: every gesture, key and
// control writes that rectangle, and every attribute is derived from it. The
// cover-fit cropper next door (./image-cropper) carries a zoom and a pan
// instead, which cannot say "the crop is 240 by 240 pixels at 80, 30" without
// the viewport's size; this one can, which is what a host cropping a file
// needs.
//
// Two modes share the rectangle:
//
// - `box`: the rectangle is drawn over the image, dragged and resized there.
// - `frame`: the rectangle keeps its place on screen and the image moves under
//   it, so a drag pans the picture and the window stays put.
//
// Two facts only layout knows are handed in by the adapter: the viewport's box
// and the image's natural size. Everything else is arithmetic, so a crop is
// the same number in a browser and in a test with no layout at all.
//
// @stable

import {
  bindImageCropperBoxImage,
  bindImageCropperBoxViewport,
  cropBoxAnchorProbe,
  cropBoxDragProbe,
} from "../bindings/image-cropper-box-behavior";
import { createDetails, resolveSource } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { inputKeyStroke, inputPointer, preventInputDefault } from "../kernel/input";
import { clampNumber } from "../foundation/number";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

/** A rectangle of the image, in the image's own pixels. */
export interface ImageCropperRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The crop a host reads: the rectangle, and how the image is turned. */
export interface ImageCropperBox extends ImageCropperRect {
  /** Quarter turns clockwise. */
  readonly rotation: number;
  readonly flipX: boolean;
  readonly flipY: boolean;
}

/** Why the crop changed. */
export type ImageCropperBoxReason =
  | "image-load"
  | "drag"
  | "step-key"
  | "zoom-input"
  | "wheel"
  | "rotate-key"
  | "rotate-press"
  | "flip-press"
  | "reset"
  | "imperative";

/** What a change or a commit reports after the crop. */
export type ImageCropperBoxChangeDetails = ChangeDetails<ImageCropperBoxReason>;

interface Size {
  readonly width: number;
  readonly height: number;
}

/** The corners and edges a host can place a grip on, in tab order. */
export const IMAGE_CROPPER_HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

export type ImageCropperHandlePosition = (typeof IMAGE_CROPPER_HANDLES)[number];

/** What a screen reader calls each grip. */
const HANDLE_NAMES: Readonly<Record<ImageCropperHandlePosition, string>> = {
  nw: "Top left corner",
  n: "Top edge",
  ne: "Top right corner",
  e: "Right edge",
  se: "Bottom right corner",
  s: "Bottom edge",
  sw: "Bottom left corner",
  w: "Left edge",
};

/** Which edges each grip moves. */
const HANDLE_EDGES: Readonly<Record<ImageCropperHandlePosition, { readonly x: -1 | 0 | 1; readonly y: -1 | 0 | 1 }>> = {
  nw: { x: -1, y: -1 },
  n: { x: 0, y: -1 },
  ne: { x: 1, y: -1 },
  e: { x: 1, y: 0 },
  se: { x: 1, y: 1 },
  s: { x: 0, y: 1 },
  sw: { x: -1, y: 1 },
  w: { x: -1, y: 0 },
};

/** The smallest crop a gesture can leave, in image pixels. */
const MIN_CROP = 16;
/** How far one zoom press moves the scale. */
const ZOOM_STEP = 1.25;
/** How far one arrow press moves the crop, and ten times that with Shift. */
const STEP = 1;
const LARGE_STEP = 10;
/** How long after the last wheel notch the zoom counts as settled. */
const WHEEL_SETTLE_MS = 180;

export type PrimitiveImageCropperBoxOptions = {
  src?: string;
  /** Accessible name of the cropper. */
  label?: string;
  disabled?: boolean;
  /** `box` drags the crop over the image; `frame` pans the image under it. */
  mode?: "box" | "frame";
  /** The shape the crop is for: a rectangle, or the circle an avatar is cut from. */
  shape?: "rectangle" | "circle";
  /** Width over height; left out, a gesture may make any shape. */
  aspect?: number;
  /** The crop an uncontrolled cropper starts with, once the image has loaded. */
  defaultCrop?: ImageCropperRect;
  /** The largest the crop may be zoomed, as a multiple of the widest crop. */
  maxZoom?: number;
  /** Reports the crop a gesture produced. */
  onChange?: (crop: ImageCropperBox, details: ImageCropperBoxChangeDetails) => void;
  /** Reports the crop once the gesture that changed it has ended. */
  onCommit?: (crop: ImageCropperBox, details: ImageCropperBoxChangeDetails) => void;
  /** Adapter-owned measurement of the pointer's place inside the viewport. */
  measureAnchor?: (input: unknown) => { readonly x: number; readonly y: number } | undefined;
  /** Adapter-owned pointer drag session, reporting travel in viewport pixels. */
  startDrag?: (
    input: unknown,
    emit: (
      travel: { readonly dx: number; readonly dy: number },
      phase: "press" | "move" | "end" | "cancel",
    ) => void,
  ) => void;
};

export type PrimitiveImageCropperBoxState = {
  /** The crop, in the pixels of the image as it is turned. */
  crop: ImageCropperRect;
  /** Quarter turns clockwise. */
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  /** The image's natural size; zero until it has loaded. */
  natural: Size;
  /** The viewport's box, as the adapter measured it. */
  viewport: Size;
};

/** Where everything is drawn, in the viewport's own pixels. */
export interface ImageCropperBoxLayout {
  /** The scale the image is drawn at. */
  readonly scale: number;
  /** The turned image's box. */
  readonly image: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  };
  /** The crop's box. */
  readonly selection: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  };
}

export type PrimitiveImageCropperBoxApi = {
  /** The crop in effect. */
  crop(): ImageCropperBox;
  /** How far the crop is zoomed in, 1 being the widest crop at the ratio. */
  zoom(): number;
  /** Records the two layout facts the attributes are computed from. */
  measure(viewport: Size, natural?: Size): void;
  /** Writes a crop, clamped to the image and to the ratio. */
  setCrop(rect: ImageCropperRect, reason?: ImageCropperBoxReason, event?: unknown): void;
  /** Moves the crop by whole pixels. */
  moveBy(dx: number, dy: number, reason: ImageCropperBoxReason, event?: unknown): void;
  /** Moves one grip's edges by whole pixels. */
  resizeBy(
    handle: ImageCropperHandlePosition,
    dx: number,
    dy: number,
    reason: ImageCropperBoxReason,
    event?: unknown,
  ): void;
  /** Zooms to a multiple of the widest crop, about the crop's middle. */
  zoomTo(zoom: number, reason: ImageCropperBoxReason, event?: unknown): void;
  /** Multiplies the zoom, about the crop's middle. */
  zoomBy(factor: number, reason: ImageCropperBoxReason, event?: unknown): void;
  /** Turns the image a quarter clockwise, carrying the crop with it. */
  rotate(reason: ImageCropperBoxReason, event?: unknown): void;
  /** Mirrors the image left to right, carrying the crop with it. */
  flip(reason: ImageCropperBoxReason, event?: unknown): void;
  /** Feeds one pointer press that drags the crop, pans the image or resizes. */
  press(input: unknown, what: "crop" | "pan" | ImageCropperHandlePosition): void;
  /** Feeds one wheel notch. */
  wheel(input: unknown): void;
  /** Puts the crop back where the running gesture found it. */
  cancelGesture(): boolean;
  /** Where the image and the crop are drawn, in viewport pixels. */
  layout(): ImageCropperBoxLayout;
  /** Returns to the crop the cropper started with. */
  reset(): void;
};

const NO_SIZE: Size = { width: 0, height: 0 };
const NO_CROP: ImageCropperRect = { x: 0, y: 0, width: 0, height: 0 };
const NO_LAYOUT: ImageCropperBoxLayout = {
  scale: 0,
  image: { left: 0, top: 0, width: 0, height: 0 },
  selection: { left: 0, top: 0, width: 0, height: 0 },
};

/** The image's size as it is turned: a quarter turn swaps the sides. */
function orientedSize(natural: Size, rotation: number): Size {
  return rotation % 180 === 0 ? natural : { width: natural.height, height: natural.width };
}

/** The largest box of this ratio that fits, centred. */
function widestCrop(box: Size, aspect: number | undefined): ImageCropperRect {
  if (!(box.width > 0) || !(box.height > 0)) {
    return NO_CROP;
  }
  if (aspect === undefined || !(aspect > 0)) {
    return { x: 0, y: 0, width: box.width, height: box.height };
  }
  const wide = box.width / box.height > aspect;
  const width = wide ? box.height * aspect : box.width;
  const height = wide ? box.height : box.width / aspect;
  return {
    x: Math.round((box.width - width) / 2),
    y: Math.round((box.height - height) / 2),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/** The crop a cropper opens on: four fifths of the widest one, centred. */
function openingCrop(
  box: Size,
  aspect: number | undefined,
  mode: string | undefined,
): ImageCropperRect {
  const wide = widestCrop(box, aspect);
  if (mode === "frame") {
    return wide;
  }
  return {
    x: Math.round(wide.x + wide.width * 0.1),
    y: Math.round(wide.y + wide.height * 0.1),
    width: Math.round(wide.width * 0.8),
    height: Math.round(wide.height * 0.8),
  };
}

/** A crop inside the image, at the ratio, in whole pixels. */
function settleCrop(rect: ImageCropperRect, box: Size, aspect: number | undefined): ImageCropperRect {
  if (!(box.width > 0) || !(box.height > 0)) {
    return NO_CROP;
  }
  const widest = widestCrop(box, aspect);
  let width = clampNumber(Math.round(rect.width), Math.min(MIN_CROP, widest.width), widest.width);
  let height = clampNumber(
    Math.round(rect.height),
    Math.min(MIN_CROP, widest.height),
    widest.height,
  );
  if (aspect !== undefined && aspect > 0) {
    // One side leads and the other follows, so a rounded pair still reads as
    // the ratio the host asked for.
    height = Math.round(width / aspect);
    if (height > widest.height) {
      height = widest.height;
      width = Math.round(height * aspect);
    }
  }
  return {
    x: clampNumber(Math.round(rect.x), 0, box.width - width),
    y: clampNumber(Math.round(rect.y), 0, box.height - height),
    width,
    height,
  };
}

/**
 * A resized crop cut back to the image. A move keeps its size and stops at the
 * edge, which is what `settleCrop` does; a resize must not, or dragging one
 * grip past the picture would drag the opposite edge along with it.
 */
function clipCrop(rect: ImageCropperRect, box: Size): ImageCropperRect {
  const left = Math.max(0, rect.x);
  const top = Math.max(0, rect.y);
  return {
    x: left,
    y: top,
    width: Math.min(rect.x + rect.width, box.width) - left,
    height: Math.min(rect.y + rect.height, box.height) - top,
  };
}

function sameCrop(a: ImageCropperRect, b: ImageCropperRect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** How far the crop is zoomed in: 1 is the widest crop at the ratio. */
function zoomOfCrop(crop: ImageCropperRect, box: Size, aspect: number | undefined): number {
  const wide = widestCrop(box, aspect).width;
  return wide > 0 && crop.width > 0 ? wide / crop.width : 1;
}

/**
 * Where the image and the crop are drawn.
 *
 * In box mode the whole picture is contained in the viewport and the crop is
 * drawn over it. In frame mode the window keeps the place the widest crop
 * would have and the image is drawn at whatever scale puts the crop behind it,
 * so a pan moves the picture and never the window.
 */
function cropBoxLayout(
  state: PrimitiveImageCropperBoxState,
  options: PrimitiveImageCropperBoxOptions,
): ImageCropperBoxLayout {
  const box = orientedSize(state.natural, state.rotation);
  const view = state.viewport;
  if (!(box.width > 0) || !(box.height > 0) || !(view.width > 0) || !(view.height > 0)) {
    return NO_LAYOUT;
  }
  const fit = Math.min(view.width / box.width, view.height / box.height);
  const left = (view.width - box.width * fit) / 2;
  const top = (view.height - box.height * fit) / 2;
  if (options.mode !== "frame") {
    return {
      scale: fit,
      image: { left, top, width: box.width * fit, height: box.height * fit },
      selection: {
        left: left + state.crop.x * fit,
        top: top + state.crop.y * fit,
        width: state.crop.width * fit,
        height: state.crop.height * fit,
      },
    };
  }
  const wide = widestCrop(box, options.aspect);
  const selection = {
    left: left + wide.x * fit,
    top: top + wide.y * fit,
    width: wide.width * fit,
    height: wide.height * fit,
  };
  const scale = state.crop.width > 0 ? selection.width / state.crop.width : fit;
  return {
    scale,
    image: {
      left: selection.left - state.crop.x * scale,
      top: selection.top - state.crop.y * scale,
      width: box.width * scale,
      height: box.height * scale,
    },
    selection,
  };
}

/** How a crop reads aloud. */
function cropText(crop: ImageCropperRect): string {
  return `${String(crop.width)} by ${String(crop.height)} pixels, at ${String(crop.x)}, ${String(crop.y)}`;
}

export const imageCropperBoxPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveImageCropperBoxOptions,
  PrimitiveImageCropperBoxState,
  PrimitiveImageCropperBoxApi
>({
  name: "image-cropper-box",
  defaults: {
    src: "",
    label: "",
    disabled: false,
    mode: "box",
    shape: "rectangle",
    maxZoom: 10,
  },
  options: {
    src: "string",
    label: "string",
    disabled: "boolean",
    mode: "string",
    shape: "string",
    aspect: "number",
    defaultCrop: "value",
    maxZoom: "number",
    onChange: "callback",
    onCommit: "callback",
    measureAnchor: "callback",
    startDrag: "callback",
  },
  state: () => ({
    crop: NO_CROP,
    rotation: 0,
    flipX: false,
    flipY: false,
    natural: NO_SIZE,
    viewport: NO_SIZE,
  }),
  api: ({ get, set, options, emit }) => {
    /** The crop a running gesture started from, so Escape can put it back. */
    let gesture:
      | {
          readonly start: ImageCropperRect;
          readonly what: "crop" | "pan" | ImageCropperHandlePosition;
          moved: boolean;
          release: (() => void) | undefined;
        }
      | undefined;
    /** The crop the first wheel notch started from, settled after a pause. */
    let wheeling:
      | { readonly start: ImageCropperRect; timer: ReturnType<typeof setTimeout> | undefined }
      | undefined;

    const oriented = (rotation?: number): Size =>
      orientedSize(get().natural, rotation ?? get().rotation);

    const boxOf = (rect: ImageCropperRect): ImageCropperBox => ({
      ...rect,
      rotation: get().rotation,
      flipX: get().flipX,
      flipY: get().flipY,
    });

    /**
     * The one write path: settle the proposal, offer it, and keep it unless the
     * host cancels. Returns whether anything moved, which is what tells a
     * gesture there is something to commit.
     */
    const write = (
      rect: ImageCropperRect,
      reason: ImageCropperBoxReason,
      event: unknown,
      turn?: { readonly rotation?: number; readonly flipX?: boolean; readonly flipY?: boolean },
    ): boolean => {
      if (options().disabled === true) {
        return false;
      }
      const rotation = turn?.rotation ?? get().rotation;
      const settled = settleCrop(rect, oriented(rotation), options().aspect);
      if (sameCrop(settled, get().crop) && turn === undefined) {
        return false;
      }
      const details = createDetails<ImageCropperBoxReason>({
        reason,
        ...(event === undefined ? {} : { event }),
      });
      emit(
        "onChange",
        {
          ...settled,
          rotation,
          flipX: turn?.flipX ?? get().flipX,
          flipY: turn?.flipY ?? get().flipY,
        },
        details,
      );
      if (details.canceled) {
        return false;
      }
      set({
        crop: settled,
        ...(turn?.rotation === undefined ? {} : { rotation: turn.rotation }),
        ...(turn?.flipX === undefined ? {} : { flipX: turn.flipX }),
        ...(turn?.flipY === undefined ? {} : { flipY: turn.flipY }),
      });
      return true;
    };

    const settle = (reason: ImageCropperBoxReason, event: unknown): void => {
      emit("onCommit", boxOf(get().crop), {
        reason,
        ...(event === undefined ? {} : { event }),
        source: resolveSource(event),
        cancel: () => {},
        canceled: false,
      });
    };

    /** A change that is its own commit: a key, a press on a control. */
    const step = (
      rect: ImageCropperRect,
      reason: ImageCropperBoxReason,
      event?: unknown,
      turn?: Parameters<typeof write>[3],
    ): void => {
      if (write(rect, reason, event, turn)) {
        settle(reason, event);
      }
    };

    /** The crop at this zoom, keeping `hold` where it is inside the crop. */
    const cropAtZoom = (
      zoom: number,
      hold: { readonly x: number; readonly y: number } | undefined,
    ): ImageCropperRect => {
      const wide = widestCrop(oriented(), options().aspect);
      const wanted = clampNumber(zoom, 1, Math.max(1, options().maxZoom ?? 10));
      const width = wide.width / wanted;
      const height = wide.height / wanted;
      const current = get().crop;
      const anchor = hold ?? {
        x: current.x + current.width / 2,
        y: current.y + current.height / 2,
      };
      const shareX = current.width > 0 ? (anchor.x - current.x) / current.width : 0.5;
      const shareY = current.height > 0 ? (anchor.y - current.y) / current.height : 0.5;
      return { x: anchor.x - width * shareX, y: anchor.y - height * shareY, width, height };
    };

    /** The crop a grip's travel produces, at the ratio when there is one. */
    const resized = (
      start: ImageCropperRect,
      handle: ImageCropperHandlePosition,
      dx: number,
      dy: number,
    ): ImageCropperRect => {
      const edge = HANDLE_EDGES[handle];
      let left = start.x + (edge.x === -1 ? dx : 0);
      let right = start.x + start.width + (edge.x === 1 ? dx : 0);
      let top = start.y + (edge.y === -1 ? dy : 0);
      let bottom = start.y + start.height + (edge.y === 1 ? dy : 0);
      if (right < left) {
        [left, right] = [right, left];
      }
      if (bottom < top) {
        [top, bottom] = [bottom, top];
      }
      const box = oriented();
      const aspect = options().aspect;
      if (aspect === undefined || !(aspect > 0)) {
        return clipCrop({ x: left, y: top, width: right - left, height: bottom - top }, box);
      }
      // At a ratio one axis leads: the one the grip moves. The other grows from
      // the edge the grip left alone, or from the middle for a lone edge.
      const horizontal = edge.x !== 0;
      const width = horizontal ? right - left : (bottom - top) * aspect;
      const height = horizontal ? (right - left) / aspect : bottom - top;
      const x = edge.x === -1 ? right - width : left;
      const y =
        edge.y === -1
          ? bottom - height
          : edge.y === 1
            ? top
            : start.y + start.height / 2 - height / 2;
      return { x, y, width, height };
    };

    const endWheel = (): void => {
      const run = wheeling;
      wheeling = undefined;
      if (run === undefined) {
        return;
      }
      clearTimeout(run.timer);
      if (!sameCrop(run.start, get().crop)) {
        settle("wheel", undefined);
      }
    };

    const api: PrimitiveImageCropperBoxApi = {
      crop() {
        return boxOf(get().crop);
      },
      zoom() {
        return zoomOfCrop(get().crop, oriented(), options().aspect);
      },
      measure(viewport, natural) {
        const state = get();
        const box = {
          width: Number.isFinite(viewport.width) ? viewport.width : 0,
          height: Number.isFinite(viewport.height) ? viewport.height : 0,
        };
        const size = natural ?? state.natural;
        const newBox = box.width !== state.viewport.width || box.height !== state.viewport.height;
        const newImage = size.width !== state.natural.width || size.height !== state.natural.height;
        if (!newBox && !newImage) {
          return;
        }
        set({ viewport: box, ...(newImage ? { natural: size } : {}) });
        if (!newImage || !(size.width > 0) || !(size.height > 0)) {
          return;
        }
        // What a crop means depends on the image's size, so the first one waits
        // for it: the crop the host named, or four fifths of the widest.
        const turned = orientedSize(size, get().rotation);
        const named = options().defaultCrop;
        const settled = settleCrop(
          named ?? openingCrop(turned, options().aspect, options().mode),
          turned,
          options().aspect,
        );
        set({ crop: settled });
        // A crop the host named is not news. A crop the component worked out,
        // or had to cut back to the picture, is: that one it reports.
        if (named !== undefined && sameCrop(named, settled)) {
          return;
        }
        emit(
          "onChange",
          boxOf(settled),
          createDetails<ImageCropperBoxReason>({ reason: "image-load" }),
        );
        settle("image-load", undefined);
      },
      setCrop(rect, reason = "imperative", event) {
        step(rect, reason, event);
      },
      moveBy(dx, dy, reason, event) {
        const current = get().crop;
        step({ ...current, x: current.x + dx, y: current.y + dy }, reason, event);
      },
      resizeBy(handle, dx, dy, reason, event) {
        step(resized(get().crop, handle, dx, dy), reason, event);
      },
      zoomTo(zoom, reason, event) {
        step(cropAtZoom(zoom, undefined), reason, event);
      },
      zoomBy(factor, reason, event) {
        step(cropAtZoom(api.zoom() * factor, undefined), reason, event);
      },
      rotate(reason, event) {
        const state = get();
        const box = oriented();
        // A quarter turn clockwise sends (x, y) to (height - y - h, x), which
        // keeps the same pixels under the crop.
        step(
          {
            x: box.height - state.crop.y - state.crop.height,
            y: state.crop.x,
            width: state.crop.height,
            height: state.crop.width,
          },
          reason,
          event,
          { rotation: (state.rotation + 90) % 360 },
        );
      },
      flip(reason, event) {
        const state = get();
        step(
          { ...state.crop, x: oriented().width - state.crop.x - state.crop.width },
          reason,
          event,
          { flipX: !state.flipX },
        );
      },
      press(input, what) {
        if (options().disabled === true) {
          return;
        }
        const start = get().crop;
        const scale = cropBoxLayout(get(), options()).scale;
        if (!(scale > 0)) {
          return;
        }
        const running = {
          start,
          what,
          moved: false,
          release: undefined as (() => void) | undefined,
        };
        gesture = running;
        running.release = cropBoxDragProbe(options(), input, (travel, phase) => {
          if (gesture !== running) {
            return;
          }
          if (phase === "cancel") {
            api.cancelGesture();
            return;
          }
          const dx = travel.dx / scale;
          const dy = travel.dy / scale;
          if (phase === "move") {
            running.moved = true;
            if (what === "crop") {
              write({ ...start, x: start.x + dx, y: start.y + dy }, "drag", input);
            } else if (what === "pan") {
              // The window stays put, so the crop travels against the pointer.
              write({ ...start, x: start.x - dx, y: start.y - dy }, "drag", input);
            } else {
              write(resized(start, what, dx, dy), "drag", input);
            }
          }
          if (phase === "end") {
            gesture = undefined;
            if (running.moved && !sameCrop(start, get().crop)) {
              settle("drag", input);
            }
          }
        });
      },
      wheel(input) {
        const delta = (input as { deltaY?: unknown } | null)?.deltaY;
        if (options().disabled === true || typeof delta !== "number" || delta === 0) {
          return;
        }
        const layout = cropBoxLayout(get(), options());
        if (!(layout.scale > 0)) {
          return;
        }
        preventInputDefault(input);
        const place = cropBoxAnchorProbe(options(), input);
        const hold =
          place === undefined
            ? undefined
            : {
                x: (place.x - layout.image.left) / layout.scale,
                y: (place.y - layout.image.top) / layout.scale,
              };
        wheeling ??= { start: get().crop, timer: undefined };
        write(cropAtZoom(api.zoom() * (delta < 0 ? ZOOM_STEP : 1 / ZOOM_STEP), hold), "wheel", input);
        clearTimeout(wheeling.timer);
        wheeling.timer = setTimeout(endWheel, WHEEL_SETTLE_MS);
      },
      cancelGesture() {
        const running = gesture;
        if (running === undefined) {
          return false;
        }
        gesture = undefined;
        running.release?.();
        // An abandoned gesture never happened: the crop goes back and nothing
        // is committed, so a host told of every move hears where it ended.
        if (running.moved && !sameCrop(running.start, get().crop)) {
          set({ crop: running.start });
          emit(
            "onChange",
            boxOf(running.start),
            createDetails<ImageCropperBoxReason>({ reason: "reset" }),
          );
        }
        return true;
      },
      layout() {
        return cropBoxLayout(get(), options());
      },
      reset() {
        step(
          options().defaultCrop ?? openingCrop(oriented(), options().aspect, options().mode),
          "reset",
        );
      },
    };
    return api;
  },
  slots: (state, options) => {
    const disabled = options.disabled === true;
    const frame = options.mode === "frame";
    const loaded = state.natural.width > 0 && state.natural.height > 0;
    const label = (options.label ?? "") === "" ? "Image" : options.label;
    const box = orientedSize(state.natural, state.rotation);
    const crop = state.crop;
    const zoom = zoomOfCrop(crop, box, options.aspect);
    const text = cropText(crop);
    const layout = cropBoxLayout(state, options);
    const shape = options.shape === "circle" ? "circle" : "rectangle";

    /** The keys that act on the crop as a whole. */
    const cropKey = (event: Event, api: PrimitiveImageCropperBoxApi): void => {
      const stroke = inputKeyStroke(event);
      if (stroke === undefined || disabled) {
        return;
      }
      const far = stroke.shiftKey ? LARGE_STEP : STEP;
      const key = stroke.key;
      if (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown") {
        preventInputDefault(event);
        api.moveBy(
          key === "ArrowLeft" ? -far : key === "ArrowRight" ? far : 0,
          key === "ArrowUp" ? -far : key === "ArrowDown" ? far : 0,
          "step-key",
          event,
        );
        return;
      }
      if (key === "+" || key === "=") {
        preventInputDefault(event);
        api.zoomBy(ZOOM_STEP, "step-key", event);
        return;
      }
      if (key === "-" || key === "_") {
        preventInputDefault(event);
        api.zoomBy(1 / ZOOM_STEP, "step-key", event);
        return;
      }
      if (key === "r" || key === "R") {
        preventInputDefault(event);
        api.rotate("rotate-key", event);
        return;
      }
      if (key === "Escape" && api.cancelGesture()) {
        preventInputDefault(event);
      }
    };

    return {
      root: {
        tag: "div",
        role: "group",
        selects: (current, opts) => [
          current.crop,
          current.rotation,
          current.flipX,
          current.flipY,
          current.natural,
          opts.disabled === true,
          opts.label,
        ],
        state: () => ({
          crop: { ...crop, rotation: state.rotation, flipX: state.flipX, flipY: state.flipY },
          zoom,
          disabled,
          loaded,
        }),
        attrs: (): Record<string, AttrValue> => ({
          role: "group",
          "aria-label": label,
          "aria-busy": loaded ? undefined : "true",
          "aria-disabled": disabled ? "true" : undefined,
          "data-part": "root",
          "data-slot": "image-cropper",
          "data-mode": frame ? "frame" : "box",
          "data-shape": shape,
          "data-disabled": disabled ? "" : undefined,
        }),
      },
      viewport: {
        tag: "div",
        state: () => ({ loaded, disabled }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "viewport",
          "data-slot": "image-cropper-viewport",
          "data-viewport": "",
          style: "position: relative; overflow: hidden; touch-action: none;",
        }),
        bind: bindImageCropperBoxViewport,
        on: (_current, _opts, ctx) => ({
          pointerdown: (event) => {
            if (!frame || disabled || inputPointer(event) === undefined) {
              return;
            }
            ctx.api.press(event, "pan");
          },
        }),
      },
      image: {
        tag: "img",
        selects: (current, opts) => [
          current.crop,
          current.rotation,
          current.flipX,
          current.flipY,
          current.natural,
          current.viewport,
          opts.mode,
          opts.src,
        ],
        state: () => ({ src: options.src ?? "", loaded }),
        attrs: (): Record<string, AttrValue> => {
          const turn = state.rotation % 360;
          const mirrors = `${state.flipX ? " scaleX(-1)" : ""}${state.flipY ? " scaleY(-1)" : ""}`;
          const transform = `${mirrors}${turn === 0 ? "" : ` rotate(${String(turn)}deg)`}`.trim();
          // The element is laid out at the picture's own size and then turned
          // about its middle, so the turned box lands on the layout's box.
          const width = state.natural.width * layout.scale;
          const height = state.natural.height * layout.scale;
          return {
            // Omitted rather than empty: an empty `src` makes React warn and a
            // browser re-request the page.
            src: options.src === undefined || options.src === "" ? undefined : options.src,
            draggable: "false",
            "data-part": "image",
            "data-slot": "image-cropper-image",
            style:
              `position: absolute; left: ${String(layout.image.left + (layout.image.width - width) / 2)}px;` +
              ` top: ${String(layout.image.top + (layout.image.height - height) / 2)}px;` +
              ` width: ${String(width)}px; height: ${String(height)}px;` +
              (transform === "" ? "" : ` transform: ${transform};`),
          };
        },
        bind: bindImageCropperBoxImage,
      },
      selection: {
        tag: "div",
        role: "slider",
        selects: (current, opts) => [
          current.crop,
          current.natural,
          current.viewport,
          current.rotation,
          opts.disabled === true,
          opts.mode,
        ],
        state: () => ({ crop, zoom, disabled }),
        attrs: (): Record<string, AttrValue> => ({
          role: "slider",
          "aria-label": "Crop",
          "aria-valuemin": 0,
          "aria-valuemax": Math.max(0, box.width - crop.width),
          "aria-valuenow": crop.x,
          "aria-valuetext": text,
          "aria-disabled": disabled ? "true" : undefined,
          tabindex: disabled ? -1 : 0,
          "data-part": "selection",
          "data-slot": "image-cropper-selection",
          "data-shape": shape,
          style:
            `position: absolute; left: ${String(layout.selection.left)}px; top: ${String(layout.selection.top)}px;` +
            ` width: ${String(layout.selection.width)}px; height: ${String(layout.selection.height)}px;` +
            (frame ? " pointer-events: none;" : " touch-action: none;"),
        }),
        on: (_current, _opts, ctx) => ({
          pointerdown: (event) => {
            if (frame || disabled || inputPointer(event) === undefined) {
              return;
            }
            ctx.api.press(event, "crop");
          },
          keydown: (event) => {
            cropKey(event, ctx.api);
          },
        }),
      },
      grid: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          "data-part": "grid",
          "data-slot": "image-cropper-grid",
          style: "position: absolute; inset: 0; pointer-events: none;",
        }),
      },
      handle: {
        tag: "div",
        role: "slider",
        when: (_current, _opts, address) => (address.index ?? 0) < IMAGE_CROPPER_HANDLES.length,
        selects: (current, opts, address) => [
          address.index,
          current.crop,
          current.natural,
          current.viewport,
          opts.disabled === true,
          opts.mode,
        ],
        state: (_current, _opts, address) => {
          const position = IMAGE_CROPPER_HANDLES[address.index ?? 0] ?? "nw";
          return { position, label: HANDLE_NAMES[position], disabled };
        },
        attrs: (_current, _opts, address): Record<string, AttrValue> => {
          const position = IMAGE_CROPPER_HANDLES[address.index ?? 0] ?? "nw";
          const edge = HANDLE_EDGES[position];
          const spot = layout.selection;
          const across = edge.x === 1 ? 1 : edge.x === -1 ? 0 : 0.5;
          const down = edge.y === 1 ? 1 : edge.y === -1 ? 0 : 0.5;
          // A grip reads out the edge it moves: the one line for an edge grip,
          // and the vertical for a corner.
          const now =
            edge.x === 0
              ? crop.y + (edge.y === 1 ? crop.height : 0)
              : crop.x + (edge.x === 1 ? crop.width : 0);
          return {
            role: "slider",
            "aria-label": HANDLE_NAMES[position],
            "aria-valuemin": 0,
            "aria-valuemax": edge.x === 0 ? box.height : box.width,
            "aria-valuenow": now,
            "aria-valuetext": text,
            "aria-disabled": disabled ? "true" : undefined,
            tabindex: disabled ? -1 : 0,
            hidden: frame ? true : undefined,
            "data-part": "handle",
            "data-slot": "image-cropper-handle",
            "data-position": position,
            style:
              `position: absolute; left: ${String(spot.left + spot.width * across)}px;` +
              ` top: ${String(spot.top + spot.height * down)}px;` +
              " transform: translate(-50%, -50%); touch-action: none;",
          };
        },
        on: (_current, _opts, ctx, address) => {
          const position = IMAGE_CROPPER_HANDLES[address.index ?? 0] ?? "nw";
          const edge = HANDLE_EDGES[position];
          return {
            pointerdown: (event) => {
              if (frame || disabled || inputPointer(event) === undefined) {
                return;
              }
              ctx.api.press(event, position);
            },
            keydown: (event) => {
              const stroke = inputKeyStroke(event);
              if (stroke === undefined || disabled) {
                return;
              }
              const key = stroke.key;
              const far = stroke.shiftKey ? LARGE_STEP : STEP;
              const dx = key === "ArrowLeft" ? -far : key === "ArrowRight" ? far : 0;
              const dy = key === "ArrowUp" ? -far : key === "ArrowDown" ? far : 0;
              if (dx === 0 && dy === 0) {
                if (key === "Escape" && ctx.api.cancelGesture()) {
                  preventInputDefault(event);
                }
                return;
              }
              preventInputDefault(event);
              // A grip holds its own edges: an arrow across them does nothing,
              // rather than dragging the whole crop sideways.
              ctx.api.resizeBy(
                position,
                edge.x === 0 ? 0 : dx,
                edge.y === 0 ? 0 : dy,
                "step-key",
                event,
              );
            },
          };
        },
      },
      zoom: {
        tag: "input",
        selects: (current, opts) => [
          current.crop,
          current.natural,
          opts.disabled === true,
          opts.maxZoom,
        ],
        state: () => ({ zoom, disabled }),
        attrs: (): Record<string, AttrValue> => ({
          type: "range",
          min: 1,
          max: Math.max(1, options.maxZoom ?? 10),
          step: 0.01,
          value: Math.round(zoom * 100) / 100,
          "aria-label": "Zoom",
          "aria-valuetext": `${String(Math.round(zoom * 100))}%`,
          disabled: disabled ? true : undefined,
          "data-part": "zoom",
          "data-slot": "image-cropper-zoom",
        }),
        on: (_current, _opts, ctx) => ({
          input: (event) => {
            const raw = (event as { target?: { valueAsNumber?: unknown } } | null)?.target
              ?.valueAsNumber;
            if (typeof raw !== "number" || !Number.isFinite(raw)) {
              return;
            }
            ctx.api.zoomTo(raw, "zoom-input", event);
          },
        }),
      },
      rotate: {
        tag: "button",
        state: () => ({ rotation: state.rotation, disabled }),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          disabled: disabled ? true : undefined,
          "data-part": "rotate",
          "data-slot": "image-cropper-rotate",
        }),
        on: (_current, _opts, ctx) => ({
          click: (event) => {
            ctx.api.rotate("rotate-press", event);
          },
        }),
      },
      flip: {
        tag: "button",
        state: () => ({ flipX: state.flipX, flipY: state.flipY, disabled }),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          disabled: disabled ? true : undefined,
          "data-part": "flip",
          "data-slot": "image-cropper-flip",
        }),
        on: (_current, _opts, ctx) => ({
          click: (event) => {
            ctx.api.flip("flip-press", event);
          },
        }),
      },
    };
  },
  agent: {
    slot: ["root", "selection"],
    actions: {
      rotate: {},
      flip: {},
    },
  },
});
