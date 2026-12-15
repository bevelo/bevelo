/**
 * @stable
 */
import { Children, createContext, createElement, isValidElement, useContext, useId, useMemo } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { carouselScrollPrimitive, isDescriptionList } from "@bevelo/core";
import type {
  Child,
  Description,
  CarouselAlign,
  CarouselOrientation,
  CarouselPageChangeDetails,
  CarouselPageChangeReason,
  CarouselPageOptions,
  CarouselPlayingChangeDetails,
  CarouselPlayingChangeReason,
  CarouselPlayingOptions,
  CarouselSlidesPerPage,
  PrimitiveCarouselScrollApi,
  PrimitiveCarouselScrollOptions,
  PrimitiveCarouselScrollState,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNode } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { renderElement, type PartElementProps, type RenderProp } from "./primitive";
import { resolveClassName } from "./state-class";
import { useCollection, useCollectionItem } from "./compound-registry";
import type { CollectionEntry, RegisterEntry } from "./compound-registry";

export type {
  CarouselAlign,
  CarouselOrientation,
  CarouselPageChangeDetails,
  CarouselPageChangeReason,
  CarouselPageOptions,
  CarouselPlayingChangeDetails,
  CarouselPlayingChangeReason,
  CarouselPlayingOptions,
  CarouselSlidesPerPage,
};

const NO_ENTRIES: readonly CollectionEntry[] = [];

/** What a controller reaches: pages and rotation, from anywhere. */
export interface CarouselApi {
  /** The current page, from 1. */
  getPage(): number;
  /** How many pages there are, or null before the slides are measured. */
  getPageCount(): number | null;
  /** Goes to a page, from 1. Returns false when canceled or already there. */
  setPage(page: number, options?: CarouselPageOptions): boolean;
  next(options?: CarouselPageOptions): boolean;
  previous(options?: CarouselPageOptions): boolean;
  canNext(): boolean;
  canPrevious(): boolean;
  /** How far the slides have scrolled, 0 to 1. Also `--carousel-progress` on the root. */
  getProgress(): number;
  isPlaying(): boolean;
  setPlaying(playing: boolean, options?: CarouselPlayingOptions): boolean;
  play(options?: CarouselPlayingOptions): boolean;
  pause(options?: CarouselPlayingOptions): boolean;
}

/** The state `render` functions and state-based class names of the region receive. */
export type CarouselState = {
  readonly page: number;
  readonly pageCount: number | null;
  readonly playing: boolean;
  readonly orientation: CarouselOrientation;
};

type PartRender<State> = RenderProp<PartElementProps<State>, State> | undefined;
type ClassName<State> = string | ((state: State) => string) | undefined;

