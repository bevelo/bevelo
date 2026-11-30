// An image cropper on the headless kernel.
//
// The maths and the gesture are the legacy component's, ported rather than
// re-invented:
//
//   geometry   zoom and offsets -> the crop rectangle, and the clamp that keeps
//              the image covering the viewport. All of it is
//              foundation/image's; the primitive imports it so a host that
//              computes a crop without a cropper and the cropper itself can
//              never disagree.
//   gesture    @ui-kit/dnd's pointer sensor: a press is pending until the
//              pointer travels, and only then does it become a drag. The same
//              sensor the sortable list uses, so one gesture contract serves
//              both, and a click on the viewport stays a click.
//
// Two facts only layout knows are handed in by the adapter rather than measured
// here: the viewport's box and the image's natural size. The wrapper measures
// them after a commit (`api.measure`), and the pointer and wheel listeners
// measure the event's own viewport element, so a gesture is correct even in a
// test without layout. Everything the state means visually -- the image's
// transform, the crop rectangle's box, the preview's background -- is computed
// here from those two facts and the state.
//
// Parts: root, viewport, image, crop (the `role=slider` crop area), grid,
// handle (one per RESIZE_HANDLES position), controls, zoom-out, zoom-slider,
// zoom-in and preview. The grid, the eight grips and the preview are the parts
// the public composition surface publishes; the rest are the default chrome the
// wrapper places.
//
// The kernel parses controlled props strictly: `zoom`, `offsetX` and
// `offsetY` are latched as controlled the moment the host supplies one, a
// gesture reports the value it would have written and the host decides whether
// the image moves.
//
// `wheelNative` exists because React's delegated `wheel` listener is passive
// (React attaches wheel, touchmove and touchstart passively at its root), so a
// `preventDefault()` from a part's `on.wheel` cannot stop the page scrolling.
// The React wrapper sets it and attaches the listener natively; every other
// adapter leaves it off and uses the part listener.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { createPointerSensor, systemClock } from "@ui-kit/dnd";
import type {
 
 Point,
 PointerSensorEvent,
 PointerSensorState,
} from "@ui-kit/dnd";
import {
  bindImageCropperImage,
  bindImageCropperViewport,
  cropperAnchorProbe,
  cropperCaptureProbe,
  cropperReleaseProbe,
  cropperViewportProbe,
  imageCropperHasNativeWheel,
} from "../bindings/media-range-behavior";
import { inputKeyStroke, inputPointer, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import {
  RESIZE_HANDLES,
  mapPoint,
  transformAbout,
} from "../foundation/direct-manipulation";
import {
  clampOffset,
  clampZoom,
  computeCrop,
  scaleBy,
} from "../foundation/image";
import type { CropRect, Offset, Size } from "../foundation/image";
import type { CropChange } from "./image-cropper-logic";

export type PrimitiveImageCropperOptions = {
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
  /** Omit the wheel listener so the adapter can attach a non-passive one. */
  wheelNative?: boolean;
  /** Adapter-owned measurement of the viewport's layout box for one input. */
  measureViewport?: (input: unknown) => Size | undefined;
  /** Adapter-owned measurement of the pointer's position from the viewport's centre. */
  measureAnchor?: (input: unknown, box: Size) => Offset | undefined;
  /** Adapter-owned capture of the viewport for an active drag. */
  captureViewport?: (input: unknown) => void;
  /** Adapter-owned release of the viewport's capture. */
  releaseViewport?: (input: unknown) => void;
};

export type PrimitiveImageCropperState = {
  /** The uncontrolled model; a controlled prop wins on every read. */
  zoom: number;
  offsetX: number;
  offsetY: number;
  /** idle | pending | dragging, the pointer sensor's phases. */
  phase: "idle" | "pending" | "dragging";
  /** The viewport box, as measured by the adapter. */
  viewport: Size;
  /** The image's natural size, as measured by the adapter. */
  image: Size;
};

export type PrimitiveImageCropperApi = {
  /** The zoom in effect, controlled prop included, clamped to the range. */
  zoom(): number;
  /** The pan in effect, controlled prop included, clamped to the cover rule. */
  offset(): Offset;
  /** The crop the component would report right now. */
  crop(): CropRect;
  /** Records the two layout facts the attrs are computed from. */
  measure(viewport: Size, image?: Size): void;
  /** Emits the current crop through onChange. */
  report(): void;
  zoomTo(zoom: number): void;
  zoomBy(delta: number): void;
  reset(): void;
  /** Zooms by a delta about a pointer anchor, the wheel's path. */
  zoomByAt(delta: number, anchor: Offset | undefined, viewport?: Size): void;
  /** Feeds one pointer event to the sensor. */
  pointer(event: unknown, type: "down" | "move" | "up" | "cancel"): void;
  /** Feeds one wheel event: preventDefault, then zoom about the pointer. */
  wheel(event: unknown): void;
};

/** The number of grip parts the crop area publishes, one per corner/edge. */
export const IMAGE_CROPPER_HANDLE_COUNT = RESIZE_HANDLES.length;

/** How much one zoom press moves the scale. */
const ZOOM_STEP = 0.25;
/** One Shift press moves four steps, which crosses a 1x-4x range in a few keys. */
const ZOOM_LARGE_STEP = ZOOM_STEP * 4;

function rangeOf(options: PrimitiveImageCropperOptions): { readonly min: number; readonly max: number } {
  return { min: options.minZoom ?? 1, max: options.maxZoom ?? 4 };
}

function settleZoom(zoom: number, options: PrimitiveImageCropperOptions): number {
  const { min, max } = rangeOf(options);
  return clampZoom(zoom, min, max);
}

/** The zoom in effect, controlled prop included. */
function effectiveZoom(
  state: PrimitiveImageCropperState,
  options: PrimitiveImageCropperOptions,
): number {
  return settleZoom(options.zoom ?? state.zoom, options);
}

/** The pan in effect, controlled prop included, clamped to the cover rule. */
function effectiveOffset(
  state: PrimitiveImageCropperState,
  options: PrimitiveImageCropperOptions,
): Offset {
  return clampOffset(
    { x: options.offsetX ?? state.offsetX, y: options.offsetY ?? state.offsetY },
    state.viewport,
    effectiveZoom(state, options),
  );
}

function sameSize(a: Size, b: Size): boolean {
  return a.width === b.width && a.height === b.height;
}

export const imageCropperPrimitive = definePrimitive<
  PrimitiveImageCropperOptions,
  PrimitiveImageCropperState,
  PrimitiveImageCropperApi
>({
  name: "image-cropper",
  defaults: {
    src: "",
    minZoom: 1,
    maxZoom: 4,
    disabled: false,
    label: "",
    shape: "rect",
    preview: true,
    wheelNative: false,
  },
  options: {
    src: "string",
    aspect: "number",
    minZoom: "number",
    maxZoom: "number",
    zoom: "number",
    offsetX: "number",
    offsetY: "number",
    disabled: "boolean",
    label: "string",
    shape: "string",
    preview: "boolean",
    onChange: "callback",
    onCropChange: "callback",
    wheelNative: "boolean",
    measureViewport: "callback",
    measureAnchor: "callback",
    captureViewport: "callback",
    releaseViewport: "callback",
  },
  controlled: ["zoom", "offsetX", "offsetY"],
  aliasedAs: { onChange: ["onCropChange"] },
  state: (options) => ({
    zoom: settleZoom(options.zoom ?? 1, options),
    offsetX: options.offsetX ?? 0,
    offsetY: options.offsetY ?? 0,
    phase: "idle",
    viewport: { width: 0, height: 0 },
    image: { width: 0, height: 0 },
  }),
  sync: (options, state) => {
    // A veto while dragging ends the gesture; the image stays where it is.
    if (options.disabled === true && state.phase !== "idle") {
      return { phase: "idle" };
    }
    return undefined;
  },
  api: ({ get, set, options, emit }) => {
    let pointerState: PointerSensorState | undefined;
    const pointerSensor = createPointerSensor({ activationDistance: 0, clock: systemClock });

    const reportValue = (state: PrimitiveImageCropperState): CropChange => {
      const current = options();
      return {
        zoom: effectiveZoom(state, current),
        offsetX: effectiveOffset(state, current).x,
        offsetY: effectiveOffset(state, current).y,
        crop: computeCrop({ viewport: state.viewport, aspect: current.aspect }),
      };
    };

    const report = (): void => {
      emit("onChange", reportValue(get()));
    };

    /**
     * Writes a proposed zoom/pan, settling both against the range and the
     * viewport, and reports it.
     *
     * The proposal is read against the *effective* values: a controlled zoom
     * that the host did not update keeps the image where it is, so the pan a
     * gesture proposes is measured at the zoom the viewer actually sees.
     */
    const apply = (
      proposed: { readonly zoom?: number | undefined; readonly offsetX?: number | undefined; readonly offsetY?: number | undefined },
      viewport: Size | undefined,
    ): void => {
      const current = options();
      if (current.disabled === true) return;
      const state = get();
      const box = viewport ?? state.viewport;
      const currentZoom = effectiveZoom(state, current);
      const wanted = settleZoom(proposed.zoom ?? currentZoom, current);
      // A controlled zoom the host has not updated is the zoom the viewer sees;
      // the pan is settled against that, not against the refused proposal.
      const shown = current.zoom === undefined ? wanted : settleZoom(current.zoom, current);
      const base = effectiveOffset(state, current);
      const moved = {
        x: proposed.offsetX ?? base.x,
        y: proposed.offsetY ?? base.y,
      };
      const offsets = clampOffset(moved, box, shown);
      set({ zoom: wanted, offsetX: offsets.x, offsetY: offsets.y });
      // The report is the state the viewer will get, so a controlled field
      // reports the host's value rather than the one it refused.
      emit("onChange", {
        zoom: shown,
        offsetX: offsets.x,
        offsetY: offsets.y,
        crop: computeCrop({ viewport: box, aspect: current.aspect }),
      });
    };

    const zoomToAt = (
      zoom: number,
      anchor: Offset | undefined,
      viewport: Size | undefined,
    ): void => {
      const current = options();
      if (current.disabled === true) return;
      const state = get();
      const from = effectiveZoom(state, current);
      const to = settleZoom(zoom, current);
      const shown = current.zoom === undefined ? to : settleZoom(current.zoom, current);
      const scale = from > 0 ? shown / from : 1;
      if (anchor === undefined) {
        apply({ zoom: to }, viewport);
        return;
      }
      // The content under the pointer must not move: one composition about
      // that point, then the cover clamp.
      const base = effectiveOffset(state, current);
      const moved = mapPoint(transformAbout(anchor, { scale }), { x: base.x, y: base.y });
      apply({ zoom: to, offsetX: moved.x, offsetY: moved.y }, viewport);
    };

    const measureViewport = (box: Size): Size => {
      if (box.width === 0 && box.height === 0) {
        return get().viewport;
      }
      const state = get();
      if (!sameSize(state.viewport, box)) {
        set({ viewport: box });
      }
      return box;
    };

    const applyDelta = (by: Point, viewport: Size): void => {
      const state = get();
      const current = options();
      const base = effectiveOffset(state, current);
      apply({ offsetX: base.x + by.x, offsetY: base.y + by.y }, viewport);
    };

    const feed = (events: ReturnType<typeof pointerSensor>["emit"], viewport: Size): void => {
      for (const event of events ?? []) {
        if (event.type === "start") {
          set({ phase: "pending" });
        } else if (event.type === "activate") {
          set({ phase: "dragging" });
        } else if (event.type === "move") {
          applyDelta(event.by, viewport);
        } else if (event.type === "drop") {
          set({ phase: "idle" });
        } else if (event.type === "cancel") {
          set({ phase: "idle" });
        }
      }
    };

    const feedPointer = (event: PointerSensorEvent, viewport: Size): void => {
      const result = pointerSensor(pointerState, event);
      pointerState = result.state;
      feed(result.emit, viewport);
    };

    return {
      zoom() {
        return effectiveZoom(get(), options());
      },
      offset() {
        return effectiveOffset(get(), options());
      },
      crop() {
        return computeCrop({ viewport: get().viewport, aspect: options().aspect });
      },
      measure(viewport, image) {
        measureViewport(viewport);
        if (image !== undefined && !sameSize(get().image, image)) {
          set({ image });
        }
      },
      report,
      zoomTo(zoom) {
        zoomToAt(zoom, undefined, undefined);
      },
      zoomBy(delta) {
        zoomToAt(effectiveZoom(get(), options()) + delta, undefined, undefined);
      },
      reset() {
        const current = options();
        apply({ zoom: rangeOf(current).min, offsetX: 0, offsetY: 0 }, undefined);
      },
      zoomByAt(delta, anchor, viewport) {
        zoomToAt(effectiveZoom(get(), options()) + delta, anchor, viewport);
      },
      pointer(input, type) {
        const event = inputPointer(input);
        if (event === undefined) return;
        const current = options();
        if (current.disabled === true) {
          if (get().phase !== "idle") set({ phase: "idle" });
          return;
        }
        if (type === "down" && event.button !== 0) return;
        const measured = cropperViewportProbe(current, input);
        const viewport = measured === undefined ? get().viewport : measureViewport(measured);
        if (type === "down") preventInputDefault(input);
        const at = { x: event.clientX, y: event.clientY };
        feedPointer(
          type === "down"
            ? { type: "pointerdown", id: "crop", pointerId: event.pointerId, at }
            : type === "move"
              ? { type: "pointermove", pointerId: event.pointerId, at }
              : type === "up"
                ? { type: "pointerup", pointerId: event.pointerId, at }
                : { type: "pointercancel", pointerId: event.pointerId, at },
          viewport,
        );
        if (type === "move" && get().phase === "dragging") {
          preventInputDefault(input);
        }
      },
      wheel(input) {
        const current = options();
        if (current.disabled === true) return;
        const deltaY = (input as { deltaY?: unknown } | null)?.deltaY;
        if (typeof deltaY !== "number") return;
        preventInputDefault(input);
        const measured = cropperViewportProbe(current, input);
        const box = measured === undefined ? get().viewport : measureViewport(measured);
        const anchor = cropperAnchorProbe(current, input, box);
        zoomToAt(effectiveZoom(get(), current) + (deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP), anchor, box);
      },
    };
  },
  slots: (_state, options) => {
    const name = (): string => (options.label === "" ? "Image crop" : options.label ?? "Image crop");
    const disabled = (): boolean => options.disabled === true;
    const range = (): { readonly min: number; readonly max: number } => rangeOf(options);

    return {
      root: {
        tag: "div",
        selects: (current, opts) => [
          effectiveZoom(current, opts),
          effectiveOffset(current, opts).x,
          effectiveOffset(current, opts).y,
          current.phase,
          opts.disabled === true,
          current.viewport.width,
          current.viewport.height,
          opts.aspect,
        ],
        state: (current) => {
          const zoom = effectiveZoom(current, options);
          const offset = effectiveOffset(current, options);
          return {
            zoom,
            offsetX: offset.x,
            offsetY: offset.y,
            state: current.phase,
            disabled: disabled(),
            crop: computeCrop({ viewport: current.viewport, aspect: options.aspect }),
          };
        },
        attrs: (current): Record<string, AttrValue> => {
          const zoom = effectiveZoom(current, options);
          const offset = effectiveOffset(current, options);
          return {
            "data-slot": "image-cropper",
            "data-state": current.phase,
            "data-disabled": disabled() ? "" : undefined,
            "data-zoom": zoom,
            "data-offset-x": offset.x,
            "data-offset-y": offset.y,
          };
        },
      },
      viewport: {
        tag: "div",
        selects: (current) => [current.phase],
        state: (current) => ({ state: current.phase, dragging: current.phase === "dragging" }),
        attrs: (current): Record<string, AttrValue> => ({
          "data-viewport": "",
          "data-slot": "image-cropper-viewport",
          "data-dragging": current.phase === "dragging" ? "" : undefined,
          // Layout, not state: the crop rectangle is positioned against this
          // box, so it is the containing block.
          style: "overflow: hidden; position: relative;",
        }),
        bind: bindImageCropperViewport,
        on: (_current, currentOptions, ctx): Record<string, (event: unknown) => void> => {
          const listeners: Record<string, (event: unknown) => void> = {
            pointerdown: (event) => {
              ctx.api.pointer(event, "down");
              cropperCaptureProbe(currentOptions, event);
            },
            pointermove: (event) => {
              ctx.api.pointer(event, "move");
            },
            pointerup: (event) => {
              ctx.api.pointer(event, "up");
              cropperReleaseProbe(currentOptions, event);
            },
            pointercancel: (event) => {
              ctx.api.pointer(event, "cancel");
              cropperReleaseProbe(currentOptions, event);
            },
          };
          if (currentOptions.wheelNative !== true) {
            listeners["wheel"] = (event) => {
              if (!imageCropperHasNativeWheel(ctx.api)) {
                ctx.api.wheel(event);
              }
            };
          }
          return listeners;
        },
      },
      image: {
        tag: "img",
        role: "img",
        selects: (current, opts) => [
          effectiveZoom(current, opts),
          effectiveOffset(current, opts).x,
          effectiveOffset(current, opts).y,
          opts.src,
          opts.label,
        ],
        state: (current) => {
          const zoom = effectiveZoom(current, options);
          const offset = effectiveOffset(current, options);
          return { zoom, offsetX: offset.x, offsetY: offset.y };
        },
        attrs: (current): Record<string, AttrValue> => {
          const zoom = effectiveZoom(current, options);
          const offset = effectiveOffset(current, options);
          return {
            // Omitted rather than empty: an empty `src` makes React warn and a
            // browser re-request the page, and the component's default is "no
            // source chosen yet".
            src: options.src === undefined || options.src === "" ? undefined : options.src,
            // The image is the `img`, not the box around it: a role that makes
            // its children presentational cannot also contain the crop slider.
            role: "img",
            "aria-label": name(),
            alt: "",
            draggable: "false",
            "data-image": "",
            "data-slot": "image-cropper-image",
            style:
              "transform-origin: center center; transform: translate(" +
              String(offset.x) +
              "px, " +
              String(offset.y) +
              "px) scale(" +
              String(zoom) +
              ");",
          };
        },
        bind: bindImageCropperImage,
      },
      crop: {
        tag: "div",
        role: "slider",
        selects: (current, opts) => [
          effectiveZoom(current, opts),
          current.viewport.width,
          current.viewport.height,
          opts.aspect,
          opts.disabled === true,
          opts.label,
        ],
        state: (current) => {
          const zoom = effectiveZoom(current, options);
          return { zoom, crop: computeCrop({ viewport: current.viewport, aspect: options.aspect }) };
        },
        attrs: (current): Record<string, AttrValue> => {
          const zoom = effectiveZoom(current, options);
          const box = computeCrop({ viewport: current.viewport, aspect: options.aspect });
          return {
            role: "slider",
            tabindex: disabled() ? undefined : 0,
            // "area", not "crop area": the label already says what is being
            // cropped ("Profile photo area", not "Profile photo crop crop area").
            "aria-label": name() + " area",
            // What the control is, since its role (slider) reports "slider":
            // it is the crop area, moved and zoomed with keys.
            "aria-roledescription": "crop area",
            "aria-valuemin": range().min,
            "aria-valuemax": range().max,
            "aria-valuenow": zoom,
            "aria-valuetext": "Zoom " + String(zoom) + "x",
            "aria-disabled": disabled() ? "true" : undefined,
            "data-crop": "",
            "data-slot": "image-cropper-selection",
            style:
              "position: absolute; left: " +
              String(box.x) +
              "px; top: " +
              String(box.y) +
              "px; width: " +
              String(box.width) +
              "px; height: " +
              String(box.height) +
              "px;",
          };
        },
        on: (_current, _options, ctx): Record<string, (event: unknown) => void> => ({
          keydown: (event) => {
            if (disabled()) return;
            const stroke = inputKeyStroke(event);
            if (stroke === undefined) return;
            const step = stroke.shiftKey ? ZOOM_LARGE_STEP : ZOOM_STEP;
            let next = ctx.api.zoom();
            if (stroke.key === "ArrowUp" || stroke.key === "ArrowRight") {
              next += step;
            } else if (stroke.key === "ArrowDown" || stroke.key === "ArrowLeft") {
              next -= step;
            } else if (stroke.key === "Home") {
              next = range().min;
            } else if (stroke.key === "End") {
              next = range().max;
            } else {
              return;
            }
            preventInputDefault(event);
            ctx.api.zoomTo(next);
          },
        }),
      },
      grid: {
        tag: "span",
        state: (current) => ({ dragging: current.phase === "dragging" }),
        attrs: (current): Record<string, AttrValue> => ({
          "data-part": "grid",
          "data-slot": "image-cropper-grid",
          "aria-hidden": "true",
          "data-dragging": current.phase === "dragging" ? "" : undefined,
          style: "position: absolute; inset: 0; pointer-events: none;",
        }),
      },
      handle: {
        tag: "span",
        when: (_current, _options, address) => (address.index ?? 0) < RESIZE_HANDLES.length,
        state: (_current, _options, address) => ({ position: RESIZE_HANDLES[address.index ?? 0] }),
        attrs: (_current, _options, address): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          "data-part": "handle",
          "data-slot": "image-cropper-handle",
          "data-position": RESIZE_HANDLES[address.index ?? 0],
        }),
      },
      controls: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({ "data-controls": "" }),
      },
      "zoom-out": {
        tag: "button",
        state: (current) => {
          const zoom = effectiveZoom(current, options);
          return { zoom, blocked: zoom <= settleZoom(range().min, options) + 0.0001 };
        },
        attrs: (current): Record<string, AttrValue> => {
          const zoom = effectiveZoom(current, options);
          const blocked = zoom <= settleZoom(range().min, options) + 0.0001;
          return {
            type: "button",
            "aria-label": "Zoom out",
            "data-zoom": "out",
            disabled: disabled() || blocked ? true : undefined,
          };
        },
        on: (_current, _options, ctx): Record<string, (event: unknown) => void> => ({
          click: () => ctx.api.zoomBy(-ZOOM_STEP),
        }),
      },
      "zoom-slider": {
        tag: "input",
        state: (current) => ({ zoom: effectiveZoom(current, options), disabled: disabled() }),
        attrs: (current): Record<string, AttrValue> => ({
          type: "range",
          "aria-label": "Zoom",
          min: range().min,
          max: range().max,
          step: 0.05,
          value: effectiveZoom(current, options),
          disabled: disabled() ? true : undefined,
          "data-zoom-slider": "",
          "data-slot": "image-cropper-zoom",
        }),
        on: (_current, _options, ctx): Record<string, (event: unknown) => void> => ({
          input: (event) => {
            const target = (event as { target?: unknown } | null)?.target;
            const value = (target as { value?: unknown } | null)?.value;
            if (typeof value === "string") {
              ctx.api.zoomTo(Number(value));
            }
          },
        }),
      },
      "zoom-in": {
        tag: "button",
        state: (current) => {
          const zoom = effectiveZoom(current, options);
          return { zoom, blocked: zoom >= settleZoom(range().max, options) - 0.0001 };
        },
        attrs: (current): Record<string, AttrValue> => {
          const zoom = effectiveZoom(current, options);
          const blocked = zoom >= settleZoom(range().max, options) - 0.0001;
          return {
            type: "button",
            "aria-label": "Zoom in",
            "data-zoom": "in",
            disabled: disabled() || blocked ? true : undefined,
          };
        },
        on: (_current, _options, ctx): Record<string, (event: unknown) => void> => ({
          click: () => ctx.api.zoomBy(ZOOM_STEP),
        }),
      },
      preview: {
        tag: "div",
        role: "img",
        when: () => options.preview !== false,
        selects: (current, opts) => [
          opts.preview !== false,
          effectiveZoom(current, opts),
          effectiveOffset(current, opts).x,
          effectiveOffset(current, opts).y,
          current.viewport.width,
          current.viewport.height,
          current.image.width,
          current.image.height,
          opts.aspect,
          opts.shape,
          opts.src,
        ],
        state: (current) => {
          const zoom = effectiveZoom(current, options);
          const offset = effectiveOffset(current, options);
          const box = computeCrop({ viewport: current.viewport, aspect: options.aspect });
          return {
            zoom,
            offsetX: offset.x,
            offsetY: offset.y,
            crop: box,
            shape: options.shape === "circle" ? "circle" : "rect",
          };
        },
        attrs: (current): Record<string, AttrValue> => {
          const circle = options.shape === "circle";
          return {
            role: "img",
            "aria-label": circle ? name() + " avatar preview" : name() + " crop preview",
            "data-part": "preview",
            "data-shape": circle ? "circle" : "rect",
            ...(circle
              ? { "data-slot": "image-cropper-avatar" }
              : { "data-slot": "image-cropper-result" }),
            style: previewStyle(current, options),
          };
        },
      },
    };
  },
});

