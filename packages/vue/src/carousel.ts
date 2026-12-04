// The Vue adapter for `Carousel`: the primitive owns the
// slide machine; the slide travel is an animation the adapter drives toward
// `index * 100` percent; autoplay is a scheduled tick. Vue owns the slides.
//
// @stable — follows semver.

import { Comment, defineComponent, Fragment, h, watch, watchPostEffect, onBeforeUnmount } from "vue";
import type { VNode, VNodeChild } from "vue";
import { animate, createScheduler, easeOutCubic } from "@bevelo/motion";
import type { Scheduler } from "@bevelo/motion";
import { carouselAutoplayMs, carouselControllerMethods, carouselPlayingReason, scheduleWithTimeout } from "@bevelo/core";
import type { CarouselControllerMethods, Schedule } from "@bevelo/core";
import { carouselPrimitive } from "@bevelo/core/primitives/carousel";
import type { PrimitiveCarouselApi, PrimitiveCarouselOptions } from "@bevelo/core/primitives/carousel";

/** The imperative half of a `Carousel`: the primitive's api plus pages counted from 1 and play/pause. */
export type CarouselApi = PrimitiveCarouselApi & CarouselControllerMethods;
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(carouselPrimitive, {
  modelValue: ["index", "onChange"],
  index: ["index", "onChange"],
});

/** No pause reasons, shared so a missing list is not a fresh array per read. */
const NO_REASONS: readonly string[] = [];

/** How long one slide takes to travel, in milliseconds. */
const SLIDE_MS = 300;

/** The user's motion preference, read on the client only. */
function prefersReducedMotionNow(): boolean {
  if (typeof globalThis.matchMedia !== "function") return false;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function chevron(direction: "previous" | "next"): VNodeChild {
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

/** One entry per slide: a `v-for` arrives as a fragment and a false `v-if` as a comment. */
function slideList(nodes: readonly VNode[]): VNode[] {
  return nodes.flatMap((node) => {
    if (node.type === Comment) return [];
    if (node.type === Fragment && Array.isArray(node.children)) return slideList(node.children as VNode[]);
    return [node];
  });
}

export const Carousel = defineComponent({
  name: "Carousel",
  inheritAttrs: false,
  props: {
    ...schema.props,
    slideCount: { type: Number, default: 0 },
    index: { type: Number, required: false },
    defaultIndex: { type: Number, default: 0 },
    loop: { type: Boolean, default: false },
    orientation: { type: String, default: "horizontal" },
    swipe: { type: Boolean, default: true },
    label: { type: String, default: "Carousel" },
    autoplayMs: { type: Number, required: false },
    /** Controlled autoplay: false holds the manual pause, true releases it. */
    playing: { type: Boolean, required: false, default: undefined },
    /** Whether autoplay starts running; false starts it paused. */
    defaultPlaying: { type: Boolean, required: false, default: undefined },
    schedule: { type: Object, required: false },
    scheduler: { type: Object, required: false },
    reducedMotion: { type: Boolean, required: false, default: undefined },
    id: { type: String, required: false },
  },
  emits: {
    ...schema.emits,
    /** Autoplay started or stopped, with the pause reason that changed. */
    playingChange: (_playing: boolean, _details: { readonly reason: string }) => true,
    /** A slide animation came to rest on this page, counted from 1. */
    pageChangeComplete: (_page: number) => true,
  },
  setup(props, { attrs, slots, emit, expose }) {
    const slideNodes = () => slideList(slots.default?.() ?? []);
    const autoplayMs = (): number =>
      carouselAutoplayMs(props.autoplayMs as number | undefined, props.playing, props.defaultPlaying);
    const handle = usePrimitive(carouselPrimitive, schema.bind(props, () => ({
      childCount: props.childCount ?? slideNodes().length,
      reducedMotion: props.reducedMotion ?? prefersReducedMotionNow(),
      autoplayMs: autoplayMs(),
    } as Partial<PrimitiveCarouselOptions>)));
    const api = handle.api as unknown as PrimitiveCarouselApi;
    const controller: CarouselApi = Object.create(
      api,
      Object.getOwnPropertyDescriptors(carouselControllerMethods(api)),
    ) as CarouselApi;
    expose({ api: controller });

    // `playing` holds or releases the manual pause; `defaultPlaying: false`
    // starts with it held.
    if (props.playing === false || (props.playing === undefined && props.defaultPlaying === false)) {
      api.setReason("manual", true);
    }
    watch(() => props.playing, (next) => {
      if (next !== undefined) api.setReason("manual", !next);
    });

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

    let seen = {
      playing: state().playing,
      reasons: (handle.instance.get() as { reasons?: readonly string[] }).reasons ?? NO_REASONS,
    };
    watchPostEffect(() => {
      void handle.revision.value;
      const now = {
        playing: state().playing,
        reasons: (handle.instance.get() as { reasons?: readonly string[] }).reasons ?? NO_REASONS,
      };
      const reason = carouselPlayingReason(seen, now);
      seen = now;
      if (reason !== undefined) emit("playingChange", now.playing, { reason });
    });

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
          emit("pageChangeComplete", target / 100 + 1);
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
      const timer = ((props.schedule as Schedule | undefined) ?? scheduleWithTimeout)(() => api.tick(), autoplayMs());
      onCleanup(() => timer.cancel());
    });

    return () => {
      void handle.revision.value;
      const now = state();
      const slides = slideNodes();
      const slideParts: VNodeChild[] = [];
      for (let position = 0; position < now.count; position += 1) {
        const content = slides[position];
        slideParts.push(
          renderPart(handle, "slide", { key: "slide:" + String(position) },
            content !== undefined ? [content] : undefined, { index: position }),
        );
      }
      const dotParts: VNodeChild[] = [];
      for (let position = 0; position < now.count; position += 1) {
        dotParts.push(renderPart(handle, "dot", { key: "dot:" + String(position) }, undefined, { index: position }));
      }
      const track = renderPart(handle, "track", { key: "track" }, slideParts);
      const viewport = renderPart(handle, "viewport", { key: "viewport" }, [track]);
      // Slots named for a control replace its content; `autoplay` receives
      // whether autoplay is running.
      const previous = renderPart(handle, "previous", { key: "previous" }, slots["previous"]?.() ?? chevron("previous"));
      const next = renderPart(handle, "next", { key: "next" }, slots["next"]?.() ?? chevron("next"));
      const autoplay = renderPart(
        handle,
        "autoplay",
        { key: "autoplay" },
        slots["autoplay"]?.({ playing: now.playing }) ?? (now.controlPaused ? "Play" : "Pause"),
      );
      const dots = renderPart(handle, "dots", { key: "dots" }, dotParts);
      const progress = renderPart(handle, "progress", { key: "progress" }, undefined);

      const host: Record<string, unknown> = { id: props.id };
      for (const [key, value] of Object.entries(attrs)) {
        host[key] = value;
      }
      return renderPart(handle, "root", host, [
        viewport, previous, next, autoplay, dots, progress,
      ]);
    };
  },
});

/** Props for `Carousel`. */
export type CarouselProps = InstanceType<typeof Carousel>["$props"];
