// A carousel: slides on one axis, moved by arrows, dots, the keyboard, a swipe
// and an optional timer.
//
// Three inputs are injected because this component must stay deterministic:
// the motion frames (`scheduler`), the autoplay delays (`schedule`) and the
// reduced-motion answer (`reducedMotion`, defaulting to the platform's media
// query). Nothing here reads a clock or `matchMedia` directly, which is why a
// test can advance the slide animation frame by frame and fire the autoplay
// timer by hand.
//
// Decisions:
//
// 1. The track is translated, not the slides faded, and the translation is driven
//    by @ui-kit/motion's `animate` so reduced motion ends the motion synchronously
//    at the target. The track's percentage offset is the component's state: an
//    interrupted slide resumes from the value the last frame wrote, never from
//    the index, so a fast double-advance does not jump.
// 2. The region is the single interactive surface (tabindex 0) and the buttons
//    are ordinary controls; arrow keys follow the axis, Home/End jump to the
//    ends. The arrows are disabled at the ends when `loop` is false rather than
//    silently doing nothing.
// 3. Autoplay pauses are reference-counted. Focus, the pointer and the play
//    control each add a reason and take only their own away, so leaving focus
//    while the pointer is still over the region stays paused. That pause is a
//    machine state, not a flag: a paused carousel must also stop scheduling, and
//    the state name is what the effect that owns the timer reads. Without loop,
//    autoplay stops at the last slide because the `next` event is refused there
//    and a refused event never reschedules.
// 4. Inactive slides are `inert` as well as `aria-hidden`. aria-hidden alone
//    removes a slide from the accessibility tree but leaves its links and
//    buttons in the tab order — the classic aria-hidden-focus violation, which
//    makes Tab disappear into an invisible slide. inert takes the subtree out
//    of focus, hit-testing and the accessibility tree in one attribute; the
//    active slide has neither attribute.
// 5. The play/pause button exists only when autoplay is configured (autoplayMs
//    above zero), because a control that cannot do anything is noise. It reports
//    the user's choice, not the momentary state: a press adds or removes the
//    manual reason, and the label changes once even while focus or the pointer is
//    holding the carousel still. That is the APG rotation control's behaviour,
//    and it is the only shape that is operable: the pointer and the focus are
//    inevitably inside the region at the moment the control is pressed, so a
//    label derived from the momentary state would flip and make the press mean
//    the opposite of what the user just saw. Reduced motion removes autoplay
//    entirely, so the button reports paused there.
// 6. A swipe is recognised only along the axis the slides sit on: the recogniser
//    is given the two directions that axis allows, so a perpendicular swipe is
//    filtered out before it reaches the component and the page keeps its scroll.
//    The gesture's phases are foundation/direct-manipulation's session (pending
//    until the pointer travels past its slop) and the track's percent is its
//    dragPoint (the axis lock, plus one slide of travel as the bounds). Which
//    axis owns a gesture stays here, because the page's scroll is a policy, not
//    shared maths. The track follows the pointer from the frame the gesture took
//    over (an in-flight slide stops there) and the release settles through the
//    same `animate` call an index change uses — reduced motion ends it
//    synchronously. Autoplay adds its pause reason only once the gesture is
//    known to be along the axis, so a scroll never stops rotation.
//
// Slides are host content, one Child per slide, taken positionally: rendering a
// callback per slide would make the description tree depend on host data.
//
// @stable — follows semver.

import { createGestureRecognizer } from "@ui-kit/dnd";
import type { GestureEvent, SwipeDirection } from "@ui-kit/dnd";
import { animate, easeOutCubic, createScheduler } from "@ui-kit/motion";
import type { Animation, Driver, Scheduler } from "@ui-kit/motion";
import { defineComponent, prop } from "../component";
import { dragPoint, idleSession, reduceSession, sessionValue } from "../foundation/direct-manipulation";
import type { ManipulationSession, Point, SessionOptions } from "../foundation/direct-manipulation";
import { clampNumber } from "../foundation/number";
import type { Child } from "../render";
import { scheduleWithTimeout } from "./tooltip";
import type { Schedule } from "./tooltip";
import type { Description } from "../render";

/** How long one slide takes to travel, in milliseconds. */
const SLIDE_MS = 300;

/**
 * Pixels a press may travel along the slides' axis before the gesture is
 * committed. Eight is this component's policy for “a swipe is deliberate”,
 * handed to the foundation's session rather than re-implemented as a distance
 * test here.
 */
