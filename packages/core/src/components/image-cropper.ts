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
//
// @stable — follows semver.

import type {
  CancelReason,
  DragEvent as DndDragEvent,
  Point,
  PointerSensorEvent,
  PointerSensorState,
} from "@ui-kit/dnd";
import { createPointerSensor, systemClock } from "@ui-kit/dnd";
import { defineComponent, prop } from "../component";
import { RESIZE_HANDLES, mapPoint, transformAbout } from "../foundation/direct-manipulation";
import {
  clampOffset,
  clampZoom,
  computeCrop,
  maxOffset,
  scaleBy,
} from "../foundation/image";
import type { CropRect, Offset, Size } from "../foundation/image";

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

// The geometry lives in the foundation (../foundation/image), where a host can
// compute a crop without a cropper. The names this component already published
// stay importable from here; CropChange is this component's report shape, not
// geometry.
export { clampOffset, clampZoom, computeCrop, maxOffset } from "../foundation/image";
export type { CropRect, Offset } from "../foundation/image";

/** The viewport the cropper measures. The foundation calls this a Size. */
export type ViewportSize = Size;

export interface CropChange {
  readonly zoom: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly crop: CropRect;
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
    /** The shape the crop is for: a rectangle, or the circle an avatar is cut
     * from. It decides which name the preview answers to as well as how the
     * selection is drawn, because a circular preview of a rectangular crop would
     * show pixels the avatar cuts away. */
    shape: prop.choice(["rect", "circle"], "rect"),
    /** Draws the live preview of the crop under the controls. On by default:
     * the cropper's whole job is the output, and a preview that updates with the
     * pan and zoom is what makes the gesture legible. */
    preview: prop.boolean(true),
    onChange: prop.fn<(change: CropChange) => void>().aliasedAs("onCropChange"),
  },
  setup({ props, scope, machine }) {
    let root: HTMLElement | undefined;
    let viewport: HTMLElement | undefined;
    let image: HTMLElement | undefined;
    let crop: HTMLElement | undefined;
    let zoomInput: HTMLInputElement | undefined;
    let preview: HTMLElement | undefined;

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

    /**
     * The point under the pointer, in viewport-centre coordinates, or undefined
     * when nothing has a layout (jsdom, or before the first paint): a zoom
     * without a measurable pivot stays the centred zoom it always was.
     */
    const anchorOf = (event: WheelEvent): Offset | undefined => {
      if (!viewport) {
        return undefined;
      }
      const rect = viewport.getBoundingClientRect();
      if (!(rect.width > 0) || !(rect.height > 0)) {
        return undefined;
      }
      return {
        x: event.clientX - rect.left - rect.width / 2,
        y: event.clientY - rect.top - rect.height / 2,
      };
    };

    /**
     * Zooms, keeping the image point under `anchor` where it is when there is
     * one.
     *
     * The pivot is the foundation's transformAbout: the content under the
     * pointer must not move, which is one composition about that point. Zooming
     * about the viewport centre instead throws the photograph away from the
     * cursor at 4x, and the pan the user then has to make is the bug this
     * avoids. The result is still clamped by the cover rule (clampOffset), so a
     * pivot can never reveal the page behind the image.
     */
    const zoomToAt = (zoom: number, anchor: Offset | undefined): void => {
      if (props.peek().disabled) {
        return;
      }
      const context = current();
      const next = settleZoom(zoom);
      const scale = context.zoom > 0 ? next / context.zoom : 1;
      const moved =
        anchor === undefined
          ? { x: context.offsetX, y: context.offsetY }
          : mapPoint(transformAbout(anchor, { scale }), {
              x: context.offsetX,
              y: context.offsetY,
            });
      const offsets = settleOffset(moved, next);
      m.send("set", { zoom: next, offsetX: offsets.x, offsetY: offsets.y });
    };

    const zoomTo = (zoom: number): void => {
      zoomToAt(zoom, undefined);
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
      // The wheel is the one zoom with a pointer to zoom around.
      zoomToAt(current().zoom + (event.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP), anchorOf(event));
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
    const previewRef = (node: Element | null): void => {
      preview = node instanceof HTMLElement ? node : undefined;
    };
    /**
     * How the crop looks right now, for the preview.
     *
     * The preview is the image drawn as a background, sized and offset so the
     * only part inside its box is the part inside the crop. That needs the
     * image's natural size and the viewport's measured size, so it is written
     * from the mount effect and not from the view: in jsdom (or before layout)
     * there is nothing to measure and the preview keeps just the source.
     */
    const paintPreview = (): void => {
      if (!preview || !(image instanceof HTMLImageElement)) {
        return;
      }
      const source = props.peek().src;
      preview.style.backgroundImage = source === "" ? "" : `url("${source}")`;
      preview.style.backgroundRepeat = "no-repeat";
      // The visible image is the source of the natural size too: it is the same
      // file the preview draws, already loaded or loading.
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      const viewportSize = measure();
      if (width <= 0 || height <= 0 || viewportSize.width <= 0 || viewportSize.height <= 0) {
        preview.style.backgroundSize = "";
        preview.style.backgroundPosition = "";
        return;
      }
      const context = current();
      // object-fit: cover, then the zoom the user asked for. The drawn size is
      // foundation/image's scaled size (scaleBy), not a multiplication here: it
      // is the same "size times a factor, rounded to a pixel" every image
      // consumer asks for, and a negative or broken factor answers empty there.
      const cover = Math.max(viewportSize.width / width, viewportSize.height / height);
      const drawn = scaleBy(cover * context.zoom, { width, height });
      const drawnWidth = drawn.width;
      const drawnHeight = drawn.height;
      // The image is centred in the viewport and panned by the offsets; the crop
      // box sits inside the viewport. What the preview shows is the box, so the
      // background moves by the crop's own top-left.
      const box = computeCrop({ viewport: viewportSize, aspect: props.peek().aspect });
      preview.style.backgroundSize = `${drawnWidth}px ${drawnHeight}px`;
      preview.style.backgroundPosition = `${(viewportSize.width - drawnWidth) / 2 + context.offsetX - box.x}px ${(viewportSize.height - drawnHeight) / 2 + context.offsetY - box.y}px`;
      if (box.width > 0 && box.height > 0) {
        preview.style.aspectRatio = `${box.width} / ${box.height}`;
      }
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
            "data-slot": "image-cropper",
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
                "data-viewport": "",
                "data-slot": "image-cropper-viewport",
                "data-dragging": m.state() === "dragging" ? "" : undefined,
              },
              children: [
                {
                  tag: "img",
                  ref: imageRef,
                  attrs: {
                    src: p.src,
                    // The image is the `img`, not the box around it: a role that
                    // makes its children presentational cannot also contain the
                    // crop slider, which is a separate widget.
                    role: "img",
                    "aria-label": name,
                    alt: "",
                    draggable: "false",
                    "data-image": "",
                    "data-slot": "image-cropper-image",
                  },
                },
                {
                  tag: "div",
                  ref: cropRef,
                  attrs: {
                    role: "slider",
                    tabindex: disabled ? undefined : 0,
                    // "area", not "crop area": the label already says what is
                    // being cropped ("Profile photo area", not "Profile photo
                    // crop crop area").
                    "aria-label": `${name} area`,
                    // What the control is, since its role (slider) reports
                    // "slider": it is the crop area, moved and zoomed with keys.
                    "aria-roledescription": "crop area",
                    "aria-valuemin": p.minZoom,
                    "aria-valuemax": p.maxZoom,
                    "aria-valuenow": context.zoom,
                    "aria-valuetext": `Zoom ${context.zoom}x`,
                    "aria-disabled": disabled ? "true" : undefined,
                    "data-crop": "",
                    "data-slot": "image-cropper-selection",
                  },
                  children: [
                    {
                      // The rule-of-thirds overlay. It is painted only while a
                      // drag is in progress (the stylesheet reads data-dragging),
                      // so it never fights the photograph when the user is just
                      // looking at the crop.
                      tag: "span",
                      attrs: {
                        "data-part": "grid",
                        "data-slot": "image-cropper-grid",
                        "aria-hidden": "true",
                        "data-dragging": m.state() === "dragging" ? "" : undefined,
                        style: "position: absolute; inset: 0; pointer-events: none;",
                      },
                    },
                    // The corner and edge grips. They are decoration on a crop
                    // box this component sizes from its aspect and the viewport,
                    // not drag targets: a fixed crop has nothing to resize, and
                    // the keyboard (arrows, Home/End) is what moves the frame of
                    // the image inside it. aria-hidden keeps eight wordless boxes
                    // out of the accessibility tree.
                    // The foundation's eight grips (foundation/direct-manipulation)
                    // rather than a second spelling of the compass points here.
                    ...RESIZE_HANDLES.map((position) => ({
                      tag: "span",
                      key: "handle-" + position,
                      attrs: {
                        "aria-hidden": "true",
                        "data-part": "handle",
                        "data-slot": "image-cropper-handle",
                        "data-position": position,
                      },
                    })),
                  ],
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
                    "data-slot": "image-cropper-zoom",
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
            ...(p.preview
              ? [
                  {
                    // The crop itself, drawn from the same file and the same pan
                    // and zoom: the preview is how a user sees what the gesture
                    // produced without pressing anything. It answers to the name
                    // of the shape it cuts (result for a rectangle, avatar for a
                    // circle), because a round cut of a square crop and a
                    // rectangular crop are two different outputs.
                    tag: "div",
                    ref: previewRef,
                    attrs: {
                      role: "img",
                      "aria-label":
                        p.shape === "circle" ? name + " avatar preview" : name + " crop preview",
                      "data-part": "preview",
                      "data-shape": p.shape,
                      ...(p.shape === "circle"
                        ? { "data-slot": "image-cropper-avatar" }
                        : { "data-slot": "image-cropper-result" }),
                    },
                  },
                ]
              : []),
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
          paintPreview();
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
          p.onChange?.({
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
          preview = undefined;
        };
      },
    };
  },
});