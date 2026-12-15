// Where the pointer is and whether it is being used, as a decision that keeps
// the clock as an argument.
//
// Two questions hide a global and a bug each: "has the pointer been still for N
// milliseconds" (a hint that hides itself, a toolbar that fades, a screenshot
// overlay that clears) and "is a press in flight" (a drag must not be interrupted
// by the answer to the first question). Written inline, the first reads
// `Date.now()` in a module that then cannot be tested without faking time, and the
// second is forgotten — so a long press on a slider hides the value it is
// dragging.
//
// So: the clock is a parameter, the state is a value, and the adapter that listens
// for pointer events and schedules the idle timer lives in `dom.ts`. The event is
// read structurally — a `PointerEvent` has `type` and `pointerType` — so a test
// passes `{ type: "pointermove", pointerType: "touch" }` and a component passes its
// event.
//
// @experimental — the shape may change in any minor release; it becomes semver-stable
// when a component ships on it.

/** The device the pointer is, as browsers report it in `pointerType`. */
export type PointerKind = "mouse" | "touch" | "pen" | "unknown";

/**
 * The least an event has to say. A `PointerEvent` fits as it is.
 * @experimental
 */
export interface PointerSignal {
  /** "pointermove", "pointerdown", "pointerup", "pointercancel", "wheel". */
  readonly type: string;
  readonly pointerType?: string;
}

/**
 * What the tracker remembers, and all it remembers.
 * @experimental
 */
export interface PointerState {
  /** When the last activity happened, on the caller's clock. */
  readonly activity: number;
  readonly kind: PointerKind;
  /** A button or a finger is down: the pointer may be still without being idle. */
  readonly pressing: boolean;
}

/**
 * How long a still pointer stays awake before it counts as idle. Three seconds:
 * long enough that reading a panel does not dismiss it, short enough that the
 * chrome is gone before the user's hand reaches the keyboard.
 * @experimental
 */
export const IDLE_AFTER = 3000;

/** The kinds an event may name. Anything else — including the empty string Safari
 * before 13 sends for a mouse — leaves the known kind alone. */
const KINDS = /* @__PURE__ */ new Set<string>(["mouse", "touch", "pen"]);

/** The event types that are activity. `pointerleave` is deliberately absent: the
 * pointer leaving the window is the moment idling should begin, not activity, and
 * counting it keeps a tooltip open forever after the cursor has gone. */
const ACTIVITY = /* @__PURE__ */ new Set<string>([
  "pointermove",
  "pointerdown",
  "pointerup",
  "pointercancel",
  "wheel",
]);

/** A clock reading the tracker can use. A non-finite one is not a reading: it
 * makes every later subtraction NaN, so it is refused here instead of spreading. */
function clockOf(now: number): number | undefined {
  return Number.isFinite(now) ? now : undefined;
}

/** The kind an event names, or the one already known. */
function kindOf(signal: PointerSignal, previous: PointerKind): PointerKind {
  const named = signal.pointerType;
  if (typeof named === "string" && KINDS.has(named)) {
    return named as PointerKind;
  }
  return previous;
}

/**
 * The state a tracker starts in.
 *
 * A caller passes the clock it will keep using — `pointerState(performance.now())`
 * — because starting at 0 and comparing against a clock that starts at 500000
 * makes the first idle check see an hour of stillness.
 * @experimental
 */
export function pointerState(now = 0): PointerState {
  return { activity: clockOf(now) ?? 0, kind: "unknown", pressing: false };
}

/**
 * The state after one event.
 *
 * Three rules:
 *
 * - An event type the tracker does not own leaves everything alone. `pointerenter`
 *   and `pointerleave` are not activity, and a component that passes every event it
 *   receives must not have its hint kept alive by the one that means "gone".
 * - The clock is only written when it can be read. A broken clock still updates the
 *   press and the device: losing those makes a drag look abandoned, while losing the
 *   timestamp only makes the next idle check answer from the last good reading.
 * - A press keeps the tracker awake through {@link pointerIdle}, not here: this
 *   function reports the state, and the decision about idleness belongs to the
 *   question.
 * @experimental
 */
export function pointerActivity(
  state: PointerState,
  signal: PointerSignal,
  now: number,
): PointerState {
  if (!ACTIVITY.has(signal.type)) {
    return state;
  }
  const kind = kindOf(signal, state.kind);
  const stamp = clockOf(now);
  const pressing =
    signal.type === "pointerdown"
      ? true
      : signal.type === "pointerup" || signal.type === "pointercancel"
        ? false
        : state.pressing;
  if (stamp === undefined) {
    return { activity: state.activity, kind, pressing };
  }
  return { activity: stamp, kind, pressing };
}

/**
 * The threshold {@link pointerIdle} will use for these options.
 *
 * Exported because an adapter that schedules a timer needs the same number the
 * decision compares against; reading the option again with its own fallback is how
 * a timer ends up waking a millisecond before the decision agrees that the pointer
 * is idle. A threshold that cannot be used — zero, negative, NaN, infinite — is
 * {@link IDLE_AFTER}, not a pointer that is idle on every read.
 * @experimental
 */
export function idleThreshold(options: { readonly idleAfter?: number } = {}): number {
  return typeof options.idleAfter === "number" &&
    Number.isFinite(options.idleAfter) &&
    options.idleAfter > 0
    ? options.idleAfter
    : IDLE_AFTER;
}

/**
 * The idle question, answered from the state and a clock reading.
 *
 * `waited` is clamped at zero: a clock that went backwards (a fake clock in a
 * test, a monotonic clock reset by a sleep) must not produce a negative wait,
 * which would read as "idle for -4 seconds" and, in the caller's comparison, as
 * idle forever. A press suppresses idle while the press lasts — the number a
 * slider shows while the thumb is held is the case, and a value that disappears
 * mid-drag is worse than a hint that stays a moment too long.
 *
 * The threshold is inclusive: "idle after 3000 ms" means 3000 ms is enough. A
 * threshold that cannot be used (zero, negative, NaN, infinite) falls back to
 * {@link IDLE_AFTER} rather than making the pointer idle on every read.
 * @experimental
 */
export function pointerIdle(
  state: PointerState,
  now: number,
  options: { readonly idleAfter?: number } = {},
): { readonly idle: boolean; readonly waited: number } {
  const threshold = idleThreshold(options);
  const stamp = clockOf(now);
  if (stamp === undefined) {
    return { idle: false, waited: 0 };
  }
  const waited = Math.max(0, stamp - state.activity);
  return { idle: !state.pressing && waited >= threshold, waited };
}