const SWIPE_INTENT_SLOP = 8;

/** Percent of travel one drag may give the track: one whole slide, either way. */
const SWIPE_TRAVEL = 100;

/** The session's phase rule is the foundation's; only the distance is this file's. */
const SWIPE_SESSION: SessionOptions = { slop: SWIPE_INTENT_SLOP };

/** Why the index changed; reported to no callback today, kept for hosts that
 * want to mirror the component's vocabulary in their own analytics. */
export type CarouselReason =
  | "next"
  | "previous"
  | "dot"
  | "keyboard"
  | "autoplay"
  | "swipe"
  | "imperative";

/** The imperative surface an adapter exposes. */
export interface CarouselApi {
  /** The slide on screen, after controlled and clamped resolution. */
  index(): number;
  /** Slides in the carousel. */
  count(): number;
  next(): void;
  previous(): void;
  /** Jumps to a slide; out-of-range indexes clamp. */
  go(index: number): void;
  /** Whether autoplay is currently running. */
  isPlaying(): boolean;
}

type CarouselStates = "playing" | "paused";

/** Why autoplay is holding still; each reason is added and removed on its own. */
type CarouselPauseReason = "focus" | "hover" | "manual" | "gesture";

interface CarouselContext {
  readonly index: number;
}

interface CarouselEvents {
  next: { reason: CarouselReason };
  previous: { reason: CarouselReason };
  go: { index: number; reason: CarouselReason };
  pause: undefined;
  resume: undefined;
  /** A controlled index arriving as a value; never reported back. */
  sync: { index: number };
}

/** The user's motion preference, read once per motion start. */
function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") {
    return false;
  }
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function clampIndex(value: number, count: number): number {
  if (count <= 0) {
    return 0;
  }
  const floored = Number.isFinite(value) ? Math.floor(value) : 0;
  return clampNumber(floored, 0, count - 1);
}

/**
 * What the pointer has told us so far.
 *
 * The session is the gesture's phases and its value (the track's percent):
 * pending until the pointer travels past the slop, active while the slides
 * follow it, and cancelled when the axis decision gives the gesture to the
 * page. `basePercent` is the percent the track had when the gesture took over,
 * which every move is measured from, so a press during an animation takes over
 * where the animation had reached instead of jumping to where it started.
 */
interface CarouselDrag {
  readonly pointerId: number;
  /** Percent the track had when the drag took over; undefined until it does. */
  basePercent: number | undefined;
  /** The gesture itself, from foundation/direct-manipulation's session. */
  session: ManipulationSession<number>;
  readonly recognizer: ReturnType<typeof createGestureRecognizer>;
}

/** How many slides there are: the declared count, else the supplied children. */
export function carouselSlideCount(slideCount: number, children: readonly Child[]): number {
  const declared = Number.isFinite(slideCount) ? Math.floor(slideCount) : 0;
  return declared > 0 ? declared : children.length;
}

/** The arrow glyph: an inline chevron, decorative, so the button name is its aria-label. */
function chevron(direction: "previous" | "next"): Description {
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
    children: [
      {
        tag: "path",
        attrs: { d: direction === "previous" ? "M9.5 3.5 5 8l4.5 4.5" : "M6.5 3.5 11 8l-4.5 4.5" },
      },
    ],
  };
}

