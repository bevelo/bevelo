// Sensors turn device events into drag events. They are reducers, not listeners:
// no DOM, no timers, no time reads of their own. That is the difference from
// dnd-kit, where a sensor installs listeners and calls back into a React context
// and therefore cannot be run without a browser. Here a whole pointer gesture or
// keyboard sequence is a list of plain objects.
//
// A sensor never owns its state: the reducer receives undefined before the first
// event, so the session can hold any sensor without knowing the shape of its
// initial state, and a cancel can reset it to "never seen an event" instead of
// replaying a synthetic event through a reducer it does not understand.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Clock } from "./clock";
import type { Point } from "./geometry";

/** Why a drag was cancelled; the binding forwards this to its announcements. */
export type CancelReason = "escape" | "pointercancel" | "released" | "external" | "tolerance";

/**
 * What a sensor produces. The session consumes it, so the pointer sensor and the
 * keyboard sensor feed one machine: "a keyboard drag is the same machine run".
 *
 * A press emits start before the movement threshold is crossed, which is what
 * gives the machine its pending state; activate is the moment the item is really
 * being dragged, and a cancel before it is indistinguishable from a click.
 */
export type DragEvent =
  | { readonly type: "start"; readonly id: string; readonly atTime: number }
  | { readonly type: "activate" }
  | { readonly type: "move"; readonly by: Point; readonly pointer?: Point }
  | { readonly type: "drop" }
  | { readonly type: "cancel"; readonly reason: CancelReason }
  | { readonly type: "settle" };

/** A reducer step: the next state, and the drag events this event produced. */
export interface SensorResult<S> {
  readonly state: S;
  readonly emit?: readonly DragEvent[];
}

/** A pure device-to-drag transducer, injected into the session. */
export type SensorReducer<S, Event> = (state: S | undefined, event: Event) => SensorResult<S>;

/** Options for the pointer sensor; the defaults live here once. */
export interface PointerSensorOptions {
  /** How far the pointer must travel before a press becomes a drag. */
  readonly activationDistance?: number;
  /** How long a press must be held before it activates regardless of distance. */
  readonly delayMs?: number;
  /**
   * How far a press waiting on `delayMs` may drift before the wait is abandoned.
   *
   * This is what keeps a touch long-press from stealing a scroll: the finger
   * travels past the tolerance while the delay is still pending, the press is
   * cancelled, and the browser's own scroll wins. Without it a held-then-scrolled
   * touch activates mid-gesture, which is the bug the delay exists to prevent.
   */
  readonly delayTolerance?: number;
  /** Injected so a test can decide what "held long enough" means. */
  readonly clock: Clock;
}

/** The pointer sensor has not seen a press. */
export interface IdlePointerState {
  readonly phase: "idle";
}

/** A press is being watched; the drag has not started yet. */
export interface PressedPointerState {
  readonly phase: "pressed";
  readonly id: string;
  readonly pointerId: number;
  readonly origin: Point;
  readonly pressedAt: number;
}

/** The pointer owns an active drag; every move is measured from the last one. */
export interface ActivePointerState {
  readonly phase: "active";
  readonly id: string;
  readonly pointerId: number;
  readonly last: Point;
  readonly startedAt: number;
}

/** Everything the pointer sensor remembers between events. */
export type PointerSensorState = IdlePointerState | PressedPointerState | ActivePointerState;

/**
 * Device events the pointer sensor accepts. Times are not carried: the sensor
 * reads its injected clock at the moment of the event, which is the only place
 * that knows what "now" means.
 */
export type PointerSensorEvent =
  | { readonly type: "pointerdown"; readonly id: string; readonly pointerId: number; readonly at: Point }
  | { readonly type: "pointermove"; readonly pointerId: number; readonly at: Point }
  | { readonly type: "pointerup"; readonly pointerId: number; readonly at: Point }
  | { readonly type: "pointercancel"; readonly pointerId: number; readonly at: Point };

const IDLE_POINTER: IdlePointerState = { phase: "idle" };

/**
 * A drag that starts after N pixels of travel or a long press.
 *
 * The threshold is deliberately checked on pointermove rather than on
 * pointerdown: starting on the press would swallow every click, and the whole
 * point of the pending state is that a click and a drag can share a press.
 *
 * Events from a pointer other than the one that pressed are ignored, because a
 * second finger must not steer the drag the first one started.
 */
