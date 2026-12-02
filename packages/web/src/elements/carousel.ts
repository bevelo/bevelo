// <bevelo-carousel> — strict custom element: one slide per light-DOM child element,
// previous/next buttons, dots, an autoplay toggle and a progress bar. The
// primitive owns the index, swipe and autoplay state; the element animates the
// track toward the index and schedules the autoplay ticks.
//
// @experimental — the distribution's shape may change in any minor release.

import { carouselPrimitive } from "@bevelo/core/primitives/carousel";
import { scheduleWithTimeout } from "@bevelo/core";
import type { Child, Schedule } from "@bevelo/core";
import { animate, createScheduler, easeOutCubic } from "@bevelo/motion";
import { defineStrictElement } from "../strict/element";

const SLIDE_MS = 300;

interface CarouselState {
  index: number;
  count: number;
  percent: number;
  playing: boolean;
  controlPaused: boolean;
  dragging: boolean;
}

interface CarouselApi {
  setPercent(percent: number): void;
  tick(): void;
}

interface Motion {
  readonly scheduler: ReturnType<typeof createScheduler>;
  percent: number;
  target: number | undefined;
  stop: (() => void) | undefined;
  timer: { cancel(): void } | undefined;
}

const motions = new WeakMap<HTMLElement, Motion>();

function prefersReducedMotion(): boolean {
  return typeof globalThis.matchMedia === "function" && globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function slidesOf(slot: readonly Node[]): Node[] {
  return slot.filter((node) => node.nodeType === 1);
}

function chevron(direction: "previous" | "next"): Child {
  return {
    tag: "svg",
    attrs: {
      viewBox: "0 0 16 16",
      width: "16",
      height: "16",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.5",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
      focusable: "false",
    },
    children: [{ tag: "path", attrs: { d: direction === "previous" ? "M9.5 3.5 5 8l4.5 4.5" : "M6.5 3.5 11 8l-4.5 4.5" } }],
  };
}

export const UiCarouselElement = defineStrictElement(carouselPrimitive, {
  tag: "bevelo-carousel",
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, slot, instance }) => {
    const state = instance.get() as CarouselState;
    const slides = slidesOf(slot);
    const slideParts = Array.from({ length: state.count }, (_, index) => {
      const content = slides[index];
      return part("slide", content === undefined ? [] : [content], { key: `slide:${index}` }, { index });
    });
    const dots = Array.from({ length: state.count }, (_, index) => part("dot", [], { key: `dot:${index}` }, { index }));
    return [
      part("root", [
        part("viewport", [part("track", slideParts)]),
        part("previous", [chevron("previous")]),
        part("next", [chevron("next")]),
        part("autoplay", [state.controlPaused ? "Play" : "Pause"]),
        part("dots", dots),
        part("progress"),
      ]),
    ];
  },
  afterRender: (host, instance) => {
    const motion = motions.get(host);
    if (motion === undefined) return;
    const state = instance.get() as CarouselState;
    const api = instance.api as CarouselApi;
    const options = instance.options() as { reducedMotion?: boolean; schedule?: Schedule; autoplayMs?: number };
    if (state.dragging) {
      motion.stop?.();
      motion.stop = undefined;
      motion.target = undefined;
      motion.percent = state.percent;
    } else {
      const target = state.index * 100;
      if (motion.percent !== target && motion.target !== target) {
        motion.stop?.();
        motion.target = target;
        const animation = animate({
          from: motion.percent,
          to: target,
          easing: easeOutCubic,
          durationMs: SLIDE_MS,
          driver: { scheduler: motion.scheduler, reducedMotion: () => options.reducedMotion ?? prefersReducedMotion() },
          onUpdate: (value: number) => {
            motion.percent = value;
            api.setPercent(value);
          },
          onComplete: () => {
            motion.percent = target;
            motion.target = undefined;
            api.setPercent(target);
          },
        });
        motion.stop = () => animation.stop();
      }
    }
    const playing = state.playing && state.count > 1;
    if (playing && motion.timer === undefined) {
      motion.timer = (options.schedule ?? scheduleWithTimeout)(() => {
        motion.timer = undefined;
        api.tick();
      }, options.autoplayMs ?? 5000);
    } else if (!playing && motion.timer !== undefined) {
      motion.timer.cancel();
      motion.timer = undefined;
    }
  },
  bind: (host, instance, { slot }) => {
    motions.set(host, { scheduler: createScheduler(), percent: 0, target: undefined, stop: undefined, timer: undefined });
    const element = host as unknown as { childCount?: number; reducedMotion?: boolean; renderNow(): void };
    const options = instance.options() as { reducedMotion?: boolean };
    if (!host.hasAttribute("child-count")) element.childCount = slidesOf(slot).length;
    if (options.reducedMotion === undefined && prefersReducedMotion()) element.reducedMotion = true;
    element.renderNow();
    return () => {
      const motion = motions.get(host);
      motion?.stop?.();
      motion?.timer?.cancel();
      motions.delete(host);
    };
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-carousel": InstanceType<typeof UiCarouselElement>;
  }
}
