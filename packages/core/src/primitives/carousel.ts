// A carousel on the headless kernel.
//
// The model is the legacy component's, ported: an index that wraps with `loop`
// or refuses at the ends without it, a track percentage that is a value of its
// own (an interrupted slide resumes from where the last frame left it, never
// from the index), autoplay as a state derived from reference-counted pause
// reasons, and a swipe that is recognised only along the slides' axis.
//
// Two things stay in the adapter because the kernel has no element and no
// clock:
//
// - the motion frames. The track's `percent` is state here; the adapter runs
//   @bevelo/motion's `animate` from the current percent to the new index and
//   writes each frame through `api.setPercent`. A drag sets `dragging`, which is
//   the adapter's signal to stop the motion and let the pointer own the track;
//   clearing it is the signal to settle back to the slide on screen.
// - the autoplay timer. `playing` is state, and the adapter schedules one
//   timeout per `playing`/`index` change and calls `api.tick()`. A tick that is
//   refused at the end (no loop) changes no state, so nothing reschedules:
//   autoplay stops where the slides stop.
//
// The pointer maths reads the event's own elements: the nearest
// `[data-part="viewport"]` supplies the slide extent (the one fact only layout
// knows) and the nearest `[data-part="region"]` is the element that takes
// pointer capture once the gesture is known to be a slide. Capture on press was
// rejected by the legacy component and stays rejected: capturing on pointerdown
// retargets pointerup, so a click on the previous/next buttons or a dot never
// reaches the button.
//
// Parts: region (the root), viewport, track, slide (per index), tile (per
// index), previous, next, autoplay, dots, dot (per index) and progress. The
// repeated parts are addressed with `{ index }`; the adapter renders one per
// slide.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import {
  carouselCaptureProbe,
  carouselMovementWithinProbe,
  carouselReleaseProbe,
  carouselViewportProbe,
} from "../bindings/domain-behavior";
import { createGestureRecognizer } from "@bevelo/dnd";
import type { GestureEvent, SwipeDirection } from "@bevelo/dnd";
import {
  dragPoint,
  idleSession,
  reduceSession,
  sessionValue,
} from "../foundation/direct-manipulation";
import type { ManipulationSession, Point, SessionOptions } from "../foundation/direct-manipulation";
import { inputKeyStroke, inputPointer, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import type { CarouselReason } from "./carousel-logic";

export type PrimitiveCarouselPauseReason = "focus" | "hover" | "manual" | "gesture";

export type PrimitiveCarouselOptions = {
  /** Slides declared by the host; 0 means "as many children as were passed". */
  slideCount?: number;
  /** How many slide children the adapter counted, when `slideCount` is 0. */
  childCount?: number;
  /** A present value makes the slide controlled. */
  index?: number;
  /** The slide to start on when the host does not control it. */
  defaultIndex?: number;
  loop?: boolean;
  orientation?: "horizontal" | "vertical";
  /** Whether a swipe along the slides' axis moves them; false opts out. */
  swipe?: boolean;
  /** The region's accessible name. */
  label?: string;
  /** Autoplay interval in milliseconds; 0 (the default) means no autoplay. */
  autoplayMs?: number;
  /** The user's motion preference, read by the adapter and folded into playing. */
  reducedMotion?: boolean;
  /** Reports every index change the component made. */
  onChange?: (index: number) => void;
  /** Older name for `onChange`; folded by the kernel, one call per change. */
  onIndexChange?: (index: number) => void;
  /** Adapter-owned measurement of one slide's extent for the input's viewport. */
  measureViewport?: (input: unknown, vertical: boolean) => number;
  /** Adapter-owned capture of the carousel region for an active drag. */
  captureRegion?: (input: unknown) => void;
  /** Adapter-owned release of the carousel region's capture. */
  releaseRegion?: (input: unknown) => void;
  /** Adapter-owned probe reporting whether focus/pointer movement stays inside the region. */
  movementWithinRegion?: (input: unknown) => boolean;
};

export type PrimitiveCarouselState = {
  /** The raw index; a controlled prop wins on every read. */
  index: number;
  count: number;
  /** The track's offset, in percent of one slide. */
  percent: number;
  playing: boolean;
  /** Why autoplay is holding still; each reason is added and removed on its own. */
  reasons: readonly PrimitiveCarouselPauseReason[];
  manualPaused: boolean;
  /** What the play/pause control reports: the user's choice, not the moment. */
  controlPaused: boolean;
  /** True once a swipe has taken the track over; the motion's stop signal. */
  dragging: boolean;
};

export type PrimitiveCarouselApi = {
  /** The slide on screen, after controlled and clamped resolution. */
  index(): number;
  count(): number;
  next(reason?: CarouselReason): boolean;
  previous(reason?: CarouselReason): boolean;
  /** Jumps to a slide; out-of-range indexes clamp. */
  go(index: number, reason?: CarouselReason): boolean;
  isPlaying(): boolean;
  /** Adds or removes one pause reason; autoplay only resumes when none hold it. */
  setReason(reason: PrimitiveCarouselPauseReason, active: boolean): void;
  /** The play/pause control's press: toggles the manual reason only. */
  toggleAutoplay(): void;
  /** One autoplay tick; a no-op unless the carousel is playing. */
  tick(): void;
  /** Writes the track's rendered percentage; the adapter's motion frames use it. */
  setPercent(percent: number): void;
  beginDrag(event: unknown): void;
  /** Returns true while the gesture owns the track (active, not pending). */
  moveDrag(event: unknown): boolean;
  endDrag(event: unknown, cancelled: boolean): void;
};

/** How far a press may travel along the slides' axis before it is a swipe. */
const SWIPE_INTENT_SLOP = 8;
/** Percent of travel one drag may give the track: one whole slide, either way. */
const SWIPE_TRAVEL = 100;
const SWIPE_SESSION: SessionOptions = { slop: SWIPE_INTENT_SLOP };

function clampIndex(value: number, count: number): number {
  if (count <= 0) return 0;
  const floored = Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.min(Math.max(floored, 0), count - 1);
}

function countOf(options: PrimitiveCarouselOptions): number {
  const declared = Number.isFinite(options.slideCount ?? 0) ? Math.floor(options.slideCount ?? 0) : 0;
  if (declared > 0) return declared;
  const children = Number.isFinite(options.childCount ?? 0) ? Math.floor(options.childCount ?? 0) : 0;
  return Math.max(0, children);
}

function playingOf(
  options: PrimitiveCarouselOptions,
  reasons: readonly PrimitiveCarouselPauseReason[],
): boolean {
  return (options.autoplayMs ?? 0) > 0 && options.reducedMotion !== true && reasons.length === 0;
}

function controlPausedOf(
  options: PrimitiveCarouselOptions,
  reasons: readonly PrimitiveCarouselPauseReason[],
): boolean {
  return (
    reasons.includes("manual") ||
    options.reducedMotion === true ||
    !((options.autoplayMs ?? 0) > 0)
  );
}

function verticalOf(options: PrimitiveCarouselOptions): boolean {
  return options.orientation === "vertical";
}

function swipeDirections(options: PrimitiveCarouselOptions): readonly SwipeDirection[] {
  return verticalOf(options) ? ["up", "down"] : ["left", "right"];
}

function pointOf(event: { readonly clientX: number; readonly clientY: number }): Point {
  return { x: event.clientX, y: event.clientY };
}

function sample(
  type: GestureEvent["type"],
  event: { readonly pointerId: number; readonly clientX: number; readonly clientY: number; readonly timeStamp: number },
): GestureEvent {
  return {
    type,
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    time: event.timeStamp,
  };
}

/**
 * Where the track sits, in percent, after a move from the press at `origin`.
 *
 * The track is a one-dimensional drag, so the foundation computes it: the axis
 * lock discards the cross-axis part of a gesture, and the bounds stop the
 * travel one whole slide from the point the drag took over.
 */
function trackPercent(
  base: number,
  origin: Point,
  at: Point,
  extent: number,
  vertical: boolean,
): number {
  if (extent <= 0) return base;
  const scale = 100 / extent;
  const moved = dragPoint(
    vertical ? { x: 0, y: base } : { x: base, y: 0 },
    { x: (origin.x - at.x) * scale, y: (origin.y - at.y) * scale },
    {
      axis: vertical ? "y" : "x",
      bounds: vertical
        ? { x: 0, y: base - SWIPE_TRAVEL, width: 0, height: SWIPE_TRAVEL * 2 }
        : { x: base - SWIPE_TRAVEL, y: 0, width: SWIPE_TRAVEL * 2, height: 0 },
    },
  );
  return vertical ? moved.y : moved.x;
}

interface CarouselDrag {
  readonly pointerId: number;
  /** Percent the track had when the drag took over; undefined until it does. */
  basePercent: number | undefined;
  session: ManipulationSession<number>;
  readonly recognizer: ReturnType<typeof createGestureRecognizer>;
}

/** The percentage the track is rendered at, formatted the legacy way. */
function percentOffset(percent: number): string {
  return percent === 0 ? "0%" : String(-percent) + "%";
}

export const carouselPrimitive = definePrimitive<
  PrimitiveCarouselOptions,
  PrimitiveCarouselState,
  PrimitiveCarouselApi
>({
  name: "carousel",
  defaults: {
    slideCount: 0,
    childCount: 0,
    defaultIndex: 0,
    loop: false,
    orientation: "horizontal",
    swipe: true,
    label: "Carousel",
    autoplayMs: 0,
  },
  options: {
    slideCount: "number",
    childCount: "number",
    index: "number",
    defaultIndex: "number",
    loop: "boolean",
    orientation: "string",
    swipe: "boolean",
    label: "string",
    autoplayMs: "number",
    reducedMotion: "boolean",
    onChange: "callback",
    onIndexChange: "callback",
    measureViewport: "callback",
    captureRegion: "callback",
    releaseRegion: "callback",
    movementWithinRegion: "callback",
  },
  controlled: ["index"],
  aliasedAs: { onChange: ["onIndexChange"] },
  state: (options) => {
    const count = countOf(options);
    const start = clampIndex(options.index ?? options.defaultIndex ?? 0, count);
    const reasons: readonly PrimitiveCarouselPauseReason[] = [];
    return {
      index: start,
      count,
      percent: start * 100,
      playing: playingOf(options, reasons),
      reasons,
      manualPaused: false,
      controlPaused: controlPausedOf(options, reasons),
      dragging: false,
    };
  },
  sync: (options, state) => {
    const count = countOf(options);
    const reasons = state.reasons;
    const next: Partial<PrimitiveCarouselState> = {
      count,
      playing: playingOf(options, reasons),
      controlPaused: controlPausedOf(options, reasons),
    };
    // The uncontrolled index is clamped when the slide range shrinks. A
    // controlled index is the host's; `sync` must not overwrite it (and the
    // kernel refuses the write anyway).
    if (options.index === undefined) {
      const clamped = clampIndex(state.index, count);
      if (clamped !== state.index) {
        next.index = clamped;
      }
    }
    return next;
  },
  api: ({ get, set, options, emit }) => {
    let drag: CarouselDrag | undefined;

    const resolved = (): number => clampIndex(options().index ?? get().index, get().count);

    const goTo = (target: number, reason: CarouselReason): boolean => {
      const count = get().count;
      if (count <= 0) return false;
      const current = resolved();
      const next = clampIndex(target, count);
      if (next === current) return false;
      // A controlled carousel refuses the write (the kernel latches `index`);
      // the host still hears the change and decides the next prop.
      set({ index: next });
      emit("onChange", next);
      // The reason is this component's vocabulary, not a reported value: the
      // callback carries the index alone, as it always has.
      void reason;
      return true;
    };

    const next = (reason: CarouselReason = "imperative"): boolean => {
      const count = get().count;
      if (count <= 1) return false;
      const current = resolved();
      const loop = options().loop === true;
      if (!loop && current >= count - 1) return false;
      return goTo(loop ? (current + 1) % count : current + 1, reason);
    };

    const previous = (reason: CarouselReason = "imperative"): boolean => {
      const count = get().count;
      if (count <= 1) return false;
      const current = resolved();
      const loop = options().loop === true;
      if (!loop && current <= 0) return false;
      return goTo(loop ? (current - 1 + count) % count : current - 1, reason);
    };

    const setReason = (reason: PrimitiveCarouselPauseReason, active: boolean): void => {
      const reasons = get().reasons;
      if (reasons.includes(reason) === active) return;
      const nextReasons = active
        ? [...reasons, reason]
        : reasons.filter((entry) => entry !== reason);
      const current = options();
      set({
        reasons: nextReasons,
        playing: playingOf(current, nextReasons),
        manualPaused: nextReasons.includes("manual"),
        controlPaused: controlPausedOf(current, nextReasons),
      });
    };

    return {
      index: resolved,
      count: () => get().count,
      next,
      previous,
      go(index, reason = "imperative") {
        return goTo(index, reason);
      },
      isPlaying: () => get().playing,
      setReason,
      toggleAutoplay() {
        if (!((options().autoplayMs ?? 0) > 0)) return;
        // Toggling the manual reason, never the machine's momentary state: focus
        // or hover may have paused the carousel a moment before the press.
        setReason("manual", !get().manualPaused);
      },
      tick() {
        if (!get().playing) return;
        next("autoplay");
      },
      setPercent(percent) {
        if (!Number.isFinite(percent)) return;
        set({ percent });
      },
      beginDrag(input) {
        const event = inputPointer(input);
        if (event === undefined) return;
        const current = options();
        if (current.swipe === false) return;
        if (drag !== undefined || get().count <= 1) return;
        // One gesture at a time: a second finger is ignored rather than joined.
        if (event.isPrimary === false) return;
        if (event.pointerType === "mouse" && event.button !== 0) return;
        const percent = get().percent;
        const at = pointOf(event);
        drag = {
          pointerId: event.pointerId,
          basePercent: undefined,
          session: reduceSession(
            idleSession(percent),
            { type: "press", pointerId: event.pointerId, at, value: percent },
            SWIPE_SESSION,
          ),
          recognizer: createGestureRecognizer({ axes: swipeDirections(current) }),
        };
        drag.recognizer.handle(sample("down", event));
      },
      moveDrag(input) {
        const event = inputPointer(input);
        const active = drag;
        if (event === undefined || active === undefined || event.pointerId !== active.pointerId) return false;
        const current = options();
        if (current.swipe === false) return false;
        active.recognizer.handle(sample("move", event));
        const session = active.session;
        if (session.phase !== "pending" && session.phase !== "active") return false;
        const at = pointOf(event);
        const origin = session.origin;
        const vertical = verticalOf(current);
        const dx = at.x - origin.x;
        const dy = at.y - origin.y;
        // The session measures travel along the axis the slides own, so the
        // point handed to it is the pointer projected onto that axis.
        const travel: Point = vertical ? { x: origin.x, y: at.y } : { x: at.x, y: origin.y };
        const base = active.basePercent ?? get().percent;
        const extent = carouselViewportProbe(current, input, vertical);
        const nextPercent = trackPercent(base, origin, at, extent, vertical);
        active.session = reduceSession(
          session,
          { type: "move", pointerId: event.pointerId, at: travel, value: nextPercent },
          SWIPE_SESSION,
        );
        if (active.session.phase !== "active") return false;
        if (active.basePercent === undefined) {
          // The first move past the slop decides which axis owns the gesture.
          const along = vertical ? dy : dx;
          const across = vertical ? dx : dy;
          if (Math.abs(along) <= Math.abs(across)) {
            // The page owns this gesture: a cancel, not a live manipulation.
            active.session = reduceSession(
              active.session,
              { type: "cancel", pointerId: event.pointerId },
              SWIPE_SESSION,
            );
            return false;
          }
          active.basePercent = base;
          // Now that this is a slide and not a press, capture the pointer so the
          // drag keeps tracking outside the region.
          carouselCaptureProbe(current, input);
          setReason("gesture", true);
          set({ dragging: true });
        }
        preventInputDefault(input);
        set({ percent: sessionValue(active.session) });
        return true;
      },
      endDrag(input, cancelled) {
        const event = inputPointer(input);
        const active = drag;
        if (event === undefined || active === undefined || event.pointerId !== active.pointerId) return;
        drag = undefined;
        carouselReleaseProbe(options(), input);
        if (cancelled) {
          active.recognizer.handle(sample("cancel", event));
        } else {
          const result = active.recognizer.handle(sample("up", event));
          // A swipe across the axis was filtered out by the recogniser's axes,
          // so only an allowed direction can get here.
          if (result?.kind === "swipe" && result.direction !== undefined) {
            const vertical = verticalOf(options());
            const forward = vertical ? result.direction === "up" : result.direction === "left";
            if (forward) {
              next("swipe");
            } else {
              previous("swipe");
            }
          }
        }
        setReason("gesture", false);
        // Clearing the flag is also the adapter's signal to settle the track
        // back to the slide on screen when the swipe did not move the slides.
        set({ dragging: false });
      },
    };
  },
  slots: (_state, options) => {
    const vertical = (): boolean => verticalOf(options);

    const progressOf = (index: number, count: number): number =>
      count <= 1 ? 0 : options.loop === true ? index / count : index / (count - 1);

    return {
      root: {
        tag: "div",
        role: "region",
        selects: (current, currentOptions) => [
          clampIndex(currentOptions.index ?? current.index, current.count),
          current.count,
          current.playing,
          currentOptions.loop,
          currentOptions.swipe,
          currentOptions.orientation,
          currentOptions.label,
        ],
        state: (current) => ({
          index: clampIndex(options.index ?? current.index, current.count),
          count: current.count,
          percent: current.percent,
          playing: current.playing,
          paused: !current.playing,
          controlPaused: current.controlPaused,
          manualPaused: current.manualPaused,
          reasons: current.reasons,
          dragging: current.dragging,
          orientation: vertical() ? "vertical" : "horizontal",
          loop: options.loop === true,
          swipe: options.swipe !== false,
          progress: progressOf(clampIndex(options.index ?? current.index, current.count), current.count),
        }),
        attrs: (current): Record<string, AttrValue> => {
          const index = clampIndex(options.index ?? current.index, current.count);
          const touchAction =
            options.swipe === false ? undefined : vertical() ? "pan-x" : "pan-y";
          const style = [
            "position: relative",
            "overflow: hidden",
            touchAction === undefined ? undefined : "touch-action: " + touchAction,
            // How far through the slides the carousel is, for the progress bar
            // and any host bar its own CSS draws. It is a custom property, which
            // a description tree cannot carry, so it is written with the style.
            "--carousel-progress: " + progressOf(index, current.count).toFixed(4),
          ]
            .filter((part) => part !== undefined)
            .join("; ");
          return {
            role: "region",
            "aria-roledescription": "carousel",
            "aria-label": options.label ?? "Carousel",
            tabindex: 0,
            "data-index": index,
            "data-count": current.count,
            "data-orientation": vertical() ? "vertical" : "horizontal",
            "data-state": current.playing ? "playing" : "paused",
            "data-loop": options.loop === true ? "" : undefined,
            "data-swipe": options.swipe === false ? undefined : "",
            "data-part": "region",
            "data-slot": "carousel",
            style,
          };
        },
        on: (_current, currentOptions, ctx): Record<string, (event: unknown) => void> => ({
          keydown: (event) => {
            const stroke = inputKeyStroke(event);
            if (stroke === undefined) return;
            const isVertical = vertical();
            if (stroke.key === (isVertical ? "ArrowDown" : "ArrowRight")) {
              ctx.api.next("keyboard");
            } else if (stroke.key === (isVertical ? "ArrowUp" : "ArrowLeft")) {
              ctx.api.previous("keyboard");
            } else if (stroke.key === "Home") {
              ctx.api.go(0, "keyboard");
            } else if (stroke.key === "End") {
              ctx.api.go(ctx.api.count() - 1, "keyboard");
            } else {
              return;
            }
            preventInputDefault(event);
          },
          pointerdown: (event) => ctx.api.beginDrag(event),
          pointermove: (event) => {
            ctx.api.moveDrag(event);
          },
          pointerup: (event) => ctx.api.endDrag(event, false),
          pointercancel: (event) => ctx.api.endDrag(event, true),
          focusin: () => ctx.api.setReason("focus", true),
          focusout: (event) => {
            if (carouselMovementWithinProbe(currentOptions, event)) {
              return;
            }
            ctx.api.setReason("focus", false);
          },
          pointerenter: () => ctx.api.setReason("hover", true),
          pointerleave: () => ctx.api.setReason("hover", false),
        }),
      },
      viewport: {
        tag: "div",
        state: (current) => ({ percent: current.percent, dragging: current.dragging }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "viewport",
          "data-slot": "carousel-viewport",
          style: "overflow: hidden",
        }),
      },
      track: {
        tag: "div",
        selects: (current, currentOptions) => [current.percent, currentOptions.orientation],
        state: (current) => ({ percent: current.percent, index: current.index }),
        attrs: (current): Record<string, AttrValue> => ({
          "data-part": "track",
          "data-slot": "carousel-content",
          style: [
            "display: flex",
            "flex-direction: " + (vertical() ? "column" : "row"),
            "height: 100%",
            "will-change: transform",
            "transform: translate" +
              (vertical() ? "Y(" : "X(") +
              percentOffset(current.percent) +
              ")",
          ].join("; "),
        }),
      },
      slide: {
        tag: "div",
        role: "group",
        selects: (current, currentOptions, address) => [
          clampIndex(currentOptions.index ?? current.index, current.count) === (address.index ?? 0),
          current.count,
          currentOptions.orientation,
        ],
        when: (current, _options, address) => (address.index ?? 0) < current.count,
        state: (current, _options, address) => {
          const index = address.index ?? 0;
          const active = index === clampIndex(options.index ?? current.index, current.count);
          return { index, active, state: active ? "active" : "inactive" };
        },
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          const active = index === clampIndex(options.index ?? current.index, current.count);
          return {
            role: "group",
            "aria-roledescription": "slide",
            "aria-label": String(index + 1) + " of " + String(current.count),
            "aria-hidden": active ? undefined : "true",
            // aria-hidden hides the slide from a screen reader; inert is what
            // also stops Tab reaching the controls inside it. `true` is a
            // property under Solid (which reflects it to the attribute in a
            // browser) and a boolean attribute under React.
            inert: active ? undefined : true,
            "data-index": index,
            "data-part": "slide",
            "data-slot": "carousel-item",
            "data-active": active ? "" : undefined,
            style: vertical()
              ? "flex: 0 0 100%; height: 100%"
              : "flex: 0 0 100%; width: 100%",
          };
        },
      },
      tile: {
        tag: "div",
        when: (current, _options, address) => (address.index ?? 0) < current.count,
        state: (_current, _options, address) => ({ index: address.index ?? 0 }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "tile",
          "data-slot": "tile",
        }),
      },
      previous: {
        tag: "button",
        state: (current) => {
          const index = clampIndex(options.index ?? current.index, current.count);
          return { index, atStart: options.loop !== true && index === 0 };
        },
        attrs: (current): Record<string, AttrValue> => {
          const index = clampIndex(options.index ?? current.index, current.count);
          const atStart = options.loop !== true && index === 0;
          return {
            type: "button",
            "aria-label": "Previous slide",
            "data-part": "previous",
            "data-slot": "carousel-previous",
            "data-disabled": atStart ? "" : undefined,
            disabled: atStart ? true : undefined,
          };
        },
        on: (_current, _options, ctx): Record<string, (event: unknown) => void> => ({
          click: () => ctx.api.previous("previous"),
        }),
      },
      next: {
        tag: "button",
        state: (current) => {
          const index = clampIndex(options.index ?? current.index, current.count);
          return { index, atEnd: options.loop !== true && index === Math.max(0, current.count - 1) };
        },
        attrs: (current): Record<string, AttrValue> => {
          const index = clampIndex(options.index ?? current.index, current.count);
          const atEnd = options.loop !== true && index === Math.max(0, current.count - 1);
          return {
            type: "button",
            "aria-label": "Next slide",
            "data-part": "next",
            "data-slot": "carousel-next",
            "data-disabled": atEnd ? "" : undefined,
            disabled: atEnd ? true : undefined,
          };
        },
        on: (_current, _options, ctx): Record<string, (event: unknown) => void> => ({
          click: () => ctx.api.next("next"),
        }),
      },
      autoplay: {
        tag: "button",
        when: () => (options.autoplayMs ?? 0) > 0,
        state: (current) => ({
          paused: current.controlPaused,
          state: current.controlPaused ? "paused" : "playing",
          label: current.controlPaused ? "Play" : "Pause",
        }),
        attrs: (current): Record<string, AttrValue> => ({
          type: "button",
          // The visible word and the accessible name are the same: a play/pause
          // control should not be an icon with a name only a screen reader hears.
          "aria-label": current.controlPaused ? "Play" : "Pause",
          "data-part": "autoplay",
          "data-slot": "carousel-play-toggle",
          "data-state": current.controlPaused ? "paused" : "playing",
        }),
        on: (_current, _options, ctx): Record<string, (event: unknown) => void> => ({
          click: () => ctx.api.toggleAutoplay(),
        }),
      },
      dots: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "dots",
          "data-slot": "carousel-indicator-group",
          role: "group",
          "aria-label": "Choose a slide",
        }),
      },
      dot: {
        tag: "button",
        when: (current, _options, address) => (address.index ?? 0) < current.count,
        state: (current, _options, address) => {
          const index = address.index ?? 0;
          const active = index === clampIndex(options.index ?? current.index, current.count);
          return { index, active };
        },
        attrs: (current, _options, address): Record<string, AttrValue> => {
          const index = address.index ?? 0;
          const active = index === clampIndex(options.index ?? current.index, current.count);
          return {
            type: "button",
            "aria-label": "Go to slide " + String(index + 1),
            "aria-current": active ? "true" : undefined,
            "data-index": index,
            "data-active": active ? "" : undefined,
            "data-part": "dot",
            "data-slot": "carousel-indicator",
          };
        },
        on: (_current, _options, ctx, address): Record<string, (event: unknown) => void> => ({
          click: () => ctx.api.go(address.index ?? 0, "dot"),
        }),
      },
      progress: {
        tag: "div",
        state: (current) => ({
          progress: progressOf(clampIndex(options.index ?? current.index, current.count), current.count),
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "progress",
          "data-slot": "bar",
          "aria-hidden": "true",
        }),
      },
    };
  },
});
