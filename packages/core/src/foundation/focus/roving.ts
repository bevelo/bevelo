// The roving tab stop: one part of a group is in the tab order, and the arrows
// move between the group's parts. Three decisions make a roving group, and all
// three are pure — which part holds the stop, where a key takes it, and what
// each part's tabindex says — so a tablist renders the right stop on the server,
// before any element exists, and the same code answers a test with plain data.
//
// The rejected alternative is the one every component writes first: a module
// that owns a WeakMap of elements and sets tabindex itself. It cannot run on the
// server, it fights the renderer on the next patch, and it has no answer for
// "which part is the stop" before the DOM exists.

import type { FocusStep } from "./keys";

/**
 * A part of a roving group, as the stop and the arrows see it.
 * @experimental
 */
export interface RovingItem {
  /** The part's key. */
  readonly key: string;
  /**
   * Whether it cannot be activated. An enabled part takes the stop before a
   * disabled one, but a disabled part can still take focus — that is what makes
   * "focus the disabled Save button and read why" possible.
   */
  readonly disabled?: boolean;
  /**
   * Whether it can take focus at all, which a part under a collapsed branch
   * cannot. It stays in the group and is skipped by every move, so its position
   * in the list still orders the range it belongs to. Defaults to true.
   */
  readonly focusable?: boolean;
  /**
   * Whether it holds the stop before focus has been in the group: the selected
   * tab, the checked radio, the pressed toggle.
   */
  readonly preferred?: boolean;
}

/**
 * What `rovingTarget` may be told about the ends of the group.
 * @experimental
 */
export interface RovingTargetOptions {
  /** Whether moving past either end wraps. Defaults to false, which stops at the edge. */
  readonly loop?: boolean;
}

/**
 * The index a step lands on, clamped or wrapped, over a list of `count`.
 *
 * An index outside the list is not an error, it is "no part is current": the
 * step enters the group from the edge it points at, which is what the first
 * arrow press on a container does. A fractional index is truncated, because a
 * caller doing arithmetic on a pointer coordinate should not get a fractional
 * array index back.
 * @experimental
 */
export function moveIndex(index: number, step: FocusStep, count: number, loop: boolean): number {
  if (count <= 0) {
    return 0;
  }
  if (step === "first") {
    return 0;
  }
  if (step === "last") {
    return count - 1;
  }
  if (!Number.isFinite(index)) {
    return step < 0 ? count - 1 : 0;
  }
  const at = Math.trunc(index);
  if (at < 0 || at >= count) {
    return step < 0 ? count - 1 : 0;
  }
  const next = at + step;
  if (!loop) {
    return Math.max(0, Math.min(count - 1, next));
  }
  return ((next % count) + count) % count;
}

/**
 * The key of the part holding the group's one tab stop: the part focused last
 * when the group remembers it, else the first preferred enabled part, else the
 * first enabled part, else the first part that can take focus.
 *
 * The four steps are in that order because each is a smaller claim than the one
 * before. A toolbar that has been visited returns where the user left it; a
 * tablist that has not been visited opens on the selected tab; a group with
 * nothing selected opens on its first usable part; and a group whose parts are
 * all disabled still has a stop, because a tab stop that goes nowhere is better
 * than a group the keyboard cannot reach at all.
 * @experimental
 */
export function rovingStop(
  items: readonly RovingItem[],
  remembered: string | null = null,
): string | null {
  const focusable = items.filter((item) => item.focusable !== false);
  if (remembered !== null && focusable.some((item) => item.key === remembered)) {
    return remembered;
  }
  const enabled = focusable.filter((item) => item.disabled !== true);
  return (enabled.find((item) => item.preferred === true) ?? enabled[0] ?? focusable[0])?.key ?? null;
}

/**
 * The key a step takes focus to, or null when there is nowhere to go.
 *
 * The step runs over the parts that can take focus, disabled ones included: a
 * group is not a list of enabled parts, and skipping a disabled one would make
 * the arrow order differ from the order a screen reader reads.
 * @experimental
 */
export function rovingTarget(
  items: readonly RovingItem[],
  from: string,
  step: FocusStep,
  options: RovingTargetOptions = {},
): string | null {
  const focusable = items.filter((item) => item.focusable !== false);
  if (focusable.length === 0) {
    return null;
  }
  const index = focusable.findIndex((item) => item.key === from);
  const next = moveIndex(index, step, focusable.length, options.loop === true);
  // moveIndex answers an index inside the list — it clamps, wraps, or enters
  // from an edge — so there is no missing part to allow for here.
  return focusable[next]!.key;
}

/**
 * The tabindex a part renders: `"0"` for the part with the stop, `"-1"` for
 * every other part.
 *
 * No stop means no part in the tab order, which is the honest answer while the
 * group cannot be entered at all. `rovingStop` computes a stop from the items
 * themselves, so this is never the state of a group that has items: it needs no
 * "which part claims the stop before anyone looks" rule, and therefore has no
 * way to render two stops.
 * @experimental
 */
export function rovingTabIndex(key: string, stop: string | null): "0" | "-1" {
  return stop === key ? "0" : "-1";
}