export const carousel = defineComponent({
  name: "carousel",
  props: {
    /** Slides declared by the host; 0 means "as many children as were passed". */
    slideCount: prop.number(0),
    /** A present value makes the slide controlled. */
    index: prop.data<number>(),
    /** The slide to start on when the host does not control it. */
    defaultIndex: prop.number(0),
    /** Whether the arrows wrap around the ends. */
    loop: prop.boolean(false),
    /** The axis the slides sit on. */
    orientation: prop.choice(["horizontal", "vertical"], "horizontal"),
    /** Whether a swipe along the slides' axis moves them; false opts out. */
    swipe: prop.boolean(true),
    /** The region's accessible name. */
    label: prop.text("Carousel"),
    /** Autoplay interval in milliseconds; 0 (the default) means no autoplay. */
    autoplayMs: prop.number(0),
    /** Reports every index change the component made. */
    onChange: prop.fn<(index: number) => void>().aliasedAs("onIndexChange"),
    /** Slide content, positionally: children[i] is slide i. */
    children: prop.list<Child>([]),
    /** Timer injection for autoplay; defaults to a setTimeout wrapper. */
    schedule: prop.fn<Schedule>(),
    /** Frame injection for the slide motion. Keep it stable for the instance's life. */
    scheduler: prop.data<Scheduler>(),
    /** Overrides the platform's reduced-motion answer. */
    reducedMotion: prop.data<boolean>(),
  },
  setup({ props, machine, scope, signal }) {
    let track: HTMLElement | undefined;
    let viewport: HTMLElement | undefined;
    /** The region element, for the custom property the progress bar reads. */
    let region: HTMLElement | undefined;
    let currentPercent: number | undefined;
    let motion: Animation | undefined;
    let timer: { cancel(): void } | undefined;
    let drag: CarouselDrag | undefined;

    const scheduler = props.peek().scheduler ?? createScheduler();
    const driver: Driver = {
      scheduler,
      reducedMotion: () => props.peek().reducedMotion ?? prefersReducedMotion(),
    };

    const total = (): number => carouselSlideCount(props.peek().slideCount, props.peek().children);
    const resolvedIndex = (): number => {
      const controlled = props.peek().index;
      return clampIndex(controlled ?? m.context.peek().index, total());
    };
    const schedule = (run: () => void, delayMs: number): { cancel(): void } =>
      (props.peek().schedule ?? scheduleWithTimeout)(run, delayMs);

    const isReduced = (): boolean => props.peek().reducedMotion ?? prefersReducedMotion();

    // Why autoplay is not running. A set rather than a boolean because the
    // reasons arrive and leave independently: release one and autoplay only
    // resumes when nothing else is holding it.
    const pauseReasons = signal<ReadonlySet<CarouselPauseReason>>(new Set());

    function report(index: number): void {
      props.peek().onChange?.(index);
    }

    /** The transitions every state shares, landing back in the state they came from. */
    function navigation(state: CarouselStates) {
      return {
        next: {
          to: state,
          guard: (context: CarouselContext) =>
            total() > 1 && (props.peek().loop || context.index < total() - 1),
          assign: (context: CarouselContext) => ({
            index: props.peek().loop ? (context.index + 1) % total() : context.index + 1,
          }),
          effect: (context: CarouselContext) => report(context.index),
        },
        previous: {
          to: state,
          guard: (context: CarouselContext) =>
            total() > 1 && (props.peek().loop || context.index > 0),
          assign: (context: CarouselContext) => ({
            index: props.peek().loop
              ? (context.index - 1 + total()) % total()
              : context.index - 1,
          }),
          effect: (context: CarouselContext) => report(context.index),
        },
        go: {
          to: state,
          guard: (context: CarouselContext, event: { index: number }) =>
            clampIndex(event.index, total()) !== context.index,
          assign: (_context: CarouselContext, event: { index: number }) => ({
            index: clampIndex(event.index, total()),
          }),
          effect: (context: CarouselContext) => report(context.index),
        },
        sync: {
          to: state,
          guard: (context: CarouselContext, event: { index: number }) =>
            clampIndex(event.index, total()) !== context.index,
          assign: (_context: CarouselContext, event: { index: number }) => ({
            index: clampIndex(event.index, total()),
          }),
        },
      };
    }

    const autoplay = props.peek().autoplayMs > 0 && !isReduced();

    const m = machine<CarouselStates, CarouselContext, CarouselEvents>({
      initial: autoplay ? "playing" : "paused",
      create: () => ({
        index: clampIndex(props.peek().index ?? props.peek().defaultIndex, total()),
      }),
      states: {
        playing: {
          on: {
            ...navigation("playing"),
            pause: { to: "paused" },
          },
        },
        paused: {
          on: {
            ...navigation("paused"),
            resume: { to: "playing" },
          },
        },
      },
    });

    // The uncontrolled index is the machine's; the controlled index is the prop.
    scope.effect(() => {
      const controlled = props().index;
      if (controlled !== undefined) {
        m.send("sync", { index: controlled });
      }
    });

    const request = (target: "next" | "previous", reason: CarouselReason): boolean =>
      m.send(target, { reason });

    const goTo = (index: number, reason: CarouselReason): void => {
      m.send("go", { index, reason });
    };

    const setReason = (reason: CarouselPauseReason, active: boolean): void => {
      const current = pauseReasons.peek();
      if (current.has(reason) === active) {
        return;
      }
      const next = new Set(current);
      if (active) {
        next.add(reason);
      } else {
        next.delete(reason);
      }
      pauseReasons.set(next);
    };

    const pause = (): void => {
      if (m.state.peek() === "playing") {
        m.send("pause", undefined);
      }
    };

    const resume = (): void => {
      if (m.state.peek() === "paused" && props.peek().autoplayMs > 0 && !isReduced()) {
        m.send("resume", undefined);
      }
    };

    // Reasons -> machine state in one place, so no listener has to know what
    // the other listeners did.
    scope.effect(() => {
      const current = props();
      const held = pauseReasons().size > 0 || !(current.autoplayMs > 0) || isReduced();
      if (held) {
        pause();
      } else {
        resume();
      }
    });

    /** The play/pause control's press; the rule is decision 5 in the header. */
    const toggleAutoplay = (): void => {
      if (!(props.peek().autoplayMs > 0)) {
        return;
      }
      // Toggling the manual reason, never the machine's momentary state: focus
      // or hover may have paused the carousel a moment before the press and
      // that must not make the press mean the opposite of its label.
      setReason("manual", !pauseReasons.peek().has("manual"));
    };

    const applyPercent = (percent: number): void => {
      if (!track) {
        return;
      }
      // `-0` formats as "0", which is what a fresh track should read.
      const offset = percent === 0 ? "0%" : String(-percent) + "%";
      track.style.transform =
        props.peek().orientation === "vertical"
          ? "translateY(" + offset + ")"
          : "translateX(" + offset + ")";
    };

    /** The percent of the slide the host currently shows. */
    const targetPercent = (): number =>
      clampIndex(props.peek().index ?? m.context.peek().index, total()) * 100;

    /** The axis the slides sit on, and the two swipe directions that follow it. */
    const swipeVertical = (): boolean => props.peek().orientation === "vertical";
    const swipeDirections = (): readonly SwipeDirection[] =>
      swipeVertical() ? ["up", "down"] : ["left", "right"];

    /** One slide's travel in pixels; 0 when the host has no layout (SSR, jsdom). */
    const slideExtent = (): number => {
      if (!viewport) {
        return 0;
      }
      const size = swipeVertical() ? viewport.clientHeight : viewport.clientWidth;
      return Number.isFinite(size) && size > 0 ? size : 0;
    };

    /**
     * Where the track sits, in percent, after a move from the press at `origin`.
     *
     * The track is a one-dimensional drag, so the foundation computes it: the
     * axis lock discards the cross-axis part of a gesture (a scrub along the
     * rail is not a diagonal), and the bounds stop the travel one whole slide
     * from the point the drag took over, which is as far as the track may go
     * before the slide the user is dragging toward. `extent` is the DOM edge: a
     * slide's measured length, the one fact only layout knows.
     */
    const trackPercent = (base: number, origin: Point, at: Point): number => {
      const extent = slideExtent();
      if (extent <= 0) {
        return base;
      }
      const vertical = swipeVertical();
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
    };

    /**
     * Settles the track after a gesture that did not move the slides. An accepted
     * swipe needs no call here: the index changed and the motion effect below runs
     * exactly this animation, starting from the percent the drag left behind.
     */
    const settle = (): void => {
      if (!track || currentPercent === undefined) {
        return;
      }
      const target = targetPercent();
      if (currentPercent === target) {
        applyPercent(target);
        return;
      }
      motion?.stop();
      motion = animate({
        from: currentPercent,
        to: target,
        easing: easeOutCubic,
        durationMs: SLIDE_MS,
        driver,
        onUpdate: (value) => {
          currentPercent = value;
          applyPercent(value);
        },
        onComplete: () => {
          currentPercent = target;
          applyPercent(target);
        },
      });
    };

    const gestureEvent = (
      type: GestureEvent["type"],
      event: PointerEvent,
    ): GestureEvent => ({
      type,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
    });

    const onPointerDown = (event: Event): void => {
      if (!(event instanceof PointerEvent)) {
        return;
      }
      // One gesture at a time: a second finger is ignored rather than joined.
      if (drag || !props.peek().swipe || total() <= 1) {
        return;
      }
      if (event.isPrimary === false || (event.pointerType === "mouse" && event.button !== 0)) {
        return;
      }
      // The session starts holding the track where it is: a press that never
      // travels leaves the value there, which is the foundation's pending phase.
      const at: Point = { x: event.clientX, y: event.clientY };
      const percent = currentPercent ?? targetPercent();
      drag = {
        pointerId: event.pointerId,
        basePercent: undefined,
        session: reduceSession(
          idleSession(percent),
          { type: "press", pointerId: event.pointerId, at, value: percent },
          SWIPE_SESSION,
        ),
        recognizer: createGestureRecognizer({ axes: swipeDirections() }),
      };
      drag.recognizer.handle(gestureEvent("down", event));
      // No pointer capture on press: capturing on pointerdown retargets the
      // pointerup to the region, so a click on the Previous/Next buttons or a dot
      // never reaches the button. Capture is taken in onPointerMove once the
      // gesture is known to be a slide.
    };

    const onPointerMove = (event: Event): void => {
      if (!(event instanceof PointerEvent) || !drag || event.pointerId !== drag.pointerId) {
        return;
      }
      const active = drag;
      active.recognizer.handle(gestureEvent("move", event));
      const session = active.session;
      if (session.phase !== "pending" && session.phase !== "active") {
        // The gesture is over (or was given to the page): the moves that follow
        // are the page's, not the track's.
        return;
      }
      const at: Point = { x: event.clientX, y: event.clientY };
      const origin = session.origin;
      const vertical = swipeVertical();
      const dx = at.x - origin.x;
      const dy = at.y - origin.y;
      // The session measures how far the gesture has travelled *along* the axis
      // the slides own, so the point handed to it is the pointer projected onto
      // that axis: a gesture that has only moved across the carousel is still
      // pending, and a diagonal start stays undecided until the finger has moved
      // far enough along the rail. Measuring the whole diagonal instead would let
      // one angled sample cancel a swipe.
      const travel: Point = vertical
        ? { x: origin.x, y: at.y }
        : { x: at.x, y: origin.y };
      // The base is the percent the track had when the gesture takes over; before
      // that it is where the track is now, because nothing has moved it yet.
      const base = active.basePercent ?? currentPercent ?? targetPercent();
      const next = trackPercent(base, origin, at);
      // The session owns the pending phase: a press that has not travelled past
      // the slop along the slides' axis moves nothing.
      active.session = reduceSession(
        session,
        { type: "move", pointerId: event.pointerId, at: travel, value: next },
        SWIPE_SESSION,
      );
      if (active.session.phase !== "active") {
        return;
      }
      if (active.basePercent === undefined) {
        // The first move past the slop decides which axis owns the gesture. That
        // decision is this component's: the page's scroll is a policy, not shared
        // maths, so only the movement the slides' axis owns continues.
        const along = vertical ? dy : dx;
        const across = vertical ? dx : dy;
        if (Math.abs(along) <= Math.abs(across)) {
          // The page owns this gesture: a cancel, not a live manipulation, so no
          // preventDefault and no pause reason — scrolling neither fights the
          // carousel nor stops its rotation.
          active.session = reduceSession(
            active.session,
            { type: "cancel", pointerId: event.pointerId },
            SWIPE_SESSION,
          );
          return;
        }
        // The pointer takes over from the frame the slide motion reached.
        motion?.stop();
        motion = undefined;
        active.basePercent = base;
        // Now that this is a slide and not a press, capture the pointer so the
        // drag keeps tracking outside the region. Capture on move, never on
        // pointerdown, or a plain click on a control inside the region is lost.
        const captureTarget = event.currentTarget;
        if (captureTarget instanceof Element && typeof captureTarget.setPointerCapture === "function") {
          captureTarget.setPointerCapture(event.pointerId);
        }
        setReason("gesture", true);
      }
      if (event.cancelable) {
        event.preventDefault();
      }
      // The session holds the value the gesture produced; the track renders it.
      currentPercent = sessionValue(active.session);
      applyPercent(currentPercent);
    };

    const endDrag = (event: PointerEvent, cancelled: boolean): void => {
      const active = drag;
      if (!active || event.pointerId !== active.pointerId) {
        return;
      }
      drag = undefined;
      const target = event.currentTarget;
      if (target instanceof Element && typeof target.releasePointerCapture === "function") {
        target.releasePointerCapture(event.pointerId);
      }
      let moved = false;
      if (cancelled) {
        active.recognizer.handle(gestureEvent("cancel", event));
      } else {
        const result = active.recognizer.handle(gestureEvent("up", event));
        // A swipe across the axis was filtered out by the recogniser's `axes`, so
        // only an allowed direction can get here.
        if (result?.kind === "swipe" && result.direction !== undefined) {
          const forward = swipeVertical()
            ? result.direction === "up"
            : result.direction === "left";
          moved = request(forward ? "next" : "previous", "swipe");
        }
      }
      setReason("gesture", false);
      // A refused swipe (no loop at an end) and every non-swipe settle back to the
      // slide on screen; an accepted one is animated by the index effect.
      if (!moved) {
        settle();
      }
    };

    const onPointerUp = (event: Event): void => {
      if (event instanceof PointerEvent) {
        endDrag(event, false);
      }
    };

    const onPointerCancel = (event: Event): void => {
      if (event instanceof PointerEvent) {
        endDrag(event, true);
      }
    };

    /**
     * Owns the autoplay timer.
     *
     * Reading the machine's context subscribes this effect to every index change,
     * so each refused-or-accepted tick asks for the next one; the state read is
     * what stops it. The cleanup is the only place the timer is cancelled, which
     * is what makes "paused" mean "not scheduling" rather than "ignoring a tick".
     */
    scope.effect(() => {
      const current = props();
      // Reading the context is the reschedule trigger: an accepted `next` changes
      // it, and the next tick is asked for here.
      m.context();
      const playing = m.state() === "playing";
      if (timer) {
        timer.cancel();
        timer = undefined;
      }
      if (!playing || isReduced() || !(current.autoplayMs > 0) || total() <= 1) {
        return;
      }
      const handle = schedule(() => {
        timer = undefined;
        // A tick a host scheduler already queued can still fire after a pause;
        // a paused carousel must not advance on it.
        if (m.state.peek() !== "playing") {
          return;
        }
        m.send("next", { reason: "autoplay" });
      }, current.autoplayMs);
      timer = handle;
      return () => {
        handle.cancel();
        if (timer === handle) {
          timer = undefined;
        }
      };
    });

    /**
     * Publishes how far through the slides the carousel is as
     * `--carousel-progress` on the root, for the progress bar and for any host
     * bar its own CSS draws.
     *
     * It is a custom property, which the description tree cannot carry, so it is
     * written from an effect rather than from the view. Without loop the last
     * slide is 1; with loop the track goes round, so the end of the last slide is
     * not the end of a cycle.
     */
    const writeProgress = (): void => {
      if (!region) {
        return;
      }
      const p = props.peek();
      const count = carouselSlideCount(p.slideCount, p.children);
      const index = clampIndex(p.index ?? m.context.peek().index, count);
      const progress = count <= 1 ? 0 : p.loop ? index / count : index / (count - 1);
      region.style.setProperty("--carousel-progress", progress.toFixed(4));
    };

    /**
     * Moves the track to the resolved index, animating from wherever the previous
     * frame left it. Runs before the render effect (it was created first), so the
     * transform it writes is not overwritten by the ref below: the ref only
     * re-applies the current percent.
     */
    scope.effect(() => {
      // The reactive reads: the controlled prop, the machine's fallback index and
      // the axis. `resolvedIndex` peeks (handlers must not subscribe), so the
      // effect reads the sources itself.
      const current = props();
      const target = clampIndex(current.index ?? m.context().index, total()) * 100;
      if (!track) {
        return;
      }
      if (currentPercent === undefined) {
        currentPercent = target;
        applyPercent(target);
        return;
      }
      motion?.stop();
      motion = animate({
        from: currentPercent,
        to: target,
        easing: easeOutCubic,
        durationMs: SLIDE_MS,
        driver,
        onUpdate: (value) => {
          currentPercent = value;
          applyPercent(value);
        },
        onComplete: () => {
          currentPercent = target;
          applyPercent(target);
        },
      });
    });

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent)) {
        return;
      }
      const vertical = props.peek().orientation === "vertical";
      switch (event.key) {
        case vertical ? "ArrowDown" : "ArrowRight":
          request("next", "keyboard");
          break;
        case vertical ? "ArrowUp" : "ArrowLeft":
          request("previous", "keyboard");
          break;
        case "Home":
          goTo(0, "keyboard");
          break;
        case "End":
          goTo(total() - 1, "keyboard");
          break;
        default:
          return;
      }
      event.preventDefault();
    };

    return {
      api: {
        index: resolvedIndex,
        count: total,
        next: () => request("next", "imperative"),
        previous: () => request("previous", "imperative"),
        go: (index: number) => goTo(index, "imperative"),
        isPlaying: () => m.state.peek() === "playing",
      },
      mount(element) {
        region = element;
        const onFocusOut = (event: Event): void => {
          const next = event instanceof FocusEvent ? event.relatedTarget : null;
          if (next instanceof Node && element.contains(next)) {
            return;
          }
          setReason("focus", false);
        };
        const onFocusIn = (): void => setReason("focus", true);
        const onPointerEnter = (): void => setReason("hover", true);
        const onPointerLeave = (): void => setReason("hover", false);
        element.addEventListener("focusin", onFocusIn);
        element.addEventListener("focusout", onFocusOut);
        element.addEventListener("pointerenter", onPointerEnter);
        element.addEventListener("pointerleave", onPointerLeave);
        element.addEventListener("pointerdown", onPointerDown);
        element.addEventListener("pointermove", onPointerMove);
        element.addEventListener("pointerup", onPointerUp);
        element.addEventListener("pointercancel", onPointerCancel);
        return () => {
          element.removeEventListener("focusin", onFocusIn);
          element.removeEventListener("focusout", onFocusOut);
          element.removeEventListener("pointerenter", onPointerEnter);
          element.removeEventListener("pointerleave", onPointerLeave);
          element.removeEventListener("pointerdown", onPointerDown);
          element.removeEventListener("pointermove", onPointerMove);
          element.removeEventListener("pointerup", onPointerUp);
          element.removeEventListener("pointercancel", onPointerCancel);
          motion?.stop();
          motion = undefined;
          timer?.cancel();
          timer = undefined;
          drag = undefined;
          track = undefined;
          viewport = undefined;
          region = undefined;
          currentPercent = undefined;
        };
      },
      view() {
        const current = props();
        const count = carouselSlideCount(current.slideCount, current.children);
        const index = clampIndex(current.index ?? m.context().index, count);
        const paused = m.state() === "paused";
        // The control reports the user's choice: a transient focus or hover
        // pause must not flip the label under the pointer that caused it.
        const controlPaused =
          pauseReasons().has("manual") ||
          (current.reducedMotion ?? prefersReducedMotion()) ||
          !(current.autoplayMs > 0);
        const vertical = current.orientation === "vertical";

        const slides: Child[] = [];
        for (let position = 0; position < count; position += 1) {
          const content = current.children[position];
          slides.push({
            tag: "div",
            key: "slide-" + String(position),
            attrs: {
              role: "group",
              "aria-roledescription": "slide",
              "aria-label": String(position + 1) + " of " + String(count),
              "aria-hidden": position === index ? undefined : "true",
              // aria-hidden hides the slide from a screen reader; inert is what
              // also stops Tab reaching the controls inside it.
              inert: position === index ? undefined : true,
              "data-index": position,
              "data-part": "slide",
              "data-slot": "carousel-item",
              "data-active": position === index ? "" : undefined,
              style: vertical ? "flex: 0 0 100%; height: 100%" : "flex: 0 0 100%; width: 100%",
            },
            // The reference's stylesheet draws every slide as a card: the
            // example writes that tile in its own markup, and here the slide is
            // the component's, so the component supplies it. Host content keeps
            // its own place inside; the tile only gives it the stage.
            children:
              content === undefined
                ? []
                : [
                    {
                      tag: "div",
                      attrs: { "data-part": "tile", "data-slot": "tile" },
                      children: [content],
                    },
                  ],
          });
        }

        const dots: Child[] = [];
        for (let position = 0; position < count; position += 1) {
          dots.push({
            tag: "button",
            key: "dot-" + String(position),
            attrs: {
              type: "button",
              "aria-label": "Go to slide " + String(position + 1),
              "aria-current": position === index ? "true" : undefined,
              "data-index": position,
              "data-active": position === index ? "" : undefined,
              "data-part": "dot",
              "data-slot": "carousel-indicator",
            },
            on: { click: () => goTo(position, "dot") },
          });
        }

        // A swipe along the slides' axis is ours, so the browser must hand the
        // gesture to us instead of panning the page on that axis. Opting out
        // leaves touch-action untouched.
        const touchAction = current.swipe ? (vertical ? "pan-x" : "pan-y") : undefined;
        const regionStyle = [
          "position: relative",
          "overflow: hidden",
          touchAction === undefined ? undefined : "touch-action: " + touchAction,
        ]
          .filter((part) => part !== undefined)
          .join("; ");

        const atStart = !current.loop && index === 0;
        const atEnd = !current.loop && index === Math.max(0, count - 1);

        return {
          tag: "div",
          attrs: {
            role: "region",
            "aria-roledescription": "carousel",
            "aria-label": current.label,
            tabindex: 0,
            "data-index": index,
            "data-count": count,
            "data-orientation": current.orientation,
            "data-state": paused ? "paused" : "playing",
            "data-loop": current.loop ? "" : undefined,
            "data-swipe": current.swipe ? "" : undefined,
            "data-part": "region",
            "data-slot": "carousel",
            style: regionStyle,
          },
          ref: (element) => {
            if (!(element instanceof HTMLElement)) {
              return;
            }
            // The custom property is written from the ref, not the view: the
            // view owns the style attribute, and re-writing it would drop a
            // property set while patching. A ref runs after the attributes are
            // applied and on every patch, and every index change is a patch.
            region = element;
            writeProgress();
          },
          on: { keydown: onKeyDown },
          children: [
            {
              tag: "div",
              ref: (element) => {
                viewport = element instanceof HTMLElement ? element : undefined;
              },
              attrs: { "data-part": "viewport", "data-slot": "carousel-viewport", style: "overflow: hidden" },
              children: [
                {
                  tag: "div",
                  ref: (element) => {
                    if (!(element instanceof HTMLElement)) {
                      return;
                    }
                    const isNew = track !== element;
                    track = element;
                    if (isNew || currentPercent === undefined) {
                      currentPercent = index * 100;
                    }
                    applyPercent(currentPercent);
                  },
                  attrs: {
                    "data-part": "track",
                    "data-slot": "carousel-content",
                    style: [
                      "display: flex",
                      "flex-direction: " + (vertical ? "column" : "row"),
                      "height: 100%",
                      "will-change: transform",
                    ].join("; "),
                  },
                  children: slides,
                },
              ],
            },
            {
              tag: "button",
              attrs: {
                type: "button",
                "aria-label": "Previous slide",
                "data-part": "previous",
                "data-slot": "carousel-previous",
                "data-disabled": atStart ? "" : undefined,
                disabled: atStart ? true : undefined,
              },
              on: {
                click: () => {
                  if (!atStart) {
                    request("previous", "previous");
                  }
                },
              },
              children: [chevron("previous")],
            },
            {
              tag: "button",
              attrs: {
                type: "button",
                "aria-label": "Next slide",
                "data-part": "next",
                "data-slot": "carousel-next",
                "data-disabled": atEnd ? "" : undefined,
                disabled: atEnd ? true : undefined,
              },
              on: {
                click: () => {
                  if (!atEnd) {
                    request("next", "next");
                  }
                },
              },
              children: [chevron("next")],
            },
            current.autoplayMs > 0
              ? {
                  tag: "button",
                  attrs: {
                    type: "button",
                    // The visible word and the accessible name are the same:
                    // a play/pause control should not be an icon with a name
                    // only a screen reader hears.
                    "aria-label": controlPaused ? "Play" : "Pause",
                    "data-part": "autoplay",
                    "data-slot": "carousel-play-toggle",
                    "data-state": controlPaused ? "paused" : "playing",
                  },
                  on: { click: toggleAutoplay },
                  children: [controlPaused ? "Play" : "Pause"],
                }
              : null,
            {
              tag: "div",
              attrs: {
                "data-part": "dots",
                "data-slot": "carousel-indicator-group",
                role: "group",
                "aria-label": "Choose a slide",
              },
              children: dots,
            },
            {
              // How far through the slides the carousel is, drawn as a track:
              // the fill's scale comes from --carousel-progress on the root,
              // which this component writes (see mount). aria-hidden because the
              // dots above already name the position, and a decorative bar must
              // not add a second, wordless control to the accessibility tree.
              tag: "div",
              attrs: {
                "data-part": "progress",
                "data-slot": "bar",
                "aria-hidden": "true",
              },
              children: [{ tag: "div" }],
            },
          ],
        };
      },
    };
  },
});