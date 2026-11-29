/**
 * @stable
 */
import { Children, Fragment, createElement, useMemo, useRef } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { animate, createScheduler, easeOutCubic } from "@ui-kit/motion";
import type { Driver, Scheduler } from "@ui-kit/motion";
import { scheduleWithTimeout } from "@ui-kit/core";
import type { Child, Description, PrimitiveOptions, Schedule } from "@ui-kit/core";
import { carouselPrimitive } from "@ui-kit/core/primitives/carousel";
import { carouselCaptureRegion, carouselReleaseRegion, carouselViewportExtent, inputMovementStaysWithin } from "@ui-kit/dom";
import type { PrimitiveCarouselOptions } from "@ui-kit/core/primitives/carousel";
import { descriptionNode } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import { useIsClient, useIsomorphicLayoutEffect } from "./primitive";

/** How long one slide takes to travel, in milliseconds. */
const SLIDE_MS = 300;

/**
 * The carousel wrapper is headless: `carouselPrimitive` owns the index machine,
 * the autoplay pause reasons, the track percentage and the swipe recogniser;
 * this file places the parts and owns the two things the kernel cannot: motion
 * frames and the autoplay timer.
 *
 * Both are driven from state, never beside it:
 *
 * - the motion effect runs when the resolved index, the drag flag or the
 *   reduced-motion answer changes, animates from the percent the last frame
 *   wrote (`percentRef`) to the new index, and writes each frame back through
 *   `api.setPercent`. A drag sets `dragging`, which stops the motion; clearing
 *   it settles the track back to the slide on screen.
 * - the autoplay effect schedules one timeout per playing/index change and
 *   calls `api.tick()`. A refused tick at the end (no loop) changes no state, so
 *   nothing reschedules and autoplay stops where the slides stop.
 *
 * `schedule`, `scheduler` and `reducedMotion` stay props: they are injections
 * the legacy component documented, and the adapter is the only layer that knows
 * a clock exists.
 *
 * Props this wrapper gained when it moved to the primitive: `className`/`style`/
 * `id` and `data-*`/`aria-*` on the region, `ref` (the region element) and
 * `render`. The old container adapter dropped them.
 */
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
  /** Older name for `onChange`; folded by the kernel, one call per change. */
  onIndexChange?: (index: number) => void;
  /** Slide content, positionally: children[i] is slide i. */
  children?: ReactNode | readonly Child[];
  /** Timer injection for autoplay; defaults to a setTimeout wrapper. */
  schedule?: Schedule;
  /** Frame injection for the slide motion. Keep it stable for the instance's life. */
  scheduler?: Scheduler;
  /** Overrides the platform's reduced-motion answer. */
  reducedMotion?: boolean;
  className?: string;
  style?: CSSProperties;
  id?: string;
  /** Replace the region's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The region element. */
  ref?: Ref<HTMLElement> | { current: HTMLElement | null } | null;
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

/** The user's motion preference, read on the client only. */
function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") return false;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isDescriptionChild(value: unknown): boolean {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    value === null ||
    value === undefined ||
    value === false
  ) {
    return true;
  }
  return typeof value === "object" && "tag" in (value as Record<string, unknown>);
}

function isDescriptionList(value: unknown): value is readonly Child[] {
  return Array.isArray(value) && value.every(isDescriptionChild);
}

/** The host's slides, one node each: description trees converted, JSX as-is. */
function slideContent(children: ReactNode | readonly Child[] | undefined): ReactNode[] {
  if (children === undefined) return [];
  if (isDescriptionList(children)) {
    return (children as readonly Child[]).map((child, index) => descriptionNode(child as Description, index));
  }
  return Children.toArray(children);
}

/** The arrow glyph: an inline chevron, decorative, so the button name is its aria-label. */
function chevron(direction: "previous" | "next"): ReactElement {
  return createElement(
    "svg",
    {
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
    },
    createElement("path", {
      d: direction === "previous" ? "M9.5 3.5 5 8l4.5 4.5" : "M6.5 3.5 11 8l-4.5 4.5",
    }),
  );
}

/** One slide, with the component's own tile around the host's content. */
function CarouselSlideAt(props: {
  readonly handle: CarouselHandle;
  readonly index: number;
  readonly content: ReactNode;
}): ReactNode {
  const tile = usePart(
    props.handle,
    "tile",
    props.content === undefined ? {} : { children: props.content },
    undefined,
    { index: props.index },
  );
  return usePart(props.handle, "slide", { children: tile }, undefined, { index: props.index });
}

/** One dot; repeated, so it is its own component and its own hook. */
function CarouselDotAt(props: {
  readonly handle: CarouselHandle;
  readonly index: number;
}): ReactNode {
  return usePart(props.handle, "dot", {}, undefined, { index: props.index });
}

