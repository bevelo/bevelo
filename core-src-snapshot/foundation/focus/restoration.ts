// Focus restoration is the debt a dialog, a drawer, a menu and a delete button
// all owe the user: focus went into a part, the part went away, and focus must
// land where the user can carry on rather than on the page. The decision is a
// value problem — what had focus, what order it sat in, what still exists — so
// `restoreTarget` answers it from data and the caller makes the one `focus()`
// call.
//
// The rejected alternative is `remember()` storing an element and `restore()`
// calling `focus()` on it when it is connected. It reads as complete and it
// works in the demo, because the demo never deletes the focused row. The case
// that matters is the one it cannot answer: the element is gone, and the page
// now has focus and no way back.

/**
 * What focus remembers when it leaves a collection.
 * @experimental
 */
export interface FocusMemory {
  /** The key of the part that had focus, or null when focus was on the page. */
  readonly key: string | null;
  /** The keys of the collection when focus left, in document order. */
  readonly order: readonly string[];
}

/**
 * What focus remembers, for a later `restoreTarget`.
 *
 * The order is remembered with the key because the fallback needs it: without
 * the old order, "the row after the deleted one" is unanswerable, and the only
 * remaining options are "the first row" — which loses the user's place in a
 * thousand-row list — and "nothing".
 * @experimental
 */
export function focusMemory(key: string | null, order: readonly string[]): FocusMemory {
  return { key, order: [...order] };
}

/**
 * Where a restore should put focus.
 * @experimental
 */
export type RestoreDecision =
  | { readonly kind: "focus"; readonly key: string }
  | { readonly kind: "container" }
  | {
      readonly kind: "skip";
      readonly reason: "already-focused" | "moved" | "nothing";
    };

/**
 * What `restoreTarget` may be told about the page now.
 * @experimental
 */
export interface RestoreInputs {
  /** The parts still on the page and focusable, in current document order. */
  readonly available: readonly string[];
  /** The part that has focus now, or null when nothing does. */
  readonly active?: string | null;
  /**
   * Whether something outside this collection holds focus — a toast, a dialog
   * an action just opened, a field the user tabbed to. Focus that moved for a
   * reason must not be pulled back.
   */
  readonly elsewhere?: boolean;
  /**
   * Whether the collection's own container can take focus, as a dialog root
   * with tabindex="-1" can. It is the last resort: focus inside the region
   * beats focus on the page.
   */
  readonly container?: boolean;
}

/**
 * The part to focus instead of the one that is gone: the remembered part, else
 * the next one after it in the order it was remembered in, else the one before
 * it, else the container, else nothing.
 *
 * The direction is the point: the part after the hole is where the user's
 * attention was heading (the next row, the next tab), and the part before it is
 * where they came from. Both beat the first part, and a caller that has neither a
 * neighbour nor a container gets "nothing" rather than a focus() call the browser
 * will silently ignore.
 *
 * The decision is pure, so a second call decides the same thing; what must not
 * happen twice is the `focus()` — the `already-focused` reason is what makes a
 * second restore a no-op once the first one landed.
 * @experimental
 */
export function restoreTarget(memory: FocusMemory, now: RestoreInputs): RestoreDecision {
  const active = now.active ?? null;
  const target = nearby(memory, now.available);
  if (target !== null) {
    if (active === target) {
      return { kind: "skip", reason: "already-focused" };
    }
    if (now.elsewhere === true || active !== null) {
      return { kind: "skip", reason: "moved" };
    }
    return { kind: "focus", key: target };
  }
  if (now.container === true) {
    return now.elsewhere === true || active !== null
      ? { kind: "skip", reason: "moved" }
      : { kind: "container" };
  }
  return { kind: "skip", reason: "nothing" };
}

/**
 * The nearest part that survived, walking outwards from the remembered one.
 *
 * The walk stays inside the remembered order on purpose: a part that appeared
 * after focus left was never part of the user's context, and landing on it
 * would look like the list chose for them.
 */
function nearby(memory: FocusMemory, available: readonly string[]): string | null {
  const { key } = memory;
  if (key === null) {
    return null;
  }
  if (available.includes(key)) {
    return key;
  }
  const at = memory.order.indexOf(key);
  if (at === -1) {
    return null;
  }
  const after = memory.order.slice(at + 1).find((candidate) => available.includes(candidate));
  if (after !== undefined) {
    return after;
  }
  const before = memory.order
    .slice(0, at)
    .reverse()
    .find((candidate) => available.includes(candidate));
  return before ?? null;
}
