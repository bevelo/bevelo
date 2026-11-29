// Focus preservation utilities for composed widgets. Framework commits and
// presses inside auxiliary controls both try to move focus for reasons that
// are not the user's intent; these two bindings own only those DOM facts.
//
// @experimental — the shape may change in any minor release.

/** Cancel function for a scheduled focus keep. */
export type KeepFocusCancel = () => void;

/**
 * Restores focus to the element `element()` currently returns, once in a
 * microtask and once in a task. The two timings cover frameworks that move or
 * replace a focused element in the same commit and frameworks that render one
 * task later. The restore fires only when focus fell to the page, disappeared,
 * or landed on an ancestor of the replacement; focus that moved to another
 * real control is user intent and is left alone.
 */
export function keepFocus(element: () => HTMLElement | undefined): KeepFocusCancel {
  let cancelled = false;
  const restore = () => {
    if (cancelled) return;
    const target = element();
    if (target === undefined) return;
    const active = target.ownerDocument.activeElement;
    const lost = active === null || active === target.ownerDocument.body || !active.isConnected || active.contains(target);
    if (active !== target && lost) target.focus();
  };
  queueMicrotask(restore);
  const timer = setTimeout(restore);
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}

/** Options for {@link bindPressKeepsFocus}. */
export interface PressKeepsFocusOptions {
  /** Whether pressing a text-entry element inside the region may focus it. Defaults to true. */
  readonly allowTextEntry?: boolean;
}

/** Press-focus binding. */
export interface PressKeepsFocusBinding {
  dispose(): void;
}

function textEntry(element: Element): boolean {
  return element.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null;
}

/**
 * Prevents presses inside `element` from taking focus away from wherever the
 * user is typing, like a combobox field outside its listbox. Native text entry
 * inside the region remains focusable by default; pressing another control is
 * cancellation of the browser's focus move, not cancellation of click.
 */
export function bindPressKeepsFocus(
  element: HTMLElement,
  options: PressKeepsFocusOptions = {},
): PressKeepsFocusBinding {
  const onPress = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (options.allowTextEntry !== false && textEntry(target)) return;
    event.preventDefault();
  };
  element.addEventListener("pointerdown", onPress);
  // Firefox still moves focus on mousedown after a cancelled pointerdown.
  element.addEventListener("mousedown", onPress);
  return {
    dispose() {
      element.removeEventListener("pointerdown", onPress);
      element.removeEventListener("mousedown", onPress);
    },
  };
}
