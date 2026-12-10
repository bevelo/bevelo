// <bevelo-carousel> — strict custom element: one slide per light-DOM child element,
// previous/next buttons, dots, an autoplay toggle and a progress bar. The
// primitive owns the index, swipe and autoplay state; the element animates the
// track toward the index and schedules the autoplay ticks.
//
// Children with `slot="previous"` or `slot="next"` replace the arrows, and
// `slot="play"` / `slot="pause"` replace the toggle's text while paused and
// while playing. The `playing` and `defaultPlaying` properties control
// autoplay, `schedule` and `scheduler` inject the clocks, and the element
// reports `bevelo-playing-change` (`[playing, { reason }]`) and
// `bevelo-page-change-complete` (the 1-based page the track came to rest on).
//
// @stable — follows semver.

import { carouselPrimitive } from "@bevelo/core/primitives/carousel";
import type { PrimitiveCarouselApi } from "@bevelo/core/primitives/carousel";
import {
  carouselAutoplayMs,
  carouselControllerMethods,
  carouselPlayingReason,
  scheduleWithTimeout,
} from "@bevelo/core";
import type { CarouselControllerMethods, Schedule } from "@bevelo/core";
import { animate, createScheduler, easeOutCubic } from "@bevelo/motion";
import type { Scheduler } from "@bevelo/motion";
import { reportEvent } from "../runtime/index";
import { defineStrictElement } from "../strict/element";
import { withMethods } from "../strict/extend-api";
import type { WithApi } from "../strict/extend-api";
import type { StrictTreeChild } from "../strict/element";

const SLIDE_MS = 300;

interface CarouselState {
  index: number;
  count: number;
  percent: number;
  playing: boolean;
  controlPaused: boolean;
  dragging: boolean;
  reasons?: readonly string[];
}

interface Motion {
  readonly scheduler: Scheduler;
  percent: number;
  target: number | undefined;
  stop: (() => void) | undefined;
  timer: { cancel(): void } | undefined;
  seen: { playing: boolean; reasons: readonly string[] };
}

/** What the host set through the element's own properties, beside the primitive's options. */
interface HostSettings {
  playing?: boolean;
  defaultPlaying?: boolean;
  schedule?: Schedule;
  scheduler?: Scheduler;
  refresh?: () => void;
}

const motions = new WeakMap<HTMLElement, Motion>();
const settings = new WeakMap<HTMLElement, HostSettings>();

function settingsOf(host: HTMLElement): HostSettings {
  let entry = settings.get(host);
  if (entry === undefined) {
    entry = {};
    settings.set(host, entry);
  }
  return entry;
}

function prefersReducedMotion(): boolean {
  return typeof globalThis.matchMedia === "function" && globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function slidesOf(slot: readonly Node[]): Node[] {
  return slot.filter((node) => node.nodeType === 1);
}

function chevron(direction: "previous" | "next"): StrictTreeChild {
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

function reasonsOf(state: CarouselState): readonly string[] {
  return state.reasons ?? [];
}

const CarouselElement = defineStrictElement(carouselPrimitive, {
  tag: "bevelo-carousel",
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, slot, slotted, instance }) => {
    const state = instance.get() as CarouselState;
    const slides = slidesOf(slot);
    const slideParts = Array.from({ length: state.count }, (_, index) => {
      const content = slides[index];
      return part("slide", content === undefined ? [] : [content], { key: `slide:${index}` }, { index });
    });
    const dots = Array.from({ length: state.count }, (_, index) => part("dot", [], { key: `dot:${index}` }, { index }));
    const arrow = (direction: "previous" | "next"): StrictTreeChild[] => {
      const given = slotted(direction);
      return given.length > 0 ? [...given] : [chevron(direction)];
    };
    const toggle = slotted(state.controlPaused ? "play" : "pause");
    return [
      part("root", [
        part("viewport", [part("track", slideParts)]),
        part("previous", arrow("previous")),
        part("next", arrow("next")),
        part("autoplay", toggle.length > 0 ? [...toggle] : [state.controlPaused ? "Play" : "Pause"]),
        part("dots", dots),
        part("progress"),
      ]),
    ];
  },
  mapOptions: (options, host, _instance, refresh) => {
    if (host === undefined) return options;
    const entry = settingsOf(host);
    entry.refresh = refresh;
    const given = host.hasAttribute("autoplay-ms") || options["autoplayMs"] !== 0 ? (options["autoplayMs"] as number) : undefined;
    return { ...options, autoplayMs: carouselAutoplayMs(given, entry.playing, entry.defaultPlaying) };
  },
  afterRender: (host, instance) => {
    const motion = motions.get(host);
    if (motion === undefined) return;
    const state = instance.get() as CarouselState;
    const api = instance.api as PrimitiveCarouselApi;
    const options = instance.options() as { reducedMotion?: boolean; autoplayMs?: number };
    const entry = settingsOf(host);
    const now = { playing: state.playing, reasons: reasonsOf(state) };
    const reason = carouselPlayingReason(motion.seen, now);
    motion.seen = now;
    if (reason !== undefined) reportEvent(host, "bevelo-playing-change", [now.playing, { reason }]);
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
            reportEvent(host, "bevelo-page-change-complete", [target / 100 + 1]);
          },
        });
        motion.stop = () => animation.stop();
      }
    }
    const playing = state.playing && state.count > 1;
    if (playing && motion.timer === undefined) {
      motion.timer = (entry.schedule ?? scheduleWithTimeout)(() => {
        motion.timer = undefined;
        api.tick();
      }, options.autoplayMs ?? 5000);
    } else if (!playing && motion.timer !== undefined) {
      motion.timer.cancel();
      motion.timer = undefined;
    }
  },
  bind: (host, instance, { slot }) => {
    const entry = settingsOf(host);
    // The starting pause is held before the motion record exists, so it is the
    // first state rather than a reported change.
    if (entry.playing === false || (entry.playing === undefined && entry.defaultPlaying === false)) {
      (instance.api as PrimitiveCarouselApi).setReason("manual", true);
    }
    const state = instance.get() as CarouselState;
    motions.set(host, {
      scheduler: entry.scheduler ?? createScheduler(),
      percent: 0,
      target: undefined,
      stop: undefined,
      timer: undefined,
      seen: { playing: state.playing, reasons: reasonsOf(state) },
    });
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
  extendApi: (api: PrimitiveCarouselApi) => withMethods(api, carouselControllerMethods(api)),
});

// The host-level settings: assigning one re-reads the options (the autoplay
// interval follows `playing`), and `playing` holds or releases the manual pause.
for (const name of ["playing", "defaultPlaying", "schedule", "scheduler"] as const) {
  Object.defineProperty(CarouselElement.prototype, name, {
    configurable: true,
    get(this: HTMLElement): unknown {
      return settingsOf(this)[name];
    },
    set(this: HTMLElement & { readonly api: PrimitiveCarouselApi }, value: unknown): void {
      const entry = settingsOf(this);
      (entry as Record<string, unknown>)[name] = value;
      entry.refresh?.();
      if (name === "playing" && typeof value === "boolean" && motions.has(this)) {
        this.api.setReason("manual", !value);
      }
    },
  });
}

/** The element: the carousel with the controller methods on its `api`. */
export const UiCarouselElement = CarouselElement as WithApi<typeof CarouselElement, CarouselControllerMethods>;

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-carousel": InstanceType<typeof UiCarouselElement> & {
      playing: boolean | undefined;
      defaultPlaying: boolean | undefined;
      schedule: Schedule | undefined;
      scheduler: Scheduler | undefined;
    };
  }
}