export function createPointerSensor(
  options: PointerSensorOptions,
): SensorReducer<PointerSensorState, PointerSensorEvent> {
  const { activationDistance = 4, delayMs = 0, delayTolerance, clock } = options;
  return (state, event) => {
    const current = state ?? IDLE_POINTER;

    if (current.phase === "idle") {
      if (event.type !== "pointerdown") return { state: current };
      const now = clock.now();
      return {
        state: {
          phase: "pressed",
          id: event.id,
          pointerId: event.pointerId,
          origin: event.at,
          pressedAt: now,
        },
        emit: [{ type: "start", id: event.id, atTime: now }],
      };
    }

    if (current.phase === "pressed") {
      if (event.type === "pointerdown") return { state: current };
      if (event.pointerId !== current.pointerId) return { state: current };

      if (event.type === "pointerup") {
        return { state: IDLE_POINTER, emit: [{ type: "cancel", reason: "released" }] };
      }
      if (event.type === "pointercancel") {
        return { state: IDLE_POINTER, emit: [{ type: "cancel", reason: "pointercancel" }] };
      }

      const now = clock.now();
      const elapsed = now - current.pressedAt;
      const distance = Math.hypot(event.at.x - current.origin.x, event.at.y - current.origin.y);
      // A delay of 0 means "no long press"; otherwise holding long enough
      // activates even with no movement, which is how a touch long-press drag
      // starts. The reducer has no timer, so the binding ticks it with a
      // pointermove at the held point once the delay has passed.
      const held = delayMs > 0 && elapsed >= delayMs;
      // Still waiting on the delay and the pointer has drifted past the
      // tolerance: the gesture is a scroll or a sloppy press, not a long-press
      // drag. The check runs before activation so distance cannot rescue a
      // scroll — dnd-kit's tolerance bounds every sample inside the delay
      // window, not only the ones under the distance threshold.
      if (delayMs > 0 && delayTolerance !== undefined && !held && distance > delayTolerance) {
        return { state: IDLE_POINTER, emit: [{ type: "cancel", reason: "tolerance" }] };
      }
      if (held || distance >= activationDistance) {
        return {
          state: {
            phase: "active",
            id: current.id,
            pointerId: current.pointerId,
            // `last` stays at the press, not at this sample: the drag's delta is
            // measured from where the finger landed, so the first move after
            // activation reports the whole travel — including what the
            // activating sample already covered. Measuring from the activation
            // point instead leaves the preview lagging the pointer by whatever
            // that sample crossed, and a release before the next move drops with
            // no collision at all.
            last: current.origin,
            startedAt: now,
          },
          emit: [{ type: "activate" }],
        };
      }
      return { state: current };
    }

    if (event.type === "pointerdown") return { state: current };
    if (event.pointerId !== current.pointerId) return { state: current };

    if (event.type === "pointerup") {
      return { state: IDLE_POINTER, emit: [{ type: "drop" }] };
    }
    if (event.type === "pointercancel") {
      return { state: IDLE_POINTER, emit: [{ type: "cancel", reason: "pointercancel" }] };
    }

    const by = { x: event.at.x - current.last.x, y: event.at.y - current.last.y };
    return {
      state: { ...current, last: event.at },
      emit: [{ type: "move", by, pointer: event.at }],
    };
  };
}

/** Options for the keyboard sensor; the defaults live here once. */
export interface KeyboardSensorOptions {
  /** Distance of one arrow press, or a pure measurement of the current layout. */
  readonly step?: number | (() => number);
  /** Distance of an arrow press with Shift held, or the same kind of measurement. */
  readonly stepLarge?: number | (() => number);
  /** Injected for the same reason as the pointer sensor's. */
  readonly clock: Clock;
}

/** No key-driven drag is running. */
export interface IdleKeyboardState {
  readonly phase: "idle";
}

/** A key-driven drag is running; the session holds the accumulated delta. */
export interface ActiveKeyboardState {
  readonly phase: "active";
  readonly id: string;
  readonly startedAt: number;
}

/** Everything the keyboard sensor remembers between events. */
export type KeyboardSensorState = IdleKeyboardState | ActiveKeyboardState;

/**
 * A key event, already normalised by the binding.
 *
 * The id is only needed to begin a drag (it is the item that has focus); once a
 * drag is running the session is the source of truth for what is active. key is
 * a plain string so the binding can forward KeyboardEvent.key without this
 * module importing the DOM.
 */
export type KeyboardSensorEvent = {
  readonly type: "keydown";
  readonly key: string;
  readonly id?: string;
  readonly shiftKey?: boolean;
};

const IDLE_KEYBOARD: IdleKeyboardState = { phase: "idle" };

/** Space arrives as " " in modern browsers and as the legacy names elsewhere. */
const ACTIVATE_KEYS = new Set([" ", "Spacebar", "Space", "Enter"]);
const CANCEL_KEYS = new Set(["Escape", "Esc"]); // Esc is the legacy name

/**
 * A keyboard drag: Space or Enter lifts the focused item, arrows move it, Space
 * or Enter drops it and Escape cancels.
 *
 * The sensor emits exactly the events the pointer sensor emits, so the machine
 * (and its sorting) runs unchanged for both input methods. Shift picks the large
 * step, because the key set in the spec is arrows/space/enter/escape and there is
 * no other way to ask for a bigger jump.
 */
