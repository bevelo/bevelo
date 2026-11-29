// The Vue adapter for `Carousel` on the headless path: the primitive owns the
// slide machine; the slide travel is an animation the adapter drives toward
// `index * 100` percent; autoplay is a scheduled tick. Vue owns the slides.
//
// @stable — follows semver.

import { defineComponent, h, watchPostEffect, onBeforeUnmount } from "vue";
import { animate, createScheduler, easeOutCubic } from "@ui-kit/motion";
import type { Scheduler } from "@ui-kit/motion";
import { scheduleWithTimeout } from "@ui-kit/core";
import type { Schedule } from "@ui-kit/core";
import { carouselPrimitive } from "@ui-kit/core/primitives/carousel";
import type { PrimitiveCarouselOptions } from "@ui-kit/core/primitives/carousel";
import { carouselCaptureRegion, carouselReleaseRegion, carouselViewportExtent, inputMovementStaysWithin } from "@ui-kit/dom";
import { usePrimitive, renderPart } from "./headless";

/** How long one slide takes to travel, in milliseconds. */
const SLIDE_MS = 300;

/** The user's motion preference, read on the client only. */
function prefersReducedMotionNow(): boolean {
  if (typeof globalThis.matchMedia !== "function") return false;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function chevron(direction: "previous" | "next"): unknown {
  return h("svg", {
    viewBox: "0 0 16 16",
    width: "16",
    height: "16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
    focusable: "false",
  }, [
    h("path", {
      d: direction === "previous" ? "M9.5 3.5 5 8l4.5 4.5" : "M6.5 3.5 11 8l-4.5 4.5",
    }),
  ]);
}

export const Carousel = defineComponent({
  name: "Carousel",
  inheritAttrs: false,
  props: {
    slideCount: { type: Number, default: 0 },
    index: { type: Number, required: false },
    defaultIndex: { type: Number, default: 0 },
    loop: { type: Boolean, default: false },
    orientation: { type: String, default: "horizontal" },
    swipe: { type: Boolean, default: true },
    label: { type: String, default: "Carousel" },
    autoplayMs: { type: Number, default: 0 },
    schedule: { type: Object, required: false },
    scheduler: { type: Object, required: false },
    reducedMotion: { type: Boolean, required: false, default: undefined },
    id: { type: String, required: false },
  },
  setup(props, { attrs, slots }) {
    const slideNodes = () => slots.default?.() ?? [];
    const handle = usePrimitive(carouselPrimitive, () => ({
      slideCount: props.slideCount,
      childCount: slideNodes().length,
      index: props.index,
      defaultIndex: props.defaultIndex,
      loop: props.loop,
      orientation: props.orientation,
      swipe: props.swipe,
      label: props.label,
      autoplayMs: props.autoplayMs,
      reducedMotion: props.reducedMotion ?? prefersReducedMotionNow(),
      onChange: attrs["onChange"],
      onIndexChange: attrs["onIndexChange"],
      measureViewport: carouselViewportExtent,
      captureRegion: carouselCaptureRegion,
      releaseRegion: carouselReleaseRegion,
      movementWithinRegion: (input: unknown) => inputMovementStaysWithin(input, '[data-part="region"]'),
    } as Partial<PrimitiveCarouselOptions>));
    const api = handle.api as {
      setPercent(percent: number): void;
      tick(): void;
    };

    const fallbackScheduler = createScheduler();
    const activeScheduler = (): Scheduler => (props.scheduler as Scheduler | undefined) ?? fallbackScheduler;

    // The slide travel: an animation toward `index * 100`, re-driven whenever
    // the index or the drag state changes; a drag owns the percent directly.
    interface CarouselState {
      index: number;
      count: number;
      percent: number;
      playing: boolean;
      controlPaused: boolean;
      dragging: boolean;
    }
    const state = (): CarouselState => handle.state as unknown as CarouselState;

    let percent = 0;
    let stopAnimation: (() => void) | null = null;
    watchPostEffect((onCleanup) => {
      void handle.revision.value;
      const now = state();
      if (now.dragging) {
        percent = now.percent;
        return;
      }
      const target = now.index * 100;
      if (percent === target) {
        return;
      }
      const from = percent;
      const animation = animate({
        from,
        to: target,
        easing: easeOutCubic,
        durationMs: SLIDE_MS,
        driver: {
          scheduler: activeScheduler(),
          reducedMotion: () => props.reducedMotion ?? prefersReducedMotionNow(),
        },
        onUpdate: (value: number) => {
          percent = value;
          api.setPercent(value);
        },
        onComplete: () => {
          percent = target;
          api.setPercent(target);
        },
      });
      stopAnimation = () => animation.stop();
      onCleanup(() => {
        animation.stop();
      });
    });
    onBeforeUnmount(() => {
      stopAnimation?.();
    });

    // Autoplay: one scheduled tick per interval while playing.
    watchPostEffect((onCleanup) => {
      void handle.revision.value;
      const now = state();
      if (!now.playing || now.count <= 1) {
        return;
      }
      const timer = ((props.schedule as Schedule | undefined) ?? scheduleWithTimeout)(() => api.tick(), props.autoplayMs);
      onCleanup(() => timer.cancel());
    });

    return () => {
      void handle.revision.value;
      const now = state();
      const slides = slideNodes();
      const slideParts: unknown[] = [];
      for (let position = 0; position < now.count; position += 1) {
        const content = slides[position];
        slideParts.push(
          renderPart(handle as never, "slide", { key: "slide:" + String(position) },
            content !== undefined ? [content as never] : undefined, { index: position }),
        );
      }
      const dotParts: unknown[] = [];
      for (let position = 0; position < now.count; position += 1) {
        dotParts.push(renderPart(handle as never, "dot", { key: "dot:" + String(position) }, undefined, { index: position }));
      }
      const track = renderPart(handle as never, "track", { key: "track" }, slideParts as never);
      const viewport = renderPart(handle as never, "viewport", { key: "viewport" }, [track]);
      const previous = renderPart(handle as never, "previous", { key: "previous" }, chevron("previous") as never);
      const next = renderPart(handle as never, "next", { key: "next" }, chevron("next") as never);
      const autoplay = renderPart(handle as never, "autoplay", { key: "autoplay" }, now.controlPaused ? "Play" : "Pause");
      const dots = renderPart(handle as never, "dots", { key: "dots" }, dotParts as never);
      const progress = renderPart(handle as never, "progress", { key: "progress" }, undefined);

      const host: Record<string, unknown> = { id: props.id };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onIndexChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        viewport, previous, next, autoplay, dots, progress,
      ] as never);
    };
  },
});

/** Props for `Carousel`. */
export type CarouselProps = InstanceType<typeof Carousel>["$props"];