export type CarouselProps = {
  /** The current page, from 1. Pass it to control the carousel. */
  page?: number;
  /** The page it starts on, from 1, when uncontrolled. */
  defaultPage?: number;
  /** Runs when the page wants to change. `details.reason` says why, and `details.cancel()` stays on the page. */
  onPageChange?: (page: number, details: CarouselPageChangeDetails) => void;
  /** Runs once the slides come to rest on a page, with that page. */
  onPageChangeComplete?: (page: number) => void;
  /** Whether it rotates through the pages on its own. Pass it to control rotation. */
  playing?: boolean;
  /** Whether it starts rotating, when uncontrolled. Not when the user prefers reduced motion. */
  defaultPlaying?: boolean;
  /** Runs when rotation wants to start or stop. Keyboard focus moving in and the user paging stop it. */
  onPlayingChange?: (playing: boolean, details: CarouselPlayingChangeDetails) => void;
  /** How long each page shows while rotating, in ms. Defaults to 5000. */
  interval?: number;
  /** Which way the slides scroll, and which arrow keys page. */
  orientation?: CarouselOrientation;
  /** Where a page lines up in the viewport. */
  align?: CarouselAlign;
  /** How many slides one page holds. `"auto"` fits as many as the viewport shows. */
  slidesPerPage?: CarouselSlidesPerPage;
  /** Whether the slides go round: Next on the last page goes to the first, which comes in after the last. */
  loop?: boolean;
  /** Whether a fast swipe can pass over pages. */
  skipSnaps?: boolean;
  /** Whether swipes and drags coast to wherever they stop instead of a page. */
  dragFree?: boolean;
  /** Whether swiping, dragging and scrolling move the slides. Defaults to true. */
  drag?: boolean;
  /** Whether it stops being a carousel for now, like at a breakpoint where the slides lay out as a grid. */
  disabled?: boolean;
  /** The region's accessible name, when there's no `aria-label`. */
  label?: string;
  /** Text direction for right-to-left layout. */
  dir?: "ltr" | "rtl";
  /** Pages and rotates the carousel from anywhere. Create one with `createCarouselController()`. */
  controller?: Controller<CarouselApi> | undefined;
  /** The parts, or slides: React nodes or render descriptions, one per slide, which get the default controls. */
  children?: ReactNode | readonly Child[];
  className?: ClassName<CarouselState>;
  style?: CSSProperties;
  id?: string;
  /** Replace the region's element. It receives the part's props and state. */
  render?: PartRender<CarouselState>;
  /** The region element. */
  ref?: Ref<HTMLElement> | { current: HTMLElement | null } | null;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type CarouselHandle = HeadlessHandle<PrimitiveCarouselScrollOptions, PrimitiveCarouselScrollState, PrimitiveCarouselScrollApi>;

const CarouselContext = /* @__PURE__ */ createContext<{
  readonly handle: CarouselHandle;
  readonly registerSlide: RegisterEntry<CollectionEntry>;
  readonly slideIndex: ReadonlyMap<string, number>;
  readonly registerIndicator: RegisterEntry<CollectionEntry>;
  readonly indicatorIndex: ReadonlyMap<string, number>;
} | null>(null);

const PART_TYPES = /* @__PURE__ */ new Set<unknown>();

function hasCarouselParts(node: ReactNode): boolean {
  let found = false;
  Children.forEach(node, (child) => {
    if (found || !isValidElement(child)) return;
    if (PART_TYPES.has(child.type)) {
      found = true;
      return;
    }
    const nested = (child.props as { readonly children?: ReactNode } | null)?.children;
    if (nested !== undefined && typeof nested !== "function" && hasCarouselParts(nested)) found = true;
  });
  return found;
}

function countSlides(node: ReactNode): number {
  let count = 0;
  Children.forEach(node, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === CarouselItem) {
      count += 1;
      return;
    }
    const nested = (child.props as { readonly children?: ReactNode } | null)?.children;
    if (nested !== undefined && typeof nested !== "function") count += countSlides(nested);
  });
  return count;
}

/** The host's slides, one node each: description trees converted, JSX as-is. */
function slideContent(children: ReactNode | readonly Child[] | undefined): ReactNode[] {
  if (children === undefined) return [];
  if (isDescriptionList(children)) {
    return (children as readonly Child[]).map((child, index) => descriptionNode(child as Description, index));
  }
  return Children.toArray(children as ReactNode);
}

/** The arrow glyph: decorative, so the button's name is its aria-label. */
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
    createElement("path", { d: direction === "previous" ? "M9.5 3.5 5 8l4.5 4.5" : "M6.5 3.5 11 8l-4.5 4.5" }),
  );
}

/**
 * A region of slides that scroll a page at a time. Name it with `aria-label`.
 * Compose it from the parts, or pass slides as children for the default
 * viewport, Previous, Next and indicators.
 */
