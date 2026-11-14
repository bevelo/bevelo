// An image cropper: a viewport showing part of an image, a draggable image
// underneath, and a crop rectangle that reports where the crop lands.
//
// Two layers, deliberately separated, exactly like the slider:
//
//   the maths   zoom and offsets -> the crop rectangle, and the clamp that keeps
//               the image covering the viewport (no DOM, no state)
//   the machine idle | pending | dragging, with zoom and offsets in its context
//
// The gesture comes from @ui-kit/dnd's pointer sensor: a press is pending until
// the pointer travels, and only then does it become a drag. That is what lets a
// click on the viewport still be a click, and it is the same sensor the sortable
// list uses, so one gesture contract serves both.
//
// The image is assumed to cover the viewport at zoom 1 (a stylesheet does that
// with object-fit: cover), so the overflow at zoom Z is viewport * (Z - 1) and
// the offsets can only move by half of it. That is the clamp: panning can never
// reveal the empty page behind the photograph.

import type {
  CancelReason,
  DragEvent as DndDragEvent,
  Point,
  PointerSensorEvent,
  PointerSensorState,
} from "@ui-kit/dnd";
import { createPointerSensor, systemClock } from "@ui-kit/dnd";
import { defineComponent, prop } from "../component";

// ---------------------------------------------------------------------------
// Geometry (pure)
// ---------------------------------------------------------------------------

export interface ViewportSize {
  readonly width: number;
  readonly height: number;
}

export interface Offset {
  readonly x: number;
  readonly y: number;
}

