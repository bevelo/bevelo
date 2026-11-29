// The pad: press-and-drag mapped to a value, live.
//
// A pad is the direct-manipulation primitive a colour square, a hue strip
// and every future "position means value" surface share: the pointer lands,
// the value follows it frame by frame, release ends the gesture. There is no
// draft and no snap — every position on a pad is a valid value, so `change`
// fires on the press and on every move, and cancel simply stops listening
// (the last value already committed is the honest resting state).
//
// One object, two front doors, same as swipe: `bind(scope)` delegates — one
// pointerdown on the scope, the pad resolved lazily inside the gesture — for
// host markup and tests; `press(event, pad)` is the declarative door a
// component's `on.pointerdown` calls when its own element *is* the pad
// (including composed parts, where no scope exists to delegate from).
//
// @experimental — the shape may change in any minor release; it becomes
// @stable when a component ships on it.

import { atom } from "../signal";
import type { Atom, Cleanup, ReadonlySignal } from "../signal";
import type { AttrSink } from "../attaching";
import { areaPoint } from "../foundation/direct-manipulation/area";
import type { AreaPoint } from "../foundation/direct-manipulation/area";
import { closestPart, directAttrs } from "./shared";

/** Options for {@link createArea}. */
export interface AreaOptions<T> {
  /**
   * The pad position as a value. Called on the press and on every move with
   * the normalized point (0..1 per axis, clamped to the pad's box) and the
   * pad element, for maps that need more than the fractions.
   */
  readonly map: (point: AreaPoint, pad: Element) => T;
  /**
   * The commit path: every mapped value, live. Press and each move both
   * arrive here — a pad has no "uncommitted" position worth deferring.
   */
  readonly change: (value: T) => void;
  /** Whether the pad refuses input right now, read per press. */
  readonly disabled?: () => boolean;
}

/** Options for {@link Area.bind}. */
export interface AreaBindOptions {
  /** The pad selector, resolved lazily inside each gesture.
   * @default "[data-area]" */
  readonly pad?: string;
  /** Where the transient `data-area-dragging` marker goes. Default: direct
   * writes (the component path — the instance owns its DOM). `attach()`
   * passes `restoringAttrs()` so host markup comes back on dispose. */
  readonly attrs?: AttrSink;
}

/** The behaviour object {@link createArea} returns. */
export interface Area<T> {
  /** Whether a pointer drag is in flight. */
  readonly dragging: ReadonlySignal<boolean>;
  /**
   * Wires pointer drag to every pad under `scope`. Parts resolve lazily
   * inside each gesture, so pads added later need no re-bind. Returns the
   * cleanup.
   */
  bind(scope: Element | Document, options?: AreaBindOptions): Cleanup;
  /**
   * The declarative door: starts a drag session from a press event the
   * caller already resolved to `pad`. Returns whether the press was claimed
   * — false when disabled, non-primary, or a drag is already in flight.
   */
  press(event: PointerEvent, pad: Element): boolean;
  /** Releases internal state and any live session. Idempotent. */
  dispose(): void;
}

interface Session {
  readonly pad: Element;
  readonly pointerId: number;
  /** The button that started the gesture; only its release ends the session. */
  readonly button: number;
  readonly doc: Document;
  readonly sink: AttrSink;
}

/**
 * Creates the pad behaviour. DOM-free until `bind` or `press` — safe inside
 * `setup()` during `describe()` (SSR) and inside `create()` before mount.
 */
export function createArea<T>(options: AreaOptions<T>): Area<T> {
  const dragging = atom(false);
  let session: Session | null = null;
  let disposed = false;

  const emit = (pad: Element, event: PointerEvent): void => {
    options.change(options.map(areaPoint(event.clientX, event.clientY, pad.getBoundingClientRect()), pad));
  };

  const endSession = (s: Session): void => {
    s.doc.removeEventListener("pointermove", onPointerMove, true);
    s.doc.removeEventListener("pointerup", onPointerUp, true);
    s.doc.removeEventListener("pointercancel", onPointerCancel, true);
    try {
      (s.pad as HTMLElement).releasePointerCapture?.(s.pointerId);
    } catch {
      // Never captured, or the browser already released it.
    }
    s.sink.set(s.pad, "data-area-dragging", undefined);
    if (session === s) {
      session = null;
    }
    dragging.set(false);
  };

  function onPointerMove(event: Event): void {
    const s = session;
    if (s === null) {
      return;
    }
    const e = event as PointerEvent;
    if (e.pointerId !== s.pointerId) {
      return;
    }
    emit(s.pad, e);
  }

  function onPointerUp(event: Event): void {
    const s = session;
    if (s === null) {
      return;
    }
    const e = event as PointerEvent;
    if (e.pointerId !== s.pointerId) {
      return;
    }
    // An auxiliary button's release carries the same pointerId; only the
    // gesture button's up ends the session.
    if (e.button !== s.button) {
      return;
    }
    emit(s.pad, e);
    endSession(s);
  }

  function onPointerCancel(event: Event): void {
    const s = session;
    if (s === null) {
      return;
    }
    const e = event as PointerEvent;
    if (e.pointerId !== s.pointerId) {
      return;
    }
    endSession(s);
  }

  const start = (event: PointerEvent, pad: Element, sink: AttrSink): boolean => {
    if (disposed || session !== null || options.disabled?.() === true) {
      return false;
    }
    if (event.isPrimary === false) {
      return false;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return false;
    }
    session = { pad, pointerId: event.pointerId, button: event.button, doc: pad.ownerDocument, sink };
    try {
      (pad as HTMLElement).setPointerCapture?.(event.pointerId);
    } catch {
      // jsdom has no capture; a detached node throws. The document listeners
      // already cover the whole gesture either way.
    }
    sink.set(pad, "data-area-dragging", "");
    dragging.set(true);
    emit(pad, event);
    const s = session;
    s.doc.addEventListener("pointermove", onPointerMove, true);
    s.doc.addEventListener("pointerup", onPointerUp, true);
    s.doc.addEventListener("pointercancel", onPointerCancel, true);
    return true;
  };

  return {
    dragging,
    bind(scope, bindOptions = {}) {
      const padSel = bindOptions.pad ?? "[data-area]";
      const sink = bindOptions.attrs ?? directAttrs;
      const onPointerDown = (event: Event): void => {
        if (typeof PointerEvent === "undefined" || !(event instanceof PointerEvent)) {
          return;
        }
        const pad = closestPart(event.target, padSel, scope);
        if (pad === undefined) {
          return;
        }
        start(event, pad, sink);
      };
      scope.addEventListener("pointerdown", onPointerDown, true);
      return () => {
        scope.removeEventListener("pointerdown", onPointerDown, true);
        if (session !== null) {
          endSession(session);
        }
        sink.restore?.();
      };
    },
    press(event, pad) {
      return start(event, pad, directAttrs);
    },
    dispose() {
      disposed = true;
      if (session !== null) {
        endSession(session);
      }
    },
  };
}