export function Carousel(props: CarouselProps): ReactElement {
  const {
    page,
    defaultPage,
    onPageChange,
    onPageChangeComplete,
    playing,
    defaultPlaying,
    onPlayingChange,
    interval,
    orientation,
    align,
    slidesPerPage,
    loop,
    skipSnaps,
    dragFree,
    drag,
    disabled,
    label,
    dir,
    controller,
    children,
    render,
    ref,
    className,
    style,
    ...element
  } = props;

  const composed = !isDescriptionList(children) && hasCarouselParts(children as ReactNode);
  const slides = composed ? [] : slideContent(children);
  const slideRegistry = useCollection(NO_ENTRIES);
  const indicatorRegistry = useCollection(NO_ENTRIES);
  const slideIndex = useMemo(
    () => new Map(slideRegistry.items.map((entry, position) => [entry.value, position])),
    [slideRegistry.items],
  );
  const indicatorIndex = useMemo(
    () => new Map(indicatorRegistry.items.map((entry, position) => [entry.value, position])),
    [indicatorRegistry.items],
  );
  const slideCount = composed
    ? slideRegistry.items.length > 0
      ? slideRegistry.items.length
      : countSlides(children as ReactNode)
    : slides.length;

  const handle = usePrimitive(carouselScrollPrimitive, {
    page,
    defaultPage,
    onPageChange,
    onPageChangeComplete,
    playing,
    defaultPlaying,
    onPlayingChange,
    interval,
    orientation,
    align,
    slidesPerPage,
    loop,
    skipSnaps,
    dragFree,
    drag,
    disabled,
    slideCount,
  } as Partial<PrimitiveCarouselScrollOptions>) as unknown as CarouselHandle;
  useControllerAttach(controller, handle.api as unknown as CarouselApi);

  const ariaLabel = element["aria-label"] ?? (element["aria-labelledby"] === undefined ? label : undefined);
  const content = composed
    ? (children as ReactNode)
    : [
        createElement(
          CarouselViewport,
          { key: "viewport" },
          createElement(
            CarouselContent,
            null,
            slides.map((slide, index) => createElement(CarouselItem, { key: index }, slide)),
          ),
        ),
        createElement(CarouselPrevious, { key: "previous", "aria-label": "Previous slide" }, chevron("previous")),
        createElement(CarouselNext, { key: "next", "aria-label": "Next slide" }, chevron("next")),
        playing !== undefined || defaultPlaying !== undefined
          ? createElement(CarouselPlayToggle, {
              key: "play",
              children: (state: CarouselPlayToggleState) => (state.playing ? "Pause" : "Play"),
            })
          : null,
        createElement(
          CarouselIndicatorGroup,
          { key: "indicators", "aria-label": "Choose a slide" },
          slides.map((_, index) => createElement(CarouselIndicator, { key: index, "aria-label": "Slide " + String(index + 1) })),
        ),
      ];

  const root = usePart(
    handle,
    "root",
    {
      ...element,
      ...(ariaLabel === undefined ? {} : { "aria-label": ariaLabel }),
      ...(dir === undefined ? {} : { dir }),
      className,
      style,
      ref,
      children: content,
    },
    render,
  ) as ReactElement;

  return createElement(
    CarouselContext.Provider,
    {
      value: {
        handle,
        registerSlide: slideRegistry.register,
        slideIndex,
        registerIndicator: indicatorRegistry.register,
        indicatorIndex,
      },
    },
    root,
  );
}

type DivPartProps<State> = Omit<ComponentPropsWithoutRef<"div">, "className" | "children"> & {
  readonly className?: ClassName<State>;
  readonly render?: PartRender<State>;
  readonly children?: ReactNode;
};

type ButtonPartProps<State> = Omit<ComponentPropsWithoutRef<"button">, "type" | "className" | "children"> & {
  readonly className?: ClassName<State>;
  readonly render?: PartRender<State>;
  readonly children?: ReactNode | ((state: State) => ReactNode);
};

function useCarousel(part: string) {
  const context = useContext(CarouselContext);
  if (context === null) throw new Error(part + " must be inside a Carousel.");
  return context;
}

export type CarouselViewportState = { readonly orientation: CarouselOrientation; readonly dragging: boolean };

/** The scrolling window onto the slides. Touch, wheels and keys scroll it natively. */
export function CarouselViewport({ render, ...rest }: DivPartProps<CarouselViewportState>): ReactNode {
  const { handle } = useCarousel("CarouselViewport");
  return usePart(handle, "viewport", rest, render);
}

