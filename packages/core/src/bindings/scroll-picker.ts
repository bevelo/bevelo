// The DOM binding for the scroll-picker arithmetic. The foundation decides the
// hard parts in ticks: nearest value, fling projection, disabled targets, ring
// wrapping and the ticks a renderer needs. This binding owns what pure logic
// cannot: wheel and pointer samples, the quiet period after a wheel burst, the
// interruptible settle motion, and the scrolling/settling attributes.
//
// It deliberately does not render the options. `onMotion` reports the position
// and tick offsets; the host writes each tick's transform directly. A parent CSS
// variable would recalculate every child on every frame, and a render callback
// would make the behavior own markup it knows nothing about.
//
// Internal module: not a public subpath.

import { prefersReducedMotion } from "@bevelo/dom";
import { animate, createScheduler, springFromDuration } from "@bevelo/motion";
import type { Animation, Scheduler } from "@bevelo/motion";
import {
  DEFAULT_SETTLE,
  pickerIndex,
  pickerRest,
  pickerSettle,
  pickerTicks,
  pickerWheel,
} from "../foundation/lists/scroll-picker";
import type { PickerMotion, PickerSettle, PickerTick } from "../foundation/lists/scroll-picker";

/** Settling after a release uses the stylesheet's spring role: 450 ms and the
 * small overshoot of `--ui-ease-spring`, in physical form so input can interrupt it. */
const SETTLE_SPRING = springFromDuration(450, 0.1);

/** The picker's axis. */
export type ScrollPickerOrientation = "vertical" | "horizontal";

/** The motion phase the container is in. */
export type ScrollPickerPhase = "idle" | "scrolling" | "settling";

/** The frame-by-frame fact a host renders from. */
export interface ScrollPickerSnapshot {
  /** Fractional tick at the centre. */
  readonly position: number;
  /** Nearest settleable tick at this position, or -1 when none exists. */
  readonly activeIndex: number;
  /** The committed value: the target of the last settle or imperative move. */
  readonly selectedIndex: number;
  /** Ticks to keep on screen, each with its live offset in ticks. */
  readonly ticks: readonly PickerTick[];
  /** Whether the picker is idle, following input, or settling onto a tick. */
  readonly phase: ScrollPickerPhase;
}

/** Options for {@link bindScrollPicker}. */
export interface ScrollPickerBindingOptions {
  /** Ticks in the data. Read again by `refresh()`. Defaults to the container's options. */
  readonly count?: number | (() => number);
  /** Pixels between neighbouring tick centres. Read for every input sample. Defaults to the measured option size. */
  readonly step?: number | (() => number);
  /** Initially selected tick. Defaults to the nearest settleable tick at 0. */
  readonly initialIndex?: number;
  /** Whether the ticks are a ring. */
  readonly wrap?: boolean;
  /** Whether a tick cannot settle. */
  readonly isDisabled?: (index: number) => boolean;
  /** Input and measurement axis. Defaults to vertical. */
  readonly orientation?: ScrollPickerOrientation;
  /** How many ticks each side of the centre the host renders. Defaults to the viewport fit. */
  readonly radius?: number;
  /** Visible size in pixels. Defaults to the container's client size on the axis. */
  readonly viewport?: number;
  /** Milliseconds of wheel quiet that end the gesture. Defaults to the foundation's 120. */
  readonly settle?: number;
  /** Per-millisecond velocity retention for a fling. */
  readonly deceleration?: number;
  /** Ticks per second that count as a fling. */
  readonly flingVelocity?: number;
  /** Clock seam. Tests pass a manual scheduler; the real one is rAF/performance. */
  readonly scheduler?: Scheduler;
  /** Reduced-motion answer. Defaults to the document's media snapshot. */
  readonly reducedMotion?: () => boolean;
  /** Called whenever position, active tick or phase changes, including animation frames. */
  readonly onMotion?: (snapshot: ScrollPickerSnapshot) => void;
  /** Called when the committed value changes. Fires when the target is decided, not after its motion. */
  readonly onChange?: (index: number) => void;
  /** The sibling kit's name for `onChange`. */
  readonly onSelect?: (index: number) => void;
}

/** How an imperative move reaches its target. */
export interface ScrollPickerMoveOptions {
  /** Settle through the spring. Defaults to true; reduced motion still wins. */
  readonly animate?: boolean;
}

