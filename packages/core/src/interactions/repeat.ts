// The stepper: press once, hold to keep stepping.
//
// A repeat is the simplest timed gesture there is — press fires one tick,
// holding fires more on a clock, leaving or releasing stops it — and the
// simplest timed gestures are where hand-rolled `setInterval` copies
// accumulate: a leaked timer per button, a repeat that survives its
// element, a context menu that interrupts the hold. One object owns the
// clock so every "hold to keep going" surface shares the fix.
//
// `bind(element)` attaches to one element and returns its detach — there
// is no delegation: a repeat button *is* the target, and `tick` receives
// the bound element so one factory serves a stepper pair. Two fingers on
// two buttons hold independently. Keyboard users never reach this path:
// a held key already repeats through native `click` events, which the
// component's click handler owns.
//
// @experimental — the shape may change in any minor release; it becomes
// @stable when a component ships on it.

import { atom } from "../signal";
import type { Cleanup, ReadonlySignal } from "../signal";
import type { AttrSink } from "../attaching";
import { repeatDelay } from "../foundation/repeat";
import type { RepeatPlan } from "../foundation/repeat";
import { directAttrs } from "./shared";

/** Options for {@link createRepeat}. */
export interface RepeatOptions {
  /** Fires on the press and on every repeat tick, with the bound element. */
  readonly tick: (element: Element) => void;
  /** Milliseconds held before the first repeat fires. @default 400 */
  readonly delay?: number;
  /** Milliseconds between repeats before acceleration. @default 60 */
  readonly interval?: number;
  /** Multiplier applied to the interval per repeat; below 1 speeds up. @default 1 */
  readonly accelerate?: number;
  /** Floor for the computed interval. @default 0 */
  readonly minInterval?: number;
  /** Whether input is refused right now, read per press. */
  readonly disabled?: () => boolean;
}

/** Options for {@link Repeat.bind}. */
export interface RepeatBindOptions {
  /** Where the transient `data-repeat-holding` marker goes. Default: direct
   * writes (the component path — the instance owns its DOM). `attach()`
   * passes `restoringAttrs()` so host markup comes back on dispose. */
  readonly attrs?: AttrSink;
}

/** The behaviour object {@link createRepeat} returns. */
export interface Repeat {
  /** Whether any bound element is being held. */
  readonly holding: ReadonlySignal<boolean>;
  /**
   * Wires press-and-hold repeat to `element`. The same element binds once;
   * a second bind is a no-op. Returns the cleanup.
   */
  bind(element: Element, options?: RepeatBindOptions): Cleanup;
  /** Ends every live hold and refuses new ones. Idempotent. */
  dispose(): void;
}

/**
 * Creates the repeat behaviour. DOM-free until `bind` — safe inside
 * `setup()` during `describe()` (SSR) and inside `create()` before mount.
 */
export function createRepeat(options: RepeatOptions): Repeat {
  const holding = atom(false);
  const bound = new WeakSet<Element>();
  const live = new Set<() => void>();
  let activeCount = 0;
  let disposed = false;

  const plan: RepeatPlan = {
    delay: options.delay ?? 400,
    interval: options.interval ?? 60,
    ...(options.accelerate === undefined ? {} : { accelerate: options.accelerate }),
    ...(options.minInterval === undefined ? {} : { minInterval: options.minInterval }),
  };

  return {
    holding,
    bind(element, bindOptions = {}) {
      if (disposed || bound.has(element)) {
        return () => {};
      }
      bound.add(element);
      const sink = bindOptions.attrs ?? directAttrs;
      const view = element.ownerDocument.defaultView;

      let timer: ReturnType<typeof setTimeout> | undefined;
      let repeats = 0;
      let active = false;
      /** The pointer and button holding the repeat; only they may end it. */
      let activePointerId: number | undefined;
      let activeButton: number | undefined;

      const stop = (): void => {
        if (!active) {
          return;
        }
        active = false;
        activePointerId = undefined;
        activeButton = undefined;
        if (timer !== undefined) {
          clearTimeout(timer);
          timer = undefined;
        }
        sink.set(element, "data-repeat-holding", undefined);
        view?.removeEventListener("blur", stop);
        live.delete(stop);
        activeCount -= 1;
        if (activeCount === 0) {
          holding.set(false);
        }
      };

      const fire = (): void => {
        timer = undefined;
        if (!active || disposed) {
          return;
        }
        repeats += 1;
        options.tick(element);
        timer = setTimeout(fire, repeatDelay(plan, repeats));
      };

      const onPointerDown = (event: Event): void => {
        if (disposed || active || options.disabled?.() === true) {
          return;
        }
        const e = event as PointerEvent;
        if (typeof e.pointerId !== "number" || e.isPrimary === false) {
          return;
        }
        if (e.pointerType === "mouse" && e.button !== 0) {
          return;
        }
        active = true;
        activePointerId = e.pointerId;
        activeButton = e.button;
        repeats = 0;
        sink.set(element, "data-repeat-holding", "");
        view?.addEventListener("blur", stop);
        live.add(stop);
        activeCount += 1;
        if (activeCount === 1) {
          holding.set(true);
        }
        options.tick(element);
        timer = setTimeout(fire, repeatDelay(plan, repeats));
      };

      // A release, cancel or leave ends the repeat only for the pointer and
      // button that started it: an auxiliary click's pointerup or a second
      // finger's lift must not stop a hold the user is still making.
      const onPointerEnd = (event: Event): void => {
        if (!active) {
          return;
        }
        const e = event as PointerEvent;
        if (activePointerId !== undefined && typeof e.pointerId === "number" && e.pointerId !== activePointerId) {
          return;
        }
        if (
          event.type === "pointerup" &&
          activeButton !== undefined &&
          typeof e.button === "number" &&
          e.button !== activeButton
        ) {
          return;
        }
        stop();
      };

      // A long press would otherwise raise the platform's context menu
      // mid-gesture; while held, the press owns the pointer.
      const onContextMenu = (event: Event): void => {
        if (active) {
          event.preventDefault();
        }
      };

      element.addEventListener("pointerdown", onPointerDown);
      element.addEventListener("pointerup", onPointerEnd);
      element.addEventListener("pointercancel", onPointerEnd);
      element.addEventListener("pointerleave", onPointerEnd);
      element.addEventListener("contextmenu", onContextMenu);

      return () => {
        stop();
        element.removeEventListener("pointerdown", onPointerDown);
        element.removeEventListener("pointerup", onPointerEnd);
        element.removeEventListener("pointercancel", onPointerEnd);
        element.removeEventListener("pointerleave", onPointerEnd);
        element.removeEventListener("contextmenu", onContextMenu);
        view?.removeEventListener("blur", stop);
        sink.restore?.();
      };
    },
    dispose() {
      disposed = true;
      for (const stop of [...live]) {
        stop();
      }
    },
  };
}

