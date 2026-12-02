/**
 * @stable
 */
import { Children, createContext, Fragment, createElement, isValidElement, useContext, useEffect, useMemo, useRef } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import * as CarouselParts from "./carousel-parts";
import { animate, createScheduler, easeOutCubic } from "@bevelo/motion";
import type { Driver, Scheduler } from "@bevelo/motion";
import { isDescriptionList, scheduleWithTimeout } from "@bevelo/core";
import type { Child, Description, PrimitiveOptions, Schedule } from "@bevelo/core";
import { carouselPrimitive } from "@bevelo/core/primitives/carousel";
import type { PrimitiveCarouselOptions } from "@bevelo/core/primitives/carousel";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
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
export interface CarouselApi {
  setPage(page: number): void;
  next(): void;
  previous(): void;
  play(): void;
  pause(): void;
  readonly [key: string]: unknown;
}

export type CarouselProps = {
  /** Slides declared by the host; 0 means "as many children as were passed". */
  slideCount?: number;
  /** A present value makes the slide controlled (0-based). */
  index?: number;
  /** The slide to start on when uncontrolled (0-based). */
  defaultIndex?: number;
  /** 1-based controlled page alias for `index`. */
  page?: number;
  /** 1-based uncontrolled initial page alias for `defaultIndex`. */
  defaultPage?: number;
  /** Whether the arrows and autoplay wrap around the ends. */
  loop?: boolean;
  /** The axis the slides sit on. */
  orientation?: "horizontal" | "vertical";
  /** Whether a swipe along the slides' axis moves them; false opts out. */
  swipe?: boolean;
  /** Drag alias for `swipe`. */
  drag?: boolean;
  /** Slides shown per page. */
  slidesPerPage?: number | "auto";
  /** The region's accessible name. */
  label?: string;
  /** Text direction for RTL layout. */
  dir?: "ltr" | "rtl";
  /** Autoplay interval in milliseconds; 0 (the default) means no autoplay. */
  autoplayMs?: number;
  /** Interval alias for `autoplayMs`. */
  interval?: number;
  /** Controlled autoplay state. */
  playing?: boolean;
  /** Uncontrolled initial autoplay state. */
  defaultPlaying?: boolean;
  /** Reports every index change the component made. */
  onChange?: (index: number) => void;
  /** Older name for `onChange`; folded by the kernel, one call per change. */
  onIndexChange?: (index: number) => void;
  /** Reports 1-based page changes. */
  onPageChange?: (page: number, details: { readonly reason: string }) => void;
  /** Reports the 1-based page once a slide animation comes to rest on it. */
  onPageChangeComplete?: (page: number) => void;
  /** Reports autoplay starting or stopping, with the pause reason that changed (`manual`, `hover`, `focus`...). */
  onPlayingChange?: (playing: boolean, details: { readonly reason: string }) => void;
  /** Slide content, positionally or composed with CarouselViewport/CarouselContent. */
  children?: ReactNode | readonly Child[];
  /** Timer injection for autoplay; defaults to a setTimeout wrapper. */
  schedule?: Schedule;
  /** Frame injection for the slide motion. Keep it stable for the instance's life. */
  scheduler?: Scheduler;
  /** Overrides the platform's reduced-motion answer. */
  reducedMotion?: boolean;
  /** Optional imperative controller for the carousel. */
  controller?: Controller<CarouselApi> | undefined;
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
const CarouselCompoundContext = createContext<{
  readonly handle: CarouselHandle;
  readonly state: CarouselRootState;
  readonly slidesPerPage: number | "auto" | undefined;
} | null>(null);
const CarouselSlideIndexContext = createContext<number>(0);

function isCarouselPartElement(node: ReactElement): boolean {
  return (
    node.type === CarouselViewport ||
    node.type === CarouselContent ||
    node.type === CarouselItem ||
    node.type === CarouselPrevious ||
    node.type === CarouselNext ||
    node.type === CarouselPlayToggle ||
    node.type === CarouselIndicatorGroup ||
    node.type === CarouselIndicator ||
    node.type === CarouselProgress ||
    node.type === CarouselParts.CarouselViewport ||
    node.type === CarouselParts.CarouselTrack ||
    node.type === CarouselParts.CarouselSlide ||
    node.type === CarouselParts.CarouselPrevious ||
    node.type === CarouselParts.CarouselNext ||
    node.type === CarouselParts.CarouselAutoplay ||
    node.type === CarouselParts.CarouselDots ||
    node.type === CarouselParts.CarouselDot ||
    node.type === CarouselParts.CarouselProgress
  );
}

function hasCarouselCompound(node: ReactNode): boolean {
  let found = false;
  Children.forEach(node, (child) => {
    if (found || !isValidElement(child)) {
      return;
    }
    if (isCarouselPartElement(child)) {
      found = true;
      return;
    }
    const nested = (child.props as { readonly children?: ReactNode } | null)?.children;
    if (nested !== undefined && hasCarouselCompound(nested)) {
      found = true;
    }
  });
  return found;
}

function countCompoundSlides(node: ReactNode): number {
  let count = 0;
  Children.forEach(node, (child) => {
    if (!isValidElement(child)) {
      return;
    }
    if (child.type === CarouselItem || child.type === CarouselParts.CarouselSlide) {
      count += 1;
      return;
    }
    const nested = (child.props as { readonly children?: ReactNode } | null)?.children;
    if (nested !== undefined) {
      count += countCompoundSlides(nested);
    }
  });
  return count;
}

/** The user's motion preference, read on the client only. */
function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") return false;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
    defaultIndex,
    page,
    defaultPage,
    loop = false,
    orientation = "horizontal",
    swipe,
    drag,
    slidesPerPage,
    label,
    dir,
    autoplayMs,
    interval,
    playing,
    defaultPlaying,
    onChange,
    onIndexChange,
    onPageChange,
    onPageChangeComplete,
    onPlayingChange,
    children,
    schedule,
    scheduler,
    reducedMotion,
    controller,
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

  const isCompound = !isDescriptionList(children) && hasCarouselCompound(children);
  const slides = isCompound ? [] : slideContent(children);
  const resolvedChildCount = isCompound ? countCompoundSlides(children) : slides.length;
  const resolvedIndex = index ?? (page !== undefined ? Math.max(0, page - 1) : undefined);
  const resolvedDefaultIndex =
    defaultIndex ?? (defaultPage !== undefined ? Math.max(0, defaultPage - 1) : 0);
  const resolvedLabel =
    label ?? (typeof element["aria-label"] === "string" ? element["aria-label"] : "Carousel");
  const resolvedAutoplayMs =
    autoplayMs ??
    (defaultPlaying === true || playing === true ? interval ?? 3000 : 0);

  const handleIndexChange =
    onChange || onPageChange
      ? (nextIndex: number) => {
          onChange?.(nextIndex);
          onPageChange?.(nextIndex + 1, { reason: "interaction" });
        }
      : undefined;

  const handle = usePrimitive(carouselPrimitive, {
    slideCount,
    childCount: resolvedChildCount,
    defaultIndex: resolvedDefaultIndex,
    loop,
    orientation,
    swipe: swipe ?? drag ?? true,
    label: resolvedLabel,
    autoplayMs: resolvedAutoplayMs,
    reducedMotion: reduced,
    ...(resolvedIndex === undefined ? {} : { index: resolvedIndex }),
    ...(handleIndexChange === undefined ? {} : { onChange: handleIndexChange }),
    ...(onIndexChange === undefined ? {} : { onIndexChange }),
  } as Partial<PrimitiveCarouselOptions>);
  const state = handle.state as unknown as CarouselRootState;
  const api = handle.api;
  const controllerApi = useMemo<CarouselApi>(
    () => ({
      ...(api as unknown as Record<string, unknown>),
      setPage: (p: number) => {
        api.go(Math.max(0, p - 1));
      },
      next: () => {
        api.next();
      },
      previous: () => {
        api.previous();
      },
      play: () => {
        api.setReason("manual", false);
      },
      pause: () => {
        api.setReason("manual", true);
      },
    }),
    [api],
  );
  useControllerAttach(controller, controllerApi);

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
  const onPageChangeCompleteRef = useRef(onPageChangeComplete);
  onPageChangeCompleteRef.current = onPageChangeComplete;

  // Autoplay starts and stops as pause reasons come and go; the report names the
  // reason whose arrival or departure flipped it.
  const reasons = (handle.instance.get() as { readonly reasons?: readonly string[] }).reasons ?? [];
  const onPlayingChangeRef = useRef(onPlayingChange);
  onPlayingChangeRef.current = onPlayingChange;
  const playingSeen = useRef({ playing: state.playing, reasons });
  useEffect(() => {
    const previous = playingSeen.current;
    playingSeen.current = { playing: state.playing, reasons };
    if (previous.playing === state.playing) return;
    const reason =
      reasons.find((entry) => !previous.reasons.includes(entry)) ??
      previous.reasons.find((entry) => !reasons.includes(entry)) ??
      "options";
    onPlayingChangeRef.current?.(state.playing, { reason });
  }, [state.playing, reasons]);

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
        onPageChangeCompleteRef.current?.(target / 100 + 1);
      },
    });
    return () => animation.stop();
  }, [state.index, state.dragging, state.orientation, reduced]);

  useIsomorphicLayoutEffect(() => {
    if (!state.playing || state.count <= 1) return;
    const timer = (schedule ?? scheduleWithTimeout)(() => api.tick(), resolvedAutoplayMs);
    return () => timer.cancel();
  }, [state.playing, state.index, state.count, resolvedAutoplayMs, schedule]);

  const slideParts: ReactNode[] = [];
  if (!isCompound) {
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
  }
  const dotParts: ReactNode[] = [];
  if (!isCompound) {
    for (let position = 0; position < state.count; position += 1) {
      dotParts.push(
        createElement(CarouselDotAt, {
          key: "dot:" + String(position),
          handle: handle as unknown as CarouselHandle,
          index: position,
        }),
      );
    }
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

  const root = usePart(
    handle as never,
    "root",
    {
      ...element,
      ...(dir === undefined ? {} : { dir }),
      className,
      style,
      ref,
      children: isCompound
        ? (children as ReactNode)
        : createElement(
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

  return createElement(
    CarouselCompoundContext.Provider,
    { value: { handle: handle as unknown as CarouselHandle, state, slidesPerPage } },
    root,
  );
}

type CarouselPartRenderProp = RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;

export function CarouselViewport({
  render,
  children,
  ...rest
}: ComponentPropsWithoutRef<"div"> & { readonly render?: CarouselPartRenderProp }): ReactNode {
  const ctx = useContext(CarouselCompoundContext);
  if (ctx === null) {
    return CarouselParts.CarouselViewport({ render, children, ...rest } as never);
  }
  return usePart(
    ctx.handle as never,
    "viewport",
    children === undefined ? rest : { ...rest, children },
    render as never,
  );
}

export function CarouselContent({
  render,
  children,
  ...rest
}: ComponentPropsWithoutRef<"div"> & { readonly render?: CarouselPartRenderProp }): ReactNode {
  const ctx = useContext(CarouselCompoundContext);
  const indexed = Children.toArray(children).map((child, idx) =>
    createElement(CarouselSlideIndexContext.Provider, { key: `slide-ctx:${idx}`, value: idx }, child),
  );
  if (ctx === null) {
    return CarouselParts.CarouselTrack({ render, children: indexed, ...rest } as never);
  }
  return usePart(
    ctx.handle as never,
    "track",
    { ...rest, children: indexed },
    render as never,
  );
}

export function CarouselItem({
  index,
  render,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly index?: number | undefined;
  readonly render?: CarouselPartRenderProp;
  readonly children?:
    | ReactNode
    | ((state: { readonly index: number; readonly active: boolean; readonly count: number }) => ReactNode);
}): ReactNode {
  const ctx = useContext(CarouselCompoundContext);
  const slotIndex = useContext(CarouselSlideIndexContext);
  const resolvedIndex = index ?? slotIndex;
  if (ctx === null) {
    const fallbackChildren =
      typeof children === "function"
        ? children({ index: resolvedIndex, active: resolvedIndex === 0, count: 1 })
        : children;
    return createElement("div", { "data-part": "slide", ...rest }, fallbackChildren);
  }
  const active = resolvedIndex === ctx.state.index;
  const resolvedChildren =
    typeof children === "function"
      ? children({ index: resolvedIndex, active, count: ctx.state.count })
      : children;
  return usePart(
    ctx.handle as never,
    "slide",
    resolvedChildren === undefined ? rest : { ...rest, children: resolvedChildren },
    render as never,
    { index: resolvedIndex },
  );
}

function wrapDisabledRender(render: CarouselPartRenderProp): CarouselPartRenderProp {
  if (render === undefined) return undefined;
  return (partProps, partState) => {
    const s = partState as Record<string, unknown>;
    const disabled = Boolean(s.disabled ?? s.atStart ?? s.atEnd);
    return typeof render === "function"
      ? render(partProps, { ...partState, disabled } as never)
      : render;
  };
}

export function CarouselPrevious({
  render,
  controller,
  children,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  readonly render?: CarouselPartRenderProp;
  readonly controller?: Controller<CarouselApi> | Controller<Record<string, unknown>> | undefined;
}): ReactNode {
  const ctx = useContext(CarouselCompoundContext);
  if (ctx === null) {
    if (controller !== undefined) {
      return createElement(
        "button",
        {
          type: "button",
          "data-part": "previous",
          "data-slot": "carousel-previous",
          "aria-label": "Previous slide",
          ...rest,
          onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
            (controller as { previous?: () => void }).previous?.();
            onClick?.(event);
          },
        },
        children,
      );
    }
    return CarouselParts.CarouselPrevious({ render, children, onClick, ...rest } as never);
  }
  return usePart(
    ctx.handle as never,
    "previous",
    children === undefined ? { ...rest, ...(onClick ? { onClick } : {}) } : { ...rest, ...(onClick ? { onClick } : {}), children },
    wrapDisabledRender(render) as never,
  );
}

export function CarouselNext({
  render,
  controller,
  children,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  readonly render?: CarouselPartRenderProp;
  readonly controller?: Controller<CarouselApi> | Controller<Record<string, unknown>> | undefined;
}): ReactNode {
  const ctx = useContext(CarouselCompoundContext);
  if (ctx === null) {
    if (controller !== undefined) {
      return createElement(
        "button",
        {
          type: "button",
          "data-part": "next",
          "data-slot": "carousel-next",
          "aria-label": "Next slide",
          ...rest,
          onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
            (controller as { next?: () => void }).next?.();
            onClick?.(event);
          },
        },
        children,
      );
    }
    return CarouselParts.CarouselNext({ render, children, onClick, ...rest } as never);
  }
  return usePart(
    ctx.handle as never,
    "next",
    children === undefined ? { ...rest, ...(onClick ? { onClick } : {}) } : { ...rest, ...(onClick ? { onClick } : {}), children },
    wrapDisabledRender(render) as never,
  );
}

export function CarouselPlayToggle({
  render,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type" | "children"> & {
  readonly render?: CarouselPartRenderProp;
  readonly children?: ReactNode | ((state: { readonly playing: boolean }) => ReactNode);
}): ReactNode {
  const ctx = useContext(CarouselCompoundContext);
  if (ctx === null) {
    const content =
      typeof children === "function" ? children({ playing: false }) : (children ?? "Play");
    return createElement("button", { type: "button", "data-part": "autoplay", ...rest }, content);
  }
  const content =
    typeof children === "function"
      ? children({ playing: ctx.state.playing })
      : children ?? (ctx.state.controlPaused ? "Play" : "Pause");
  return usePart(
    ctx.handle as never,
    "autoplay",
    { ...rest, children: content },
    render as never,
  );
}

export function CarouselIndicatorGroup({
  render,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly render?: CarouselPartRenderProp;
  readonly children?:
    | ReactNode
    | ((state: { readonly pageCount: number; readonly page: number; readonly count: number }) => ReactNode);
}): ReactNode {
  const ctx = useContext(CarouselCompoundContext);
  if (ctx === null) {
    return createElement(
      "div",
      { role: "tablist", "data-part": "dots", ...rest },
      typeof children === "function" ? children({ pageCount: 1, page: 1, count: 1 }) : children,
    );
  }
  const perPage =
    typeof ctx.slidesPerPage === "number" && ctx.slidesPerPage > 0 ? ctx.slidesPerPage : 1;
  const pageCount = Math.max(1, Math.ceil(ctx.state.count / perPage));
  const content =
    typeof children === "function"
      ? children({ pageCount, page: ctx.state.index + 1, count: ctx.state.count })
      : children;
  return usePart(
    ctx.handle as never,
    "dots",
    content === undefined ? rest : { ...rest, children: content },
    render as never,
  );
}

export function CarouselIndicator({
  index,
  page,
  render,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  readonly index?: number | undefined;
  readonly page?: number | undefined;
  readonly render?: CarouselPartRenderProp;
}): ReactNode {
  const ctx = useContext(CarouselCompoundContext);
  const resolvedIndex = index ?? (page !== undefined ? Math.max(0, page - 1) : 0);
  if (ctx === null) {
    return CarouselParts.CarouselDot({ index: resolvedIndex, render, children, ...rest } as never);
  }
  return usePart(
    ctx.handle as never,
    "dot",
    children === undefined ? rest : { ...rest, children },
    render as never,
    { index: resolvedIndex },
  );
}

export function CarouselProgress({
  render,
  children,
  ...rest
}: ComponentPropsWithoutRef<"div"> & { readonly render?: CarouselPartRenderProp }): ReactNode {
  const ctx = useContext(CarouselCompoundContext);
  if (ctx === null) {
    return CarouselParts.CarouselProgress({ render, children, ...rest } as never);
  }
  return usePart(
    ctx.handle as never,
    "progress",
    children === undefined ? rest : { ...rest, children },
    render as never,
  );
}

/** Creates an imperative controller for a `Carousel`. */
export function createCarouselController(): Controller<CarouselApi> {
  return createController<CarouselApi>();
}

