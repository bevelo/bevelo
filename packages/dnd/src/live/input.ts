// Pointer and keyboard input turned into coordinator calls: one runtime pointer tracker
// for every handle, the keyboard map, and modifier tracking.

import { createPointerTracker } from "@bevelo/runtime";
import type { ActivationConstraints, Axis, Point } from "@bevelo/runtime";
import type { Modifiers, StepDirection } from "../pure/state";

/** What a key does during a keyboard drag. */
export type KeyIntent = { readonly type: "step"; readonly direction: StepDirection } | { readonly type: "drop" | "cancel" };

/** Whether `key` lifts an item from its handle. */
export function isLiftKey(key: string): boolean {
  return key === " " || key === "Enter";
}

/**
 * The keyboard map. Along the zone axis the arrows step between gaps; across it they move
 * between zones, or indent and outdent in a tree (mirrored in RTL). Space and Enter drop,
 * Escape cancels; any other key is not the drag's.
 */
export function keyboardIntent(key: string, axis: Axis, tree: boolean, rtl: boolean): KeyIntent | null {
  if (isLiftKey(key)) return { type: "drop" };
  if (key === "Escape") return { type: "cancel" };
  const left = rtl ? "ArrowRight" : "ArrowLeft";
  const right = rtl ? "ArrowLeft" : "ArrowRight";
  const [back, forward, crossBack, crossForward] =
    axis === "y" ? ["ArrowUp", "ArrowDown", left, right] : [left, right, "ArrowUp", "ArrowDown"];
  const step = (direction: StepDirection): KeyIntent => ({ type: "step", direction });
  if (key === back) return step("prev");
  if (key === forward) return step("next");
  if (key === crossBack) return step(tree ? "outdent" : "zone-prev");
  if (key === crossForward) return step(tree ? "indent" : "zone-next");
  return null;
}

/** The modifier keys an event carries. */
export function modifiersOf(event: KeyboardEvent | MouseEvent): Modifiers {
  return { alt: event.altKey, shift: event.shiftKey, ctrl: event.ctrlKey, meta: event.metaKey };
}

/** What input reports to the coordinator. */
export interface InputSink {
  /** Constraints for a press on a handle of `key`; null refuses it. */
  activation(key: string, el: HTMLElement, event: PointerEvent): ActivationConstraints | null | undefined;
  activate(at: Point): void;
  move(at: Point): void;
  release(): void;
  cancel(): void;
  /** A keydown on a handle of `key`. */
  keydown(key: string, el: HTMLElement, event: KeyboardEvent): void;
}

export interface Input {
  /** Makes `el` start drags of `key` by pointer and keyboard. Returns the detach. */
  bind(el: HTMLElement, key: string): () => void;
  dispose(): void;
}

/**
 * One runtime pointer tracker for every handle. The tracker calls the activation resolver
 * from the pressed handle's own listener, so `currentTarget` names the handle and its key.
 */
export function createInput(doc: Document, sink: InputSink): Input {
  const keys = new Map<EventTarget, string>();
  const tracker = createPointerTracker({
    document: doc,
    activation(event) {
      const el = event.currentTarget as HTMLElement | null;
      const key = el === null ? undefined : keys.get(el);
      return el === null || key === undefined ? null : sink.activation(key, el, event);
    },
    onSignal(signal) {
      const at = { x: signal.x, y: signal.y };
      if (signal.phase === "activate") sink.activate(at);
      else if (signal.phase === "move") sink.move(at);
      else if (signal.phase === "release") sink.release();
      else if (signal.phase === "cancel") sink.cancel();
    },
  });
  return {
    bind(el, key) {
      const onKey = (event: KeyboardEvent): void => sink.keydown(key, el, event);
      keys.set(el, key);
      el.addEventListener("keydown", onKey);
      const detach = tracker.attach(el);
      return () => {
        if (keys.get(el) === key) keys.delete(el);
        el.removeEventListener("keydown", onKey);
        detach();
      };
    },
    dispose: () => tracker.dispose(),
  };
}
