// The Solid wrapper for the carousel, on the headless primitive.
//
// The primitive owns the index machine, the autoplay pause reasons, the track
// percentage and the swipe recogniser. This file places the parts and owns the
// two things the kernel cannot: motion frames and the autoplay timer.
//
// Solid has no dependency array, so the adapter work is driven by the
// instance's subscription rather than by a re-running effect: a callback reads
// the current state, compares a key of the facts the motion/timer care about,
// and only then restarts one. A percent frame therefore cannot restart the
// animation that produced it.
//
// `schedule`, `scheduler` and `reducedMotion` are props: they are injections,
// and the adapter is the only layer that knows a clock exists.
//
// @stable — follows semver.

import { For, createEffect, createMemo, on, onCleanup } from "solid-js";
import type { JSX } from "solid-js";
import { isServer } from "solid-js/web";
import { animate, createScheduler, easeOutCubic } from "@bevelo/motion";
import type { Animation, Driver, Scheduler } from "@bevelo/motion";
import {
  carouselAutoplayMs,
  carouselControllerMethods,
  carouselPlayingReason,
  isDescriptionList,
  scheduleWithTimeout,
} from "@bevelo/core";
import type { CarouselControllerMethods, Child, PrimitiveOptions, Schedule } from "@bevelo/core";
import { carouselPrimitive } from "@bevelo/core/primitives/carousel";
import type { PrimitiveCarouselApi, PrimitiveCarouselOptions } from "@bevelo/core/primitives/carousel";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** The imperative half of a `Carousel`: the primitive's api plus pages counted from 1 and play/pause. */
export type CarouselApi = PrimitiveCarouselApi & CarouselControllerMethods;

/** A controller for a `Carousel`: its api, once the region is mounted. */
export function createCarouselController(): Controller<CarouselApi> {
  return createController<CarouselApi>();
}
import { descriptionNodes, hostProps } from "./headless-props";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

/** How long one slide takes to travel, in milliseconds. */
const SLIDE_MS = 300;

export type CarouselProps = {
  /** Slides declared by the host; 0 means "as many children as were passed". */
  slideCount?: number;
  /** A present value makes the slide controlled. */
  index?: number;
  /** The slide to start on when the host does not control it. */
  defaultIndex?: number;
  /** Whether the arrows and autoplay wrap around the ends. */
  loop?: boolean;
  /** The axis the slides sit on. */
  orientation?: "horizontal" | "vertical";
  /** Whether a swipe along the slides' axis moves them; false opts out. */
  swipe?: boolean;
  /** The region's accessible name. */
  label?: string;
  /** Autoplay interval in milliseconds; 0 (the default) means no autoplay. */
  autoplayMs?: number;
  /** Reports every index change the component made. */
  onChange?: (index: number) => void;
  /** Controlled autoplay: false holds the manual pause, true releases it. */
  playing?: boolean;
  /** Whether autoplay starts running; false starts it paused. */
  defaultPlaying?: boolean;
  /** Autoplay started or stopped, with the pause reason that changed. */
  onPlayingChange?: (playing: boolean, details: { readonly reason: string }) => void;
  /** A slide animation came to rest on this page, counted from 1. */
  onPageChangeComplete?: (page: number) => void;
  /** Receives the component's api while mounted. */
  controller?: Controller<CarouselApi>;
  /** The previous button's content; a chevron when left out. */
  previousIcon?: JSX.Element;
  /** The next button's content; a chevron when left out. */
  nextIcon?: JSX.Element;
  /** The play/pause button's content from whether autoplay is running. */
  autoplayLabel?: (state: { readonly playing: boolean }) => JSX.Element;
  /** Slide content, positionally: children[i] is slide i. */
  children?: JSX.Element | readonly Child[];
  /** Timer injection for autoplay; defaults to a setTimeout wrapper. */
  schedule?: Schedule;
  /** Frame injection for the slide motion. Keep it stable for the instance's life. */
  scheduler?: Scheduler;
  /** Overrides the platform's reduced-motion answer. */
  reducedMotion?: boolean;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  id?: string;
  /** Replace the region's element. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The region's part state, as this wrapper reads it. */
interface CarouselRootState {
  readonly index: number;
  readonly count: number;
  readonly percent: number;
  readonly playing: boolean;
  readonly paused: boolean;
  readonly controlPaused: boolean;
  readonly manualPaused: boolean;
  readonly dragging: boolean;
  readonly orientation: "horizontal" | "vertical";
  readonly loop: boolean;
  readonly swipe: boolean;
  readonly progress: number;
}

type CarouselHandle = HeadlessHandle<PrimitiveOptions, unknown, unknown>;

/** The option names this wrapper owns; the rest are element props. */
const OWNED = [
  "slideCount",
  "index",
  "defaultIndex",
  "loop",
  "orientation",
  "swipe",
  "label",
  "autoplayMs",
  "onChange",
  "schedule",
  "scheduler",
  "reducedMotion",
  "playing",
  "defaultPlaying",
  "onPlayingChange",
  "onPageChangeComplete",
  "controller",
  "previousIcon",
  "nextIcon",
  "autoplayLabel",
] as const;

/** The user's motion preference, read on the client only. */
function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") return false;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The host's slides, one node each: description trees converted, JSX as-is. */
function slideContent(
  children: JSX.Element | readonly Child[] | undefined,
): readonly (JSX.Element | undefined)[] {
  if (children === undefined) return [];
  if (isDescriptionList(children)) {
    return children.map((child) => descriptionNodes([child]));
  }
  return Array.isArray(children) ? children : [children];
}

/** The arrow glyph: an inline chevron, decorative, so the button name is its aria-label. */
function chevron(direction: "previous" | "next"): JSX.Element {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      {...{ focusable: "false" }}
    >
      <path d={direction === "previous" ? "M9.5 3.5 5 8l4.5 4.5" : "M6.5 3.5 11 8l-4.5 4.5"} />
    </svg>
  );
}