export function Carousel(props: CarouselProps): ReactElement {
  const {
    slideCount = 0,
    index,
    defaultIndex = 0,
    loop = false,
    orientation = "horizontal",
    swipe = true,
    label = "Carousel",
    autoplayMs = 0,
    onChange,
    onIndexChange,
    children,
    schedule,
    scheduler,
    reducedMotion,
    render,
    ref,
    className,
    style,
    ...element
  } = props;

  // The platform's answer is read on the client only; the server (and the
  // hydration pass) render the un-reduced answer, so the first client render
  // still matches what the server sent.
  const isClient = useIsClient();
  const reduced = reducedMotion ?? (isClient ? prefersReducedMotion() : false);

  const slides = slideContent(children);
  const handle = usePrimitive(carouselPrimitive, {
    slideCount,
    childCount: slides.length,
    defaultIndex,
    loop,
    orientation,
    swipe,
    label,
    autoplayMs,
    reducedMotion: reduced,
    ...(index === undefined ? {} : { index }),
    ...(onChange === undefined ? {} : { onChange }),
    ...(onIndexChange === undefined ? {} : { onIndexChange }),
    measureViewport: carouselViewportExtent,
    captureRegion: carouselCaptureRegion,
    releaseRegion: carouselReleaseRegion,
    movementWithinRegion: (input: unknown) => inputMovementStaysWithin(input, '[data-part="region"]'),
  } as Partial<PrimitiveCarouselOptions>);
  const state = handle.state as unknown as CarouselRootState;
  const api = handle.api;

  const fallbackScheduler = useRef<Scheduler | null>(null);
  if (fallbackScheduler.current === null) {
    fallbackScheduler.current = createScheduler();
  }
  const activeScheduler = scheduler ?? fallbackScheduler.current;
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const driver = useMemo<Driver>(
    () => ({ scheduler: activeScheduler, reducedMotion: () => reducedRef.current }),
    [activeScheduler],
  );

  // The percent the last frame wrote. The motion effect resumes from this, not
  // from the index, so an interrupted slide does not jump.
  const percentRef = useRef(state.percent);
  percentRef.current = state.percent;

  useIsomorphicLayoutEffect(() => {
    // The pointer owns the track while a gesture is live; clearing the flag is
    // what settles it back to the slide on screen.
    if (state.dragging) return;
    const target = state.index * 100;
    const from = percentRef.current;
    if (from === target) return;
    const animation = animate({
      from,
      to: target,
      easing: easeOutCubic,
      durationMs: SLIDE_MS,
      driver,
      onUpdate: (value) => {
        percentRef.current = value;
        api.setPercent(value);
      },
      onComplete: () => {
        percentRef.current = target;
        api.setPercent(target);
      },
    });
    return () => animation.stop();
  }, [state.index, state.dragging, state.orientation, reduced]);

  useIsomorphicLayoutEffect(() => {
    if (!state.playing || state.count <= 1) return;
    const timer = (schedule ?? scheduleWithTimeout)(() => api.tick(), autoplayMs);
    return () => timer.cancel();
  }, [state.playing, state.index, state.count, autoplayMs, schedule]);

  const slideParts: ReactNode[] = [];
  for (let position = 0; position < state.count; position += 1) {
    slideParts.push(
      createElement(CarouselSlideAt, {
        key: "slide:" + String(position),
        handle: handle as unknown as CarouselHandle,
        index: position,
        content: slides[position],
      }),
    );
  }
  const dotParts: ReactNode[] = [];
  for (let position = 0; position < state.count; position += 1) {
    dotParts.push(
      createElement(CarouselDotAt, {
        key: "dot:" + String(position),
        handle: handle as unknown as CarouselHandle,
        index: position,
      }),
    );
  }

  const track = usePart(handle as never, "track", { children: slideParts });
  const viewport = usePart(handle as never, "viewport", { children: track });
  const previous = usePart(handle as never, "previous", { children: chevron("previous") });
  const next = usePart(handle as never, "next", { children: chevron("next") });
  const autoplay = usePart(handle as never, "autoplay", {
    children: state.controlPaused ? "Play" : "Pause",
  });
  const dots = usePart(handle as never, "dots", { children: dotParts });
  const progress = usePart(handle as never, "progress", { children: createElement("div") });

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(
        Fragment,
        null,
        viewport,
        previous,
        next,
        autoplay,
        dots,
        progress,
      ),
    },
    render as never,
  ) as ReactElement;
}

export {
  CarouselAutoplay,
  CarouselDot,
  CarouselDots,
  CarouselNext,
  CarouselPrevious,
  CarouselProgress,
  CarouselRegion,
  CarouselSlide,
  CarouselTile,
  CarouselTrack,
  CarouselViewport,
} from "./carousel-parts";
export type { CarouselRootProps } from "./carousel-parts";