/** The handle a scroll-picker binding returns. */
export interface ScrollPickerBinding {
  /** Fractional tick at the centre right now. */
  position(): number;
  /** Committed tick. */
  index(): number;
  /** Nearest settleable tick at the current fractional position. */
  activeIndex(): number;
  /** Ticks the host should keep on screen right now. */
  ticks(): readonly PickerTick[];
  /** Current motion phase. */
  phase(): ScrollPickerPhase;
  /** Moves to a tick. */
  setIndex(index: number, options?: ScrollPickerMoveOptions): void;
  /** Re-reads count and geometry after host data changes. */
  refresh(): void;
  /** Tears down input and motion. Host-owned markup is left alone. */
  dispose(): void;
}

function numberOf(input: number | (() => number) | undefined): number | undefined {
  if (input === undefined) return undefined;
  return typeof input === "function" ? input() : input;
}

function positiveOf(input: number | (() => number) | undefined, fallback: number): number {
  const value = numberOf(input);
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

function countOf(input: number | (() => number) | undefined, fallback: number): number {
  const value = numberOf(input);
  if (value === undefined) return fallback;
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/**
 * Binds one host-owned container to the scroll-picker gesture.
 *
 * Wheel input is consumed even at a non-wrapping end: the container is a value
 * control, not a nested scroller, so there is no honest scroll chain for the
 * page to continue. Pointer input follows the finger on the picker's axis and
 * settles immediately on release; a wheel has no release event, so only quiet
 * for `settle` milliseconds proves that gesture is over.
 */
export function bindScrollPicker(
  containerInput: HTMLElement | null | undefined,
  options: ScrollPickerBindingOptions,
): ScrollPickerBinding {
  // A React callback ref receives `null` when the node leaves the page; there
  // is no binding to make for a container that is not there.
  if (containerInput === null || containerInput === undefined) {
    return {
      position: () => 0,
      index: () => -1,
      activeIndex: () => -1,
      ticks: () => [],
      phase: () => "idle",
      setIndex: () => {},
      refresh: () => {},
      dispose: () => {},
    };
  }
  const container = containerInput;
  const scheduler = options.scheduler ?? createScheduler();
  const orientation = options.orientation ?? "vertical";
  const reducedMotion = (): boolean =>
    options.reducedMotion?.() ?? prefersReducedMotion(container.ownerDocument);
  const driver = { scheduler, reducedMotion };

  // A source-kit host binds the listbox itself and lets the binding read its
  // rows; a host that passes `count`/`step` still wins over the measurement.
  const optionElements = (): HTMLElement[] => [
    ...container.querySelectorAll<HTMLElement>('[role="option"]'),
  ];
  const countOfRows = (): number => countOf(options.count, optionElements().length);
  const measuredStep = (): number => {
    const elements = optionElements();
    if (elements.length >= 2) {
      const first = elements[0]!.getBoundingClientRect();
      const second = elements[1]!.getBoundingClientRect();
      const span =
        orientation === "horizontal"
          ? Math.abs(second.left - first.left)
          : Math.abs(second.top - first.top);
      if (Number.isFinite(span) && span > 0) return span;
    }
    const only = elements[0]?.getBoundingClientRect();
    const size =
      only === undefined ? 0 : orientation === "horizontal" ? only.width : only.height;
    return size > 0 ? size : 1;
  };
  const step = (): number => positiveOf(options.step, measuredStep());
  const disabledAt = (index: number): boolean => {
    if (options.isDisabled !== undefined) return options.isDisabled(index);
    return optionElements()[index]?.getAttribute("aria-disabled") === "true";
  };
  const selectedIndexInDom = (): number => {
    const index = optionElements().findIndex(
      (element) => element.getAttribute("aria-selected") === "true",
    );
    return index === -1 ? 0 : index;
  };

  const geometry = () => ({
    count: countOfRows(),
    step: step(),
  });
  const policy = () => ({
    count: countOfRows(),
    ...(options.wrap === undefined ? {} : { wrap: options.wrap }),
    isDisabled: disabledAt,
    ...(options.deceleration === undefined ? {} : { deceleration: options.deceleration }),
    ...(options.flingVelocity === undefined ? {} : { flingVelocity: options.flingVelocity }),
  });
  const restPolicy = () => ({
    ...policy(),
    ...(options.settle === undefined ? {} : { settle: options.settle }),
  });
  const settleWindow = (): number =>
    options.settle !== undefined && Number.isFinite(options.settle) && options.settle >= 0
      ? options.settle
      : DEFAULT_SETTLE;
  const viewportSize = (): number => {
    if (options.viewport !== undefined) return options.viewport;
    return orientation === "horizontal" ? container.clientWidth : container.clientHeight;
  };
  const tickLayout = () => {
    const size = viewportSize();
    return pickerTicks({
      count: countOfRows(),
      position: motion.position,
      ...(options.radius === undefined ? {} : { radius: options.radius }),
      ...(Number.isFinite(size) && size > 0 ? { viewport: size } : {}),
      step: step(),
      ...(options.wrap === undefined ? {} : { wrap: options.wrap }),
    });
  };
  const activeIndex = (): number =>
    pickerIndex({
      count: countOfRows(),
      position: motion.position,
      ...(options.wrap === undefined ? {} : { wrap: options.wrap }),
      isDisabled: disabledAt,
    });

  const initialCount = countOfRows();
  const initialSelected = pickerIndex({
    count: initialCount,
    position: options.initialIndex ?? selectedIndexInDom(),
    ...(options.wrap === undefined ? {} : { wrap: options.wrap }),
    isDisabled: disabledAt,
  });
  let selected = initialSelected;
  let motion: PickerMotion = {
    position: initialSelected === -1 ? 0 : initialSelected,
    velocity: 0,
    at: scheduler.now(),
  };
  let phase: ScrollPickerPhase = "idle";
  let rolling = false;
  let restFrame: number | null = null;
  let animation: Animation | undefined;
  let pointerId: number | null = null;
  let lastPoint = 0;
  let disposed = false;

  function snapshot(): ScrollPickerSnapshot {
    return {
      position: motion.position,
      activeIndex: activeIndex(),
      selectedIndex: selected,
      ticks: tickLayout().ticks,
      phase,
    };
  }

  function writeAttributes(): void {
    container.toggleAttribute("data-scrolling", phase === "scrolling");
    container.toggleAttribute("data-settling", phase === "settling");
    container.toggleAttribute("data-empty", countOfRows() === 0);
  }

  function publish(): void {
    if (disposed) return;
    writeAttributes();
    options.onMotion?.(snapshot());
  }

  function cancelRest(): void {
    if (restFrame !== null) {
      scheduler.cancel(restFrame);
      restFrame = null;
    }
  }

  function stopAnimation(): void {
    if (animation !== undefined && !animation.done) {
      animation.stop();
    }
    animation = undefined;
  }

  function commit(index: number): void {
    if (index === -1 || index === selected) return;
    selected = index;
    options.onChange?.(index);
    options.onSelect?.(index);
  }

  function landAt(target: number): void {
    motion = { position: target, velocity: 0, at: scheduler.now() };
    phase = "idle";
    publish();
  }

  function startSettle(settle: PickerSettle, animateMotion = true): void {
    cancelRest();
    rolling = false;
    commit(settle.index);
    if (settle.index === -1 && countOfRows() === 0) {
      landAt(motion.position);
      return;
    }
    if (!animateMotion || reducedMotion() || settle.target === motion.position) {
      stopAnimation();
      landAt(settle.target);
      return;
    }

    stopAnimation();
    phase = "settling";
    publish();
    let lastValue = motion.position;
    let lastAt = scheduler.now();
    const velocityAtRelease = motion.velocity;
    animation = animate({
      from: motion.position,
      to: settle.target,
      driver,
      spring: { ...SETTLE_SPRING, velocity: velocityAtRelease },
      onUpdate(value, _progress) {
        const at = scheduler.now();
        const elapsed = at - lastAt;
        const velocity = elapsed > 0 ? ((value - lastValue) / elapsed) * 1000 : motion.velocity;
        motion = { position: value, velocity, at };
        lastValue = value;
        lastAt = at;
        publish();
      },
      onComplete() {
        animation = undefined;
        motion = { position: settle.target, velocity: 0, at: scheduler.now() };
        phase = "idle";
        publish();
      },
    });
  }

  function settleNow(at: number): void {
    const quiet = at - motion.at >= settleWindow();
    const released = quiet ? { ...motion, velocity: 0, at } : motion;
    startSettle(pickerSettle({
      count: countOfRows(),
      position: released.position,
      velocity: released.velocity,
      ...(options.wrap === undefined ? {} : { wrap: options.wrap }),
      isDisabled: disabledAt,
      ...(options.deceleration === undefined ? {} : { deceleration: options.deceleration }),
      ...(options.flingVelocity === undefined ? {} : { flingVelocity: options.flingVelocity }),
    }));
  }

  function checkRest(now: number): void {
    restFrame = null;
    if (!rolling || disposed) return;
    const rest = pickerRest(motion, now, restPolicy());
    if (rest === null) {
      restFrame = scheduler.request(checkRest);
      return;
    }
    startSettle(rest);
  }

  function ensureRest(): void {
    if (restFrame === null) {
      restFrame = scheduler.request(checkRest);
    }
  }

  function interruptMotion(): void {
    stopAnimation();
    cancelRest();
    rolling = false;
  }

  function resetSample(at: number): void {
    motion = { position: motion.position, velocity: 0, at };
  }

  function wheelDelta(event: WheelEvent): number {
    const raw = orientation === "horizontal"
      ? event.deltaX !== 0
        ? event.deltaX
        : event.deltaY
      : event.deltaY;
    const unit = event.deltaMode === 1
      ? step()
      : event.deltaMode === 2
        ? viewportSize()
        : 1;
    return raw * unit;
  }

  const onWheel = (event: WheelEvent): void => {
    if (disposed || event.ctrlKey || countOfRows() === 0) return;
    const delta = wheelDelta(event);
    if (!Number.isFinite(delta) || delta === 0) return;
    event.preventDefault();
    const continuing = rolling;
    interruptMotion();
    const at = scheduler.now();
    if (!continuing) {
      resetSample(at);
    }
    motion = pickerWheel(motion, { delta, at }, geometry());
    rolling = true;
    phase = "scrolling";
    publish();
    ensureRest();
  };

  const pointOf = (event: PointerEvent): number =>
    orientation === "horizontal" ? event.clientX : event.clientY;

  const onPointerDown = (event: PointerEvent): void => {
    if (disposed || countOfRows() === 0) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    interruptMotion();
    pointerId = event.pointerId;
    lastPoint = pointOf(event);
    resetSample(scheduler.now());
    phase = "scrolling";
    if (typeof container.setPointerCapture === "function") {
      container.setPointerCapture(event.pointerId);
    }
    publish();
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (disposed || event.pointerId !== pointerId) return;
    const point = pointOf(event);
    const delta = lastPoint - point;
    if (delta === 0) return;
    lastPoint = point;
    motion = pickerWheel(motion, { delta, at: scheduler.now() }, geometry());
    publish();
  };

  const finishPointer = (event: PointerEvent): void => {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    if (typeof container.releasePointerCapture === "function" && container.hasPointerCapture?.(event.pointerId)) {
      container.releasePointerCapture(event.pointerId);
    }
    settleNow(scheduler.now());
  };

  const previousTouchAction = container.style.touchAction;
  container.style.touchAction = orientation === "horizontal" ? "pan-y" : "pan-x";
  container.addEventListener("wheel", onWheel, { passive: false });
  container.addEventListener("pointerdown", onPointerDown);
  container.addEventListener("pointermove", onPointerMove);
  container.addEventListener("pointerup", finishPointer);
  container.addEventListener("pointercancel", finishPointer);
  publish();

  return {
    position() {
      return motion.position;
    },
    index() {
      return selected;
    },
    activeIndex,
    ticks() {
      return tickLayout().ticks;
    },
    phase() {
      return phase;
    },
    setIndex(index, moveOptions) {
      if (disposed) return;
      const count = countOfRows();
      const targetIndex = pickerIndex({
        count,
        position: index,
        ...(options.wrap === undefined ? {} : { wrap: options.wrap }),
        isDisabled: disabledAt,
      });
      if (targetIndex === -1) return;
      interruptMotion();
      const target = options.wrap === true && count > 0
        ? targetIndex + Math.round((motion.position - targetIndex) / count) * count
        : targetIndex;
      startSettle({ index: targetIndex, target }, moveOptions?.animate !== false);
    },
    refresh() {
      if (disposed) return;
      const count = countOfRows();
      interruptMotion();
      if (count === 0) {
        selected = -1;
        motion = { position: 0, velocity: 0, at: scheduler.now() };
        phase = "idle";
        publish();
        return;
      }
      const clamped = options.wrap === true
        ? motion.position
        : Math.min(count - 1, Math.max(0, motion.position));
      motion = { position: clamped, velocity: 0, at: scheduler.now() };
      const active = activeIndex();
      if (
        selected < 0 ||
        selected >= count ||
        disabledAt(selected)
      ) {
        selected = active;
      }
      phase = "idle";
      publish();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      interruptMotion();
      container.removeEventListener("wheel", onWheel);
      container.removeEventListener("pointerdown", onPointerDown);
      container.removeEventListener("pointermove", onPointerMove);
      container.removeEventListener("pointerup", finishPointer);
      container.removeEventListener("pointercancel", finishPointer);
      container.style.touchAction = previousTouchAction;
      container.removeAttribute("data-scrolling");
      container.removeAttribute("data-settling");
      container.removeAttribute("data-empty");
    },
  };
}