/** One slide, with the component's own tile around the host's content. */
function SlideAt(props: {
  readonly handle: CarouselHandle;
  readonly index: number;
  readonly content: JSX.Element | undefined;
}): JSX.Element {
  const tile = usePart(
    props.handle,
    "tile",
    () => (props.content === undefined ? {} : { children: props.content }),
    undefined,
    { index: props.index },
  );
  return usePart(props.handle, "slide", () => ({ children: tile }), undefined, { index: props.index });
}

/** One dot; repeated, so it is its own component. */
function DotAt(props: {
  readonly handle: CarouselHandle;
  readonly index: number;
}): JSX.Element {
  return usePart(props.handle, "dot", {}, undefined, { index: props.index });
}

export function Carousel(props: CarouselProps): JSX.Element {
  const isClient = !isServer;
  const reduced = (): boolean =>
    props.reducedMotion ?? (isClient ? prefersReducedMotion() : false);
  const contents = createMemo<readonly (JSX.Element | undefined)[]>(() =>
    slideContent(props.children),
  );

  const handle = usePrimitive(carouselPrimitive, () => {
    const options: Partial<PrimitiveCarouselOptions> = {
      slideCount: props.slideCount ?? 0,
      childCount: contents().length,
      defaultIndex: props.defaultIndex ?? 0,
      loop: props.loop === true,
      orientation: props.orientation ?? "horizontal",
      swipe: props.swipe !== false,
      label: props.label ?? "Carousel",
      autoplayMs: carouselAutoplayMs(props.autoplayMs, props.playing, props.defaultPlaying),
      reducedMotion: reduced(),
    };
    if (props.index !== undefined) options.index = props.index;
    if (props.onChange !== undefined) options.onChange = props.onChange;
    return options;
  });
  const presented = handle as unknown as CarouselHandle;
  const api = handle.api;
  const state = (): CarouselRootState => handle.state() as unknown as CarouselRootState;
  useControllerAttach(
    props.controller,
    Object.create(api, Object.getOwnPropertyDescriptors(carouselControllerMethods(api))) as CarouselApi,
  );

  // `playing` holds or releases the manual pause; `defaultPlaying: false`
  // starts with it held.
  if (props.playing === false || (props.playing === undefined && props.defaultPlaying === false)) {
    api.setReason("manual", true);
  }
  createEffect(
    on(
      () => props.playing,
      (next) => {
        if (next !== undefined) api.setReason("manual", !next);
      },
      { defer: true },
    ),
  );
  const snapshot = () => {
    const current = handle.instance.get() as { playing: boolean; reasons?: readonly string[] };
    return { playing: current.playing, reasons: current.reasons ?? [] };
  };
  let seen = snapshot();
  const reportPlaying = (): void => {
    const now = snapshot();
    const reason = carouselPlayingReason(seen, now);
    seen = now;
    if (reason !== undefined) props.onPlayingChange?.(now.playing, { reason });
  };

  const scheduler: Scheduler = props.scheduler ?? createScheduler();
  const driver: Driver = { scheduler, reducedMotion: reduced };

  let animation: Animation | undefined;
  let motionKey = "";
  const stopMotion = (): void => {
    animation?.stop();
    animation = undefined;
  };

  /**
   * Moves the track to the resolved index, animating from the percent the last
   * frame wrote. A drag owns the track while it lasts; clearing `dragging` is
   * what settles it back.
   */
  const syncMotion = (): void => {
    if (!isClient) return;
    const current = handle.instance.get();
    const index = api.index();
    const key =
      String(index) + "|" + String(current.dragging) + "|" + String(reduced()) + "|" +
      (props.orientation ?? "horizontal");
    if (key === motionKey) return;
    motionKey = key;
    stopMotion();
    if (current.dragging) return;
    const target = index * 100;
    if (current.percent === target) return;
    animation = animate({
      from: current.percent,
      to: target,
      easing: easeOutCubic,
      durationMs: SLIDE_MS,
      driver,
      onUpdate: (value) => api.setPercent(value),
      onComplete: () => {
        animation = undefined;
        api.setPercent(target);
        props.onPageChangeComplete?.(target / 100 + 1);
      },
    });
  };

  let timer: { cancel(): void } | undefined;
  let autoplayKey = "";
  const syncAutoplay = (): void => {
    if (!isClient) return;
    const current = handle.instance.get();
    const key =
      String(current.playing) + "|" + String(current.count) + "|" + String(api.index()) + "|" +
      String(carouselAutoplayMs(props.autoplayMs, props.playing, props.defaultPlaying));
    if (key === autoplayKey) return;
    autoplayKey = key;
    timer?.cancel();
    timer = undefined;
    if (!current.playing || current.count <= 1) return;
    timer = (props.schedule ?? scheduleWithTimeout)(() => {
      timer = undefined;
      api.tick();
    }, carouselAutoplayMs(props.autoplayMs, props.playing, props.defaultPlaying));
  };

  const sync = (): void => {
    reportPlaying();
    syncMotion();
    syncAutoplay();
  };

  // The subscription is the adapter's effect: it runs for every state change,
  // and the two keys make a frame (or an idle tick) a no-op.
  const unsubscribe = handle.instance.subscribe(sync);
  onCleanup(() => {
    unsubscribe();
    stopMotion();
    timer?.cancel();
    timer = undefined;
  });
  if (isClient) sync();

  const positions = (): readonly number[] =>
    Array.from({ length: state().count }, (_value, index) => index);

  // The repeated trees are built once. A fresh `<For>` inside a props
  // accessor would be recreated on every state change and move the host's
  // slides into new elements.
  const slidesView = (
    <For each={positions()}>
      {(index) => <SlideAt handle={presented} index={index} content={contents()[index]} />}
    </For>
  );
  const dotsView = (
    <For each={positions()}>{(index) => <DotAt handle={presented} index={index} />}</For>
  );
  const track = usePart(presented, "track", { children: slidesView });
  const viewport = usePart(presented, "viewport", { children: track });
  const previous = usePart(presented, "previous", () => ({ children: props.previousIcon ?? chevron("previous") }));
  const next = usePart(presented, "next", () => ({ children: props.nextIcon ?? chevron("next") }));
  const autoplay = usePart(presented, "autoplay", () => ({
    children:
      props.autoplayLabel === undefined
        ? state().controlPaused ? "Play" : "Pause"
        : props.autoplayLabel({ playing: state().playing }),
  }));
  const dots = usePart(presented, "dots", { children: dotsView });
  const progress = usePart(presented, "progress", { children: <div /> });
  const view = (
    <>
      {viewport}
      {previous}
      {next}
      {autoplay}
      {dots}
      {progress}
    </>
  );

  return usePart(
    presented,
    "root",
    () => ({
      ...hostProps(props as Record<string, unknown>, OWNED),
      children: view,
    }),
    props.render,
  );
}
