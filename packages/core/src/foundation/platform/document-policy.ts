// The page-level decisions a modal makes: which regions stop being reachable,
// what locking the page's scrollbar costs in layout, and when a focused region is
// allowed to pull focus back.
//
// These are the three things `platform.ts` does imperatively today, and each has a
// decision inside that is worth testing without a document:
//
// - Inertness is a choice about regions. The layer root holds the overlays, so
//   inerting it silences the dialog that is open; a live region that goes inert
//   makes every announcement disappear, because `aria-live` inside `inert` is
//   ignored. Which regions are exempt is a decision over a list.
// - Locking the page's scroll removes the scrollbar, the content reflows 15px
//   wider and the page jumps sideways under the modal. The fix is a padding equal
//   to the scrollbar, on the side the scrollbar was on, added to whatever padding
//   body already had — arithmetic, and arithmetic belongs in a test.
// - A focused region that sees focus leave must decide whether to pull it back.
//   Pulling during its own move is what makes two traps bounce; pulling while the
//   document is hidden sends focus to the body; pulling when it is not the
//   innermost region fights the one that is.
//
// @experimental — the shape may change in any minor release; it becomes semver-stable
// when a component ships on it.

/** A side a scrollbar can sit on after logical sides are resolved. */
export type PhysicalSide = "left" | "right";

/**
 * What the page looks like before a lock: the width the scrollbar currently takes,
 * the direction, and the padding body already has.
 * @experimental
 */
export interface ScrollLockInput {
  /** The scrollbar's width in CSS pixels: viewport width minus the document's
   * client width. 0 for an overlay scrollbar, which takes no room. */
  readonly scrollbarWidth: number;
  /** Lays the page out right to left, where the scrollbar is on the left. */
  readonly direction?: "ltr" | "rtl";
  readonly paddingLeft?: number;
  readonly paddingRight?: number;
}

/**
 * The style changes a lock needs. Restoring them is the caller's job: the input
 * carries what the padding was, and the lock never spends a value it was not given.
 * @experimental
 */
export interface ScrollLockEdits {
  /** The scrollbar width actually compensated for, after unusable values are
   * refused. */
  readonly gutter: number;
  readonly overflow: "hidden";
  /** The padding to write, or undefined when there is nothing to compensate — in
   * which case the body is not touched at all, so a host's own padding survives a
   * lock on a platform with overlay scrollbars. */
  readonly padding: { readonly side: PhysicalSide; readonly value: number } | undefined;
}

/** A padding the page can add to: a finite, non-negative length. A computed style
 * that could not be parsed is no padding, which is what the browser used. */
function paddingOf(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * The edits that keep the page from jumping when its scrollbar goes away.
 *
 * Two refusals are deliberate. A negative or non-finite scrollbar width is a
 * measurement bug — `innerWidth` read before layout in a hidden tab, a client width
 * of 0 — and compensating for it would shift the page by a made-up amount, so it
 * is treated as 0. And a width is not capped: a 60px gutter means the measurement
 * is wrong, and a silently clamped one is a page that jumps a little instead of a
 * page that reports a bug.
 *
 * The padding is added to the existing one rather than replacing it: a body with
 * 16px already has 16px of its layout to lose, and `padding-right: 15px` would
 * shrink the page's text to the scrollbar's width.
 * @experimental
 */
export function scrollLockEdits(input: ScrollLockInput): ScrollLockEdits {
  const gutter =
    Number.isFinite(input.scrollbarWidth) && input.scrollbarWidth > 0
      ? input.scrollbarWidth
      : 0;
  const side: PhysicalSide = input.direction === "rtl" ? "left" : "right";
  const base = side === "left" ? paddingOf(input.paddingLeft) : paddingOf(input.paddingRight);
  return {
    gutter,
    overflow: "hidden",
    padding: gutter > 0 ? { side, value: base + gutter } : undefined,
  };
}

/** What a region of the page is, from the point of view of inertness. */
export type RegionRole =
  /** The portal root: the overlays themselves live inside it. */
  | "layer"
  /** A live region: announcements are ignored inside an inert subtree. */
  | "live"
  /** An ordinary region of the page: the modal covers it, so it goes inert. */
  | "content"
  /** A region the caller keeps interactive: the modal's own root when it is not
   * portalled, or a region that contains it. */
  | "exempt";

/**
 * One region of the page as data. `key` is the caller's name for the element —
 * an id, an attribute, an index — so the decision never holds an element.
 * @experimental
 */
export interface PageRegion {
  readonly key: string;
  readonly role: RegionRole;
  /** The region already carries `inert`, so it is not this lock's to remove. */
  readonly alreadyInert?: boolean;
}

/**
 * The regions that must become inert while a modal is open.
 *
 * A region this lock did not inert is never restored by it: an element that was
 * already inert belongs to whatever inerted it, and removing the attribute on
 * release would make a page interactive that another overlay deliberately locked.
 * Duplicate keys answer once — a host that reports the same region twice (a
 * portalled node's owner and its parent) must not get two answers for one element.
 * @experimental
 */
export function inertKeys(regions: readonly PageRegion[]): readonly string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const region of regions) {
    if (region.role !== "content" || region.alreadyInert === true) {
      continue;
    }
    if (seen.has(region.key)) {
      continue;
    }
    seen.add(region.key);
    keys.push(region.key);
  }
  return keys;
}

/** What a guard may do about focus it just saw leave. */
export type FocusPull = 
  /** Take focus back to the guard's own root. */
  | "pull"
  /** A move is already in flight; do nothing this turn. */
  | "hold"
  /** Not this guard's business: nobody to pull to, or another guard owns it. */
  | "decline";

/**
 * What a guard knows when a focus event tells it focus left its region.
 * @experimental
 */
export interface FocusGuardState {
  /** This guard is the one that moved focus: `focus()` dispatches `focusin`
   * synchronously, so every guard sees a second event mid-move. */
  readonly moving?: boolean;
  /** The guard's root is still in the document. */
  readonly connected?: boolean;
  /** The document is visible; a hidden document sends `focus()` to the body. */
  readonly visible?: boolean;
  /** This guard is the innermost one for its document. Two guards that both pull
   * take turns until the stack overflows. */
  readonly innermost?: boolean;
  /** The focused element is inside the guard, which is the ordinary case. */
  readonly focusInside?: boolean;
}

/**
 * The decision, in the order the checks matter.
 *
 * `move` first, because the focus event caused by the guard's own move arrives
 * before the call returns and answering it schedules a move from inside a move —
 * the two-guard bounce. Then disconnection, because a guard whose root left the
 * document has lost its own focus and must release rather than fight for it. Then
 * visibility, then ownership, and only then the pull.
 *
 * The default for every field is the quiet answer: an unstated `innermost` is
 * false, so a caller that has not worked out the ownership does not pull.
 * @experimental
 */
export function focusPull(state: FocusGuardState): FocusPull {
  if (state.moving === true) {
    return "hold";
  }
  if (state.connected === false) {
    return "decline";
  }
  if (state.visible === false) {
    return "decline";
  }
  if (state.innermost !== true) {
    return "decline";
  }
  if (state.focusInside === true) {
    return "decline";
  }
  return "pull";
}
