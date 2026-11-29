// The roving tab stop as a pure model, for the bars that use one.
//
// `../engines/roving.ts` is the DOM engine: it reads and writes tabindex, calls
// focus() and listens on a container. A headless primitive has no element, so
// the decisions are split out here — which item carries the tab stop, which one
// a key lands on — and the adapter supplies the only DOM part: focusing the
// element the primitive names.
//
// The keyboard contract is the engine's, so the view-based components (Vue,
// Svelte and Web still mount them) and the primitives cannot drift:
//
// - exactly one enabled item carries tabindex=0; a group with no enabled item
//   has no tab stop at all;
// - arrows move by one, skip disabled items, and clamp — or wrap, when `loop`;
// - Home and End jump to the ends;
// - a key the group owns is always preventDefault-ed, even when the movement
//   clamps, so an arrow at the end of a toolbar cannot scroll the page;
// - the horizontal arrows swap under RTL, read from the event's element at
//   event time (a group can move between an LTR and an RTL subtree).
//
// What this module deliberately does not do: it never touches an element. The
// item list is data (`{ value, disabled }`), so a primitive's state and its
// tests need no DOM at all.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { KeyInput } from "../kernel/input";

/** One entry of a roving group: a stable value and whether it is skipped. */
export interface RovingItem {
  /** The value that identifies the item; the tab stop follows it. */
  readonly value: string;
  readonly disabled?: boolean;
}

/** Which arrow pair moves the group. */
export type RovingAxis = "horizontal" | "vertical";

export interface RovingKeyOptions {
  readonly orientation?: RovingAxis;
  /** Whether the ends wrap. Defaults to false, which clamps at the ends. */
  readonly loop?: boolean;
  /** The reading direction this key follows. Defaults to LTR. */
  readonly dir?: "ltr" | "rtl";
}

/**
 * What a key does to a roving group.
 *
 * `handled` says the group owns the key: the listener must preventDefault even
 * when `next` is absent (an arrow at a clamped end still must not scroll the
 * page). `next` is the value whose element should receive focus.
 */
export type RovingKeyResult =
  | { readonly handled: false }
  | { readonly handled: true; readonly next?: string };


/** No movement: the key belongs to the group but changes nothing. */
const STAY: RovingKeyResult = { handled: true };

function enabledItems(items: readonly RovingItem[]): readonly RovingItem[] {
  return items.filter((item) => item.disabled !== true);
}

/**
 * The item that carries the tab stop.
 *
 * The preferred item wins when it is still enabled; otherwise the first enabled
 * one. An empty group — or one whose every item is disabled — has no tab stop,
 * which is the honest answer rather than a stop that goes nowhere.
 */
export function rovingTabStop(
  items: readonly RovingItem[],
  preferred?: string | undefined,
): string {
  let first = "";
  for (const item of items) {
    if (item.disabled === true) {
      continue;
    }
    if (first === "") {
      first = item.value;
    }
    if (preferred !== undefined && item.value === preferred) {
      return item.value;
    }
  }
  return first;
}

/**
 * The item one arrow step away from `active`.
 *
 * Disabled items are skipped. At an end the move clamps (no next value) unless
 * `loop` wraps it. An active value that is not in the group enters from the
 * edge the arrow points at, which is what a first press on the container does.
 */
export function rovingNext(
  items: readonly RovingItem[],
  active: string,
  delta: 1 | -1,
  loop = false,
): string | undefined {
  const enabled = enabledItems(items);
  if (enabled.length === 0) {
    return undefined;
  }
  const index = enabled.findIndex((item) => item.value === active);
  if (index === -1) {
    return (delta > 0 ? enabled[0] : enabled[enabled.length - 1])?.value;
  }
  let next = index + delta;
  if (next < 0 || next >= enabled.length) {
    if (!loop) {
      return undefined;
    }
    next = (next + enabled.length) % enabled.length;
  }
  const target = enabled[next];
  return target !== undefined && target.value !== active ? target.value : undefined;
}

/** The first or last enabled item, or undefined when there is none. */
export function rovingEdge(
  items: readonly RovingItem[],
  to: "first" | "last",
): string | undefined {
  const enabled = enabledItems(items);
  const target = to === "first" ? enabled[0] : enabled[enabled.length - 1];
  return target?.value;
}

/**
 * What a keydown does to a roving group.
 *
 * The four keys are the engine's: the orientation's two arrows, plus Home and
 * End. Every other key is not handled, so a bar can add its own activation keys
 * without the group swallowing them.
 */
export function rovingKey(
  input: unknown,
  items: readonly RovingItem[],
  active: string,
  options: RovingKeyOptions = {},
): RovingKeyResult {
  // A nested control that already claimed the key (an editor inside a toolbar
  // row, a menu inside a bar) keeps it: the engine skips a prevented arrow too.
  const keyInput = input as KeyInput;
  if (keyInput.defaultPrevented === true) {
    return { handled: false };
  }
  const key = keyInput.key;
  if (typeof key !== "string") {
    return { handled: false };
  }
  const orientation = options.orientation ?? "horizontal";
  const loop = options.loop === true;
  const rtl = (options.dir ?? "ltr") === "rtl";
  const forward = orientation === "vertical" ? "ArrowDown" : rtl ? "ArrowLeft" : "ArrowRight";
  const backward = orientation === "vertical" ? "ArrowUp" : rtl ? "ArrowRight" : "ArrowLeft";
  if (key === forward || key === backward) {
    const next = rovingNext(items, active, key === forward ? 1 : -1, loop);
    return next === undefined ? STAY : { handled: true, next };
  }
  if (key === "Home" || key === "End") {
    const next = rovingEdge(items, key === "Home" ? "first" : "last");
    // Focusing the item that already has the tab stop would only scroll it.
    return next === undefined || next === active ? STAY : { handled: true, next };
  }
  return { handled: false };
}