export type CarouselContentState = { readonly orientation: CarouselOrientation };

/** The row, or column, of slides inside the viewport. */
export function CarouselContent({ render, ...rest }: DivPartProps<CarouselContentState>): ReactNode {
  const { handle } = useCarousel("CarouselContent");
  return usePart(handle, "content", rest, render);
}

export type CarouselItemState = { readonly index: number; readonly active: boolean; readonly count: number };

/** One slide. It's labelled "1 of 5" unless it has an `aria-label`, and inert while out of view. */
export function CarouselItem({
  render,
  children,
  ...rest
}: Omit<DivPartProps<CarouselItemState>, "children"> & {
  readonly children?: ReactNode | ((state: CarouselItemState) => ReactNode);
}): ReactNode {
  const context = useCarousel("CarouselItem");
  const token = useId();
  const ref = useCollectionItem(context.registerSlide, { value: token });
  const index = context.slideIndex.get(token) ?? 0;
  let content = children as ReactNode;
  if (typeof children === "function") {
    const state = context.handle.instance.get();
    content = children({
      index,
      active: state.pages[state.page - 1]?.includes(index) === true,
      count: state.pageCount === null ? state.slideCount : state.pages.flat().length,
    });
  }
  return usePart(
    context.handle,
    "item",
    { ...rest, ref, ...(content === undefined ? {} : { children: content }) },
    render,
    { index },
  );
}

export type CarouselStepState = { readonly disabled: boolean };

type StepProps = ButtonPartProps<CarouselStepState> & {
  /** The carousel this part drives when it isn't inside one. */
  readonly controller?: Controller<CarouselApi> | undefined;
};

function stepPart(part: "previous" | "next", Name: string) {
  return function CarouselStep({ controller, render, children, onClick, ...rest }: StepProps): ReactNode {
    const context = useContext(CarouselContext);
    if (context === null) {
      if (controller === undefined) throw new Error(Name + " must be inside a Carousel, or take a controller.");
      return createElement(
        "button",
        {
          type: "button",
          "data-part": part,
          "data-slot": "carousel-" + part,
          ...rest,
          onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
            onClick?.(event);
            if (event.defaultPrevented) return;
            controller[part]({ reason: part === "next" ? "next-press" : "previous-press", event: event.nativeEvent });
          },
        },
        typeof children === "function" ? children({ disabled: false }) : children,
      );
    }
    const state = context.handle.instance.get();
    const content = typeof children === "function" ? children({ disabled: !stepState(state, part === "next" ? 1 : -1) }) : children;
    return usePart(
      context.handle,
      part,
      { ...rest, ...(onClick === undefined ? {} : { onClick }), ...(content === undefined ? {} : { children: content }) },
      render,
    );
  };
}

function stepState(state: PrimitiveCarouselScrollState, by: 1 | -1): boolean {
  if (state.pageCount === null) return by === 1 || state.page > 1;
  const next = state.page + by;
  return state.loop ? state.pageCount > 1 : next >= 1 && next <= state.pageCount;
}

/** Goes to the previous page. `aria-disabled` on the first page without `loop`, where it stays focusable. */
export const CarouselPrevious = stepPart("previous", "CarouselPrevious");

/** Goes to the next page. `aria-disabled` on the last page without `loop`, where it stays focusable. */
export const CarouselNext = stepPart("next", "CarouselNext");

export type CarouselPlayToggleState = { readonly playing: boolean; readonly paused: boolean };

/** Starts and stops rotation. Label it from `playing` in its state, as the carousel pattern asks. */
export function CarouselPlayToggle({ render, children, ...rest }: ButtonPartProps<CarouselPlayToggleState>): ReactNode {
  const { handle } = useCarousel("CarouselPlayToggle");
  const state = handle.instance.get();
  const content =
    typeof children === "function"
      ? children({ playing: state.playing, paused: state.paused })
      : children ?? (state.playing ? "Pause" : "Play");
  return usePart(handle, "play-toggle", { ...rest, children: content }, render);
}

