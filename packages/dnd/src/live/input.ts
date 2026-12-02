// The keyboard side of input: the lift keys, the keyboard map during a drag, and modifier
// tracking. The coordinator owns the pointer tracker.

import type { Axis } from "@bevelo/runtime";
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