/**
 * How the crop looks right now, for the preview.
 *
 * The preview is the image drawn as a background, sized and offset so the only
 * part inside its box is the part inside the crop. That needs the image's
 * natural size and the viewport's measured size; in jsdom (or before layout)
 * there is nothing to measure and the preview keeps just the source.
 */
function previewStyle(
  state: PrimitiveImageCropperState,
  options: PrimitiveImageCropperOptions,
): string {
  const source = options.src ?? "";
  const parts = [
    source === "" ? undefined : `background-image: url("${source}")`,
    "background-repeat: no-repeat",
  ];
  const width = state.image.width;
  const height = state.image.height;
  const viewport = state.viewport;
  if (width <= 0 || height <= 0 || viewport.width <= 0 || viewport.height <= 0) {
    return parts.filter((part) => part !== undefined).join("; ") + ";";
  }
  const zoom = effectiveZoom(state, options);
  const offset = effectiveOffset(state, options);
  // object-fit: cover, then the zoom the user asked for.
  const cover = Math.max(viewport.width / width, viewport.height / height);
  const drawn = scaleBy(cover * zoom, { width, height });
  const box = computeCrop({ viewport, aspect: options.aspect });
  parts.push(`background-size: ${String(drawn.width)}px ${String(drawn.height)}px`);
  parts.push(
    `background-position: ${String((viewport.width - drawn.width) / 2 + offset.x - box.x)}px ${String(
      (viewport.height - drawn.height) / 2 + offset.y - box.y,
    )}px`,
  );
  if (box.width > 0 && box.height > 0) {
    parts.push(`aspect-ratio: ${String(box.width)} / ${String(box.height)}`);
  }
  return parts.filter((part) => part !== undefined).join("; ") + ";";
}