export type CarouselIndicatorGroupState = { readonly page: number; readonly pageCount: number | null };

/** The indicators, as a tablist with one tab stop. Its children can be a function of the state. */
export function CarouselIndicatorGroup({
  render,
  children,
  className,
  ...rest
}: Omit<DivPartProps<CarouselIndicatorGroupState>, "children"> & {
  readonly children?: ReactNode | ((state: CarouselIndicatorGroupState) => ReactNode);
}): ReactNode {
  const context = useContext(CarouselContext);
  if (context === null) {
    // Outside its carousel, the group is a plain element until a controller's
    // carousel mounts; the sibling kit renders the same fallback.
    const fallbackState: CarouselIndicatorGroupState = { page: 1, pageCount: null };
    const content = typeof children === "function" ? children(fallbackState) : children;
    return renderElement(
      "div",
      {
        "data-part": "indicator-group",
        "data-slot": "carousel-indicator-group",
        ...rest,
        ...(className === undefined ? {} : { className: resolveClassName(className, fallbackState) }),
        ...(content === undefined ? {} : { children: content }),
      },
      render,
      fallbackState,
    );
  }
  const state = context.handle.instance.get();
  const content = typeof children === "function" ? children({ page: state.page, pageCount: state.pageCount }) : children;
  return usePart(
    context.handle,
    "indicator-group",
    content === undefined ? rest : { ...rest, children: content },
    render,
  );
}

export type CarouselIndicatorState = { readonly page: number; readonly selected: boolean };

/** Shows a page and goes to it. Indicators past the page count hide themselves. */
export function CarouselIndicator({
  page,
  render,
  className,
  children,
  ...rest
}: ButtonPartProps<CarouselIndicatorState> & {
  /** The page it shows and selects, from 1. Inferred from the indicators' order when left out. */
  readonly page?: number | undefined;
}): ReactNode {
  const context = useContext(CarouselContext);
  const token = useId();
  const ref = useCollectionItem(context?.registerIndicator ?? undefined, { value: token });
  if (context === null) {
    // Inside a group outside its carousel: a plain button, as in the sibling kit.
    const resolved = page ?? 0;
    const fallbackState: CarouselIndicatorState = { page: resolved, selected: false };
    const content = typeof children === "function" ? children(fallbackState) : children;
    return renderElement(
      "button",
      {
        type: "button",
        "data-part": "indicator",
        "data-slot": "carousel-indicator",
        ...rest,
        ...(className === undefined ? {} : { className: resolveClassName(className, fallbackState) }),
        ...(content === undefined ? {} : { children: content }),
      },
      render,
      fallbackState,
    );
  }
  const resolved = page ?? (context.indicatorIndex.get(token) ?? 0) + 1;
  const state = context.handle.instance.get();
  const content = typeof children === "function" ? children({ page: resolved, selected: resolved === state.page }) : children;
  return usePart(
    context.handle,
    "indicator",
    { ...rest, ref, ...(className === undefined ? {} : { className }), ...(content === undefined ? {} : { children: content }) },
    render,
    { index: resolved - 1 },
  );
}

/** A bar for the slides' progress. Style it from `--carousel-progress` on the carousel. */
export function CarouselProgress(props: ComponentPropsWithoutRef<"div">): ReactNode {
  useCarousel("CarouselProgress");
  return createElement("div", { "aria-hidden": "true", "data-part": "progress", "data-slot": "carousel-progress", ...props });
}

for (const part of [
  CarouselViewport,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
  CarouselPlayToggle,
  CarouselIndicatorGroup,
  CarouselIndicator,
  CarouselProgress,
]) {
  PART_TYPES.add(part);
}

/** Creates a controller that pages and rotates a `Carousel` from anywhere. */
export function createCarouselController(): Controller<CarouselApi> {
  return createController<CarouselApi>();
}

// The compatibility names for this entry.
export * from "./compat/carousel";
