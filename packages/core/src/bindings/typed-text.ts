// What a text control shows after someone types in it: the primitive's value,
// put back when a change was refused, without disturbing the caret or an input
// method's composition.
//
// Internal module: not a public subpath.

/** The parts of a text control this module reads and writes. */
interface TextTarget {
  value: string;
  selectionStart?: number | null;
  setSelectionRange?: (start: number, end: number) => void;
}

/** The controls with a composition in progress. The input method owns their text until it ends. */
const composing = /* @__PURE__ */ new WeakSet<object>();

/** The controls whose typed text a controlled host has been told of and not yet answered. */
const awaiting = /* @__PURE__ */ new WeakSet<object>();

/** Whether the control's text is an input method's, or waits for its host, so nothing may write over it. */
export const isTextHeld = (el: object): boolean => composing.has(el) || awaiting.has(el);

/** Follows compositions in an element whose primitive has no handlers for them. Returns the unbind. */
export function bindComposition(el: Element): () => void {
  el.addEventListener("compositionstart", trackComposition);
  el.addEventListener("compositionend", trackComposition);
  return () => {
    el.removeEventListener("compositionstart", trackComposition);
    el.removeEventListener("compositionend", trackComposition);
    composing.delete(el);
  };
}

/** Marks a composition's start or end from its event. */
export function trackComposition(event: unknown): void {
  const { target, type } = event as { target?: unknown; type?: unknown };
  if (typeof target !== "object" || target === null) {
    return;
  }
  if (type === "compositionstart") {
    composing.add(target);
  } else {
    composing.delete(target);
  }
}

/** Writes `live` into the control, keeping the caret where it was. */
function restoreText(el: TextTarget, live: string): void {
  if (el.value === live) {
    return;
  }
  const before = el.value;
  const caret = el.selectionStart ?? null;
  el.value = live;
  // A date, time, email or number input has no selection, and setting one throws.
  if (caret !== null && el.setSelectionRange !== undefined) {
    const at = Math.max(0, caret - (before.length - live.length));
    el.setSelectionRange(at, at);
  }
}

/**
 * Shows the primitive's value after typing was reported.
 *
 * `owned` is a change a controlled host was told of and did not cancel. Its
 * value arrives with the host's own update, so it is compared once that has
 * run: writing the old value back first would move the caret to the end.
 */
export function settleTypedText(target: object, event: unknown, live: () => string, owned: boolean): void {
  if (composing.has(target) || (event as { isComposing?: boolean }).isComposing === true) {
    return;
  }
  const el = target as TextTarget;
  if (!owned) {
    restoreText(el, live());
    return;
  }
  const typed = el.value;
  awaiting.add(target);
  queueMicrotask(() => {
    awaiting.delete(target);
    if (!composing.has(target) && el.value === typed) {
      restoreText(el, live());
    }
  });
}

/**
 * Reports typing in a control whose binding writes the primitive's text on every
 * state change. A controlled control is held while its host is told, so those
 * writes do not put the old text back.
 */
export function reportTypedText(event: unknown, report: () => void, live: () => string, controlled: boolean): void {
  const target = (event as { target?: unknown } | null)?.target;
  if (!controlled || typeof target !== "object" || target === null) {
    report();
    return;
  }
  awaiting.add(target);
  try {
    report();
  } finally {
    awaiting.delete(target);
    settleTypedText(target, event, live, true);
  }
}