export function createKeyboardSensor(
  options: KeyboardSensorOptions,
): SensorReducer<KeyboardSensorState, KeyboardSensorEvent> {
  const { step = 20, stepLarge = 40, clock } = options;
  const read = (value: number | (() => number)): number =>
    typeof value === "function" ? value() : value;
  return (state, event) => {
    const current = state ?? IDLE_KEYBOARD;

    if (current.phase === "idle") {
      if (!ACTIVATE_KEYS.has(event.key) || event.id === undefined) return { state: current };
      const now = clock.now();
      return {
        state: { phase: "active", id: event.id, startedAt: now },
        emit: [
          { type: "start", id: event.id, atTime: now },
          { type: "activate" },
        ],
      };
    }

    if (CANCEL_KEYS.has(event.key)) {
      return { state: IDLE_KEYBOARD, emit: [{ type: "cancel", reason: "escape" }] };
    }
    if (ACTIVATE_KEYS.has(event.key)) {
      return { state: IDLE_KEYBOARD, emit: [{ type: "drop" }] };
    }

    const size = event.shiftKey === true ? read(stepLarge) : read(step);
    const by = keyDelta(event.key, size);
    if (by === undefined) return { state: current };
    return { state: current, emit: [{ type: "move", by }] };
  };
}

/** The movement one arrow key asks for, or undefined for a key we do not handle. */
function keyDelta(key: string, step: number): Point | undefined {
  switch (key) {
    case "ArrowUp":
      return { x: 0, y: -step };
    case "ArrowDown":
      return { x: 0, y: step };
    case "ArrowLeft":
      return { x: -step, y: 0 };
    case "ArrowRight":
      return { x: step, y: 0 };
    default:
      return undefined;
  }
}

/** The activation policy a composed input sensor reads for every press. */
export interface DragInputActivation {
  readonly distance: number;
  readonly delayMs: number;
  readonly delayTolerance?: number;
}

/** A device event names its channel so one reducer can hold both sensor states. */
export type DragInputSensorEvent =
  | { readonly channel: "pointer"; readonly event: PointerSensorEvent }
  | { readonly channel: "keyboard"; readonly event: KeyboardSensorEvent };

/** The independent pointer and keyboard states of a composed input sensor. */
export interface DragInputSensorState {
  readonly pointer?: PointerSensorState;
  readonly keyboard?: KeyboardSensorState;
}

/** What a composed pointer/keyboard input sensor needs. */
export interface DragInputSensorOptions {
  /** Read synchronously for each event, so host options can change between drags. */
  readonly activation: () => DragInputActivation;
  /** One ordinary arrow step, usually measured from the current layout. */
  readonly keyboardStep: () => number;
  /** One shifted arrow step; defaults to twice the ordinary step. */
  readonly keyboardStepLarge?: () => number;
}

/** A pure pointer/keyboard transducer plus the clock input its events carry. */
export interface DragInputSensor {
  readonly reducer: SensorReducer<DragInputSensorState, DragInputSensorEvent>;
  /** Sets the time the next dispatched event happened at. */
  readonly setTime: (atTime: number) => void;
}

/**
 * Composes the pointer and keyboard sensors behind one reducer.
 *
 * The composition is small, but it is the part every strict drag primitive would
 * otherwise copy: sensor state is channel-independent, device time is an input
 * rather than a platform read, and activation options are re-read without
 * resetting sensor state in the middle of a gesture.
 */
export function createDragInputSensor(options: DragInputSensorOptions): DragInputSensor {
  let atTime = 0;
  const clock = { now: () => atTime };
  const pointer: SensorReducer<PointerSensorState, PointerSensorEvent> = (state, event) => {
    const activation = options.activation();
    return createPointerSensor({
      activationDistance: activation.distance,
      delayMs: activation.delayMs,
      ...(activation.delayTolerance === undefined ? {} : { delayTolerance: activation.delayTolerance }),
      clock,
    })(state, event);
  };
  const keyboard = createKeyboardSensor({
    step: options.keyboardStep,
    stepLarge: options.keyboardStepLarge ?? (() => options.keyboardStep() * 2),
    clock,
  });
  return {
    setTime(next) {
      atTime = next;
    },
    reducer(state, input) {
      if (input.channel === "pointer") {
        const result = pointer(state?.pointer, input.event);
        return {
          state: { ...(state ?? {}), pointer: result.state },
          ...(result.emit === undefined ? {} : { emit: result.emit }),
        };
      }
      const result = keyboard(state?.keyboard, input.event);
      return {
        state: { ...(state ?? {}), keyboard: result.state },
        ...(result.emit === undefined ? {} : { emit: result.emit }),
      };
    },
  };
}