/** The crop rectangle, in viewport pixels. */
export interface CropRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CropChange {
  readonly zoom: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly crop: CropRect;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Keeps a zoom inside the range the host allowed. */
export function clampZoom(zoom: number, min: number, max: number): number {
  if (!Number.isFinite(zoom)) {
    return min;
  }
  const lower = Math.min(min, max);
  const upper = Math.max(min, max);
  return Math.min(upper, Math.max(lower, zoom));
}

/**
 * How far the image may be panned on each axis before the viewport shows through.
 *
 * At zoom 1 the image exactly covers the viewport, so there is nowhere to go;
 * every extra unit of zoom adds one viewport's worth of image, half of which can
 * be revealed on each side.
 */
export function maxOffset(viewport: ViewportSize, zoom: number): Offset {
  const overflowX = Math.max(0, viewport.width * (zoom - 1));
  const overflowY = Math.max(0, viewport.height * (zoom - 1));
  return { x: overflowX / 2, y: overflowY / 2 };
}

/** Clamps an offset into what keeps the image covering the viewport. */
export function clampOffset(offset: Offset, viewport: ViewportSize, zoom: number): Offset {
  const limit = maxOffset(viewport, zoom);
  return {
    x: round2(Math.min(limit.x, Math.max(-limit.x, offset.x))),
    y: round2(Math.min(limit.y, Math.max(-limit.y, offset.y))),
  };
}

/**
 * The crop rectangle for a viewport and an optional aspect ratio.
 *
 * Without an aspect the crop is the whole viewport, because the viewport is
 * already the window the user framed. With one it is the largest rectangle of
 * that aspect that fits, centred: the constraint has to cost as little of the
 * visible image as possible, and the edges stay even on both sides.
 */
export function computeCrop(input: {
  readonly viewport: ViewportSize;
  readonly aspect?: number | undefined;
}): CropRect {
  const { width, height } = input.viewport;
  const aspect = input.aspect;
  if (aspect === undefined || !Number.isFinite(aspect) || aspect <= 0) {
    return { x: 0, y: 0, width, height };
  }
  const cropWidth = Math.min(width, height * aspect);
  const cropHeight = aspect === 0 ? height : cropWidth / aspect;
  return {
    x: round2((width - cropWidth) / 2),
    y: round2((height - cropHeight) / 2),
    width: round2(cropWidth),
    height: round2(cropHeight),
  };
}

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

export type ImageCropperStates = "idle" | "pending" | "dragging";

export interface ImageCropperEvents {
  start: { readonly id: string; readonly atTime: number };
  activate: undefined;
  /** Absolute values, already clamped against the measured viewport. */
  set: { readonly zoom?: number | undefined; readonly offsetX?: number | undefined; readonly offsetY?: number | undefined };
  end: undefined;
  cancel: { readonly reason: CancelReason };
  /** The host's controlled props arriving; undefined leaves a value alone. */
  sync: { readonly zoom?: number | undefined; readonly offsetX?: number | undefined; readonly offsetY?: number | undefined };
}

export interface ImageCropperContext {
  readonly zoom: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

/** How much one zoom press moves the scale. */
const ZOOM_STEP = 0.25;
/** One Shift press moves four steps, which crosses a 1x-4x range in a few keys. */
const ZOOM_LARGE_STEP = ZOOM_STEP * 4;

export const imageCropper = defineComponent({
  name: "image-cropper",
  props: {
    src: prop.text(""),
    /** Crop aspect ratio (width / height); undefined crops the whole viewport. */
    aspect: prop.data<number>(),
    minZoom: prop.number(1),
    maxZoom: prop.number(4),
    /** Controlled zoom. Left out, the cropper keeps its own. */
    zoom: prop.data<number>(),
    /** Controlled horizontal pan, in pixels, from the image's centre. */
    offsetX: prop.data<number>(),
    /** Controlled vertical pan, in pixels, from the image's centre. */
    offsetY: prop.data<number>(),
    disabled: prop.boolean(false),
    label: prop.text(""),
    onCropChange: prop.fn<(change: CropChange) => void>(),
  },
  setup({ props, scope, machine }) {
    let root: HTMLElement | undefined;
    let viewport: HTMLElement | undefined;
    let image: HTMLElement | undefined;
    let crop: HTMLElement | undefined;
    let zoomInput: HTMLInputElement | undefined;

    const settleZoom = (zoom: number): number =>
      clampZoom(zoom, props.peek().minZoom, props.peek().maxZoom);

    const m = machine<ImageCropperStates, ImageCropperContext, ImageCropperEvents>({
      initial: "idle",
      create: () => ({
        zoom: settleZoom(props.peek().zoom ?? 1),
        offsetX: props.peek().offsetX ?? 0,
        offsetY: props.peek().offsetY ?? 0,
      }),
      states: {
        idle: {
          on: {
            start: {
              guard: () => !props.peek().disabled,
              to: "pending",
            },
            set: {
              to: "idle",
              assign: (context, event) => ({
                zoom: settleZoom(event.zoom ?? context.zoom),
                offsetX: event.offsetX ?? context.offsetX,
                offsetY: event.offsetY ?? context.offsetY,
              }),
            },
            sync: {
              to: "idle",
              assign: (context, event) => ({
                zoom: settleZoom(event.zoom ?? context.zoom),
                offsetX: event.offsetX ?? context.offsetX,
                offsetY: event.offsetY ?? context.offsetY,
              }),
            },
          },
        },
        pending: {
          on: {
            activate: { guard: () => !props.peek().disabled, to: "dragging" },
            end: { to: "idle" },
            cancel: { to: "idle" },
            set: {
              to: "pending",
              assign: (context, event) => ({
                zoom: settleZoom(event.zoom ?? context.zoom),
                offsetX: event.offsetX ?? context.offsetX,
                offsetY: event.offsetY ?? context.offsetY,
              }),
            },
          },
        },
        dragging: {
          on: {
            set: {
              to: "dragging",
              assign: (context, event) => ({
                zoom: settleZoom(event.zoom ?? context.zoom),
                offsetX: event.offsetX ?? context.offsetX,
                offsetY: event.offsetY ?? context.offsetY,
              }),
            },
            end: { to: "idle" },
            cancel: { to: "idle" },
          },
        },
      },
    });

    const measure = (): ViewportSize => {
      if (!viewport) {
        return { width: 0, height: 0 };
      }
      const rect = viewport.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    };

    const current = (): ImageCropperContext => m.context();

    /** Clamps a proposed offset against the current zoom and the viewport. */
    const settleOffset = (offset: Offset, zoom: number): Offset =>
      clampOffset(offset, measure(), zoom);

    const zoomTo = (zoom: number): void => {
      if (props.peek().disabled) {
        return;
      }
      const next = settleZoom(zoom);
      const offsets = settleOffset({ x: current().offsetX, y: current().offsetY }, next);
      m.send("set", { zoom: next, offsetX: offsets.x, offsetY: offsets.y });
    };

    const zoomBy = (delta: number): void => {
      zoomTo(current().zoom + delta);
    };

    // ---------------------------------------------------------------------
    // Pointer drag through the dnd sensor.
    // ---------------------------------------------------------------------
    let pointerState: PointerSensorState | undefined;
    const pointerSensor = createPointerSensor({ activationDistance: 0, clock: systemClock });

    const applyDelta = (by: Point): void => {
      const context = current();
      const offsets = settleOffset(
        { x: context.offsetX + by.x, y: context.offsetY + by.y },
        context.zoom,
      );
      m.send("set", { offsetX: offsets.x, offsetY: offsets.y });
    };

    const feed = (events: readonly DndDragEvent[] | undefined): void => {
      for (const event of events ?? []) {
        if (event.type === "start") {
          m.send("start", { id: event.id, atTime: event.atTime });
        } else if (event.type === "activate") {
          m.send("activate", undefined);
        } else if (event.type === "move") {
          applyDelta(event.by);
        } else if (event.type === "drop") {
          m.send("end", undefined);
        } else if (event.type === "cancel") {
          m.send("cancel", { reason: event.reason });
        }
      }
    };

    const feedPointer = (event: PointerSensorEvent): void => {
      const result = pointerSensor(pointerState, event);
      pointerState = result.state;
      feed(result.emit);
    };

    const pointOf = (event: PointerEvent): Point => ({ x: event.clientX, y: event.clientY });

    const onPointerDown = (event: PointerEvent): void => {
      if (props.peek().disabled || event.button !== 0) {
        return;
      }
      event.preventDefault();
      feedPointer({
        type: "pointerdown",
        id: "crop",
        pointerId: event.pointerId,
        at: pointOf(event),
      });
      try {
        viewport?.setPointerCapture?.(event.pointerId);
      } catch {
        // A synthetic event has no pointer to capture.
      }
    };

    const onPointerMove = (event: PointerEvent): void => {
      if (props.peek().disabled) {
        return;
      }
      feedPointer({ type: "pointermove", pointerId: event.pointerId, at: pointOf(event) });
      if (m.state() === "dragging") {
        event.preventDefault();
      }
    };

    const releaseCapture = (pointerId: number): void => {
      try {
        viewport?.releasePointerCapture?.(pointerId);
      } catch {
        // Nothing captured.
      }
    };

    const onPointerUp = (event: PointerEvent): void => {
      feedPointer({ type: "pointerup", pointerId: event.pointerId, at: pointOf(event) });
      releaseCapture(event.pointerId);
    };

    const onPointerCancel = (event: PointerEvent): void => {
      feedPointer({ type: "pointercancel", pointerId: event.pointerId, at: pointOf(event) });
      releaseCapture(event.pointerId);
    };

    const onWheel = (event: WheelEvent): void => {
      if (props.peek().disabled) {
        return;
      }
      event.preventDefault();
      zoomBy(event.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP);
    };

    // ---------------------------------------------------------------------
    // Controlled props -> machine.
    // ---------------------------------------------------------------------
    scope.effect(() => {
      const p = props();
      if (p.zoom === undefined && p.offsetX === undefined && p.offsetY === undefined) {
        return;
      }
      // Reads the machine's own context, not the mirrored signal: subscribing to
      // the context here would make this effect rerun on the transition it just
      // sent, which is an endless loop.
      const context = m.machine.context();
      // Offsets are clamped against the viewport the zoom is heading for, so a
      // controlled zoom change cannot leave the image off its own edge.
      const zoom = settleZoom(p.zoom ?? context.zoom);
      const offsets = settleOffset(
        { x: p.offsetX ?? context.offsetX, y: p.offsetY ?? context.offsetY },
        zoom,
      );
      m.send("sync", {
        zoom,
        offsetX: p.offsetX === undefined ? undefined : offsets.x,
        offsetY: p.offsetY === undefined ? undefined : offsets.y,
      });
    });

    // A veto while dragging ends the gesture; the image stays where it is.
    scope.effect(() => {
      const p = props();
      if (p.disabled && m.state() !== "idle") {
        m.send("cancel", { reason: "external" });
      }
    });

    const accessibleName = (): string => {
      const label = props.peek().label;
      return label === "" ? "Image crop" : label;
    };

    const viewportRef = (node: Element | null): void => {
      viewport = node instanceof HTMLElement ? node : undefined;
    };
    const imageRef = (node: Element | null): void => {
      image = node instanceof HTMLElement ? node : undefined;
    };
    const cropRef = (node: Element | null): void => {
      crop = node instanceof HTMLElement ? node : undefined;
    };
    const zoomInputRef = (node: Element | null): void => {
      zoomInput = node instanceof HTMLInputElement ? node : undefined;
    };

    return {
      api: {
        zoom(): number {
          return current().zoom;
        },
        offset(): Offset {
          return { x: current().offsetX, y: current().offsetY };
        },
        /** The crop the component would report right now. */
        crop(): CropRect {
          return computeCrop({ viewport: measure(), aspect: props.peek().aspect });
        },
        zoomTo,
        reset(): void {
          zoomTo(props.peek().minZoom);
          m.send("set", { offsetX: 0, offsetY: 0 });
        },
      },
      view() {
        const p = props();
        const context = current();
        const name = accessibleName();
        const disabled = p.disabled;
        const atMin = context.zoom <= settleZoom(p.minZoom) + 0.0001;
        const atMax = context.zoom >= settleZoom(p.maxZoom) - 0.0001;

        const control = (label: string, delta: number, blocked: boolean) => ({
          tag: "button",
          key: label,
          attrs: {
            type: "button",
            "aria-label": label,
            "data-zoom": delta > 0 ? "in" : "out",
            disabled: disabled || blocked ? true : undefined,
          },
          on: {
            click: () => {
              zoomBy(delta);
            },
          },
        });

        return {
          tag: "div",
          attrs: {
            "data-state": m.state(),
            "data-disabled": disabled ? "" : undefined,
            "data-zoom": context.zoom,
            "data-offset-x": context.offsetX,
            "data-offset-y": context.offsetY,
          },
          children: [
            {
              tag: "div",
              ref: viewportRef,
              attrs: {
                role: "img",
                "aria-label": name,
                "aria-disabled": disabled ? "true" : undefined,
                "data-viewport": "",
                "data-dragging": m.state() === "dragging" ? "" : undefined,
              },
              children: [
                {
                  tag: "img",
                  ref: imageRef,
                  attrs: {
                    src: p.src,
                    alt: "",
                    draggable: "false",
                    "data-image": "",
                  },
                },
                {
                  tag: "div",
                  ref: cropRef,
                  attrs: {
                    role: "slider",
                    tabindex: disabled ? undefined : 0,
                    "aria-label": `${name} crop area`,
                    "aria-valuemin": p.minZoom,
                    "aria-valuemax": p.maxZoom,
                    "aria-valuenow": context.zoom,
                    "aria-valuetext": `Zoom ${context.zoom}x`,
                    "aria-disabled": disabled ? "true" : undefined,
                    "data-crop": "",
                  },
                  on: {
                    keydown: (event) => {
                      if (!(event instanceof KeyboardEvent) || props.peek().disabled) {
                        return;
                      }
                      const step = event.shiftKey ? ZOOM_LARGE_STEP : ZOOM_STEP;
                      let next = current().zoom;
                      let handled = true;
                      if (event.key === "ArrowUp" || event.key === "ArrowRight") {
                        next += step;
                      } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
                        next -= step;
                      } else if (event.key === "Home") {
                        next = props.peek().minZoom;
                      } else if (event.key === "End") {
                        next = props.peek().maxZoom;
                      } else {
                        handled = false;
                      }
                      if (!handled) {
                        return;
                      }
                      event.preventDefault();
                      zoomTo(next);
                    },
                  },
                },
              ],
            },
            {
              tag: "div",
              attrs: { "data-controls": "" },
              children: [
                control("Zoom out", -ZOOM_STEP, atMin),
                {
                  tag: "input",
                  ref: zoomInputRef,
                  attrs: {
                    type: "range",
                    "aria-label": "Zoom",
                    min: p.minZoom,
                    max: p.maxZoom,
                    step: 0.05,
                    value: context.zoom,
                    disabled: disabled ? true : undefined,
                    "data-zoom-slider": "",
                  },
                  on: {
                    input: (event) => {
                      const target = event.target;
                      if (target instanceof HTMLInputElement) {
                        zoomTo(Number(target.value));
                      }
                    },
                  },
                },
                control("Zoom in", ZOOM_STEP, atMax),
              ],
            },
          ],
        };
      },
      mount(element) {
        root = element;
        if (viewport) {
          // Layout, not state: a render must never own these. Relative is what
          // makes the absolutely positioned crop rectangle measure against the
          // viewport instead of the page.
          viewport.style.overflow = "hidden";
          viewport.style.position = "relative";
          viewport.addEventListener("pointerdown", onPointerDown);
          viewport.addEventListener("pointermove", onPointerMove);
          viewport.addEventListener("pointerup", onPointerUp);
          viewport.addEventListener("pointercancel", onPointerCancel);
          viewport.addEventListener("wheel", onWheel, { passive: false });
        }
        if (image) {
          image.style.transformOrigin = "center center";
        }
        if (crop) {
          crop.style.position = "absolute";
        }

        // Writes what the state means visually: the pan/zoom of the image and the
        // box the crop covers. The view carries the same numbers as attributes
        // for a stylesheet that prefers them.
        scope.effect(() => {
          const context = current();
          const p = props();
          if (image) {
            image.style.transform = `translate(${context.offsetX}px, ${context.offsetY}px) scale(${context.zoom})`;
          }
          if (crop) {
            const box = computeCrop({ viewport: measure(), aspect: p.aspect });
            crop.style.left = `${box.x}px`;
            crop.style.top = `${box.y}px`;
            crop.style.width = `${box.width}px`;
            crop.style.height = `${box.height}px`;
          }
          if (zoomInput && Number(zoomInput.value) !== context.zoom) {
            // Writing the property (not the attribute) keeps the thumb in step
            // with a drag that the host did not control.
            zoomInput.value = String(context.zoom);
          }
        });

        // Reporting is a measurement, so it belongs in an effect that runs after
        // the render, not in the pure view.
        scope.effect(() => {
          const context = current();
          const p = props();
          p.onCropChange?.({
            zoom: context.zoom,
            offsetX: context.offsetX,
            offsetY: context.offsetY,
            crop: computeCrop({ viewport: measure(), aspect: p.aspect }),
          });
        });

        return () => {
          if (viewport) {
            viewport.removeEventListener("pointerdown", onPointerDown);
            viewport.removeEventListener("pointermove", onPointerMove);
            viewport.removeEventListener("pointerup", onPointerUp);
            viewport.removeEventListener("pointercancel", onPointerCancel);
            viewport.removeEventListener("wheel", onWheel);
          }
          root = undefined;
          viewport = undefined;
          image = undefined;
          crop = undefined;
          zoomInput = undefined;
        };
      },
    };
  },
});
