// Which parts a Tab press visits, and in what order, is the same question in
// every collection the kit ships: a tablist, a toolbar, a dialog, a token field.
// The answer depends only on what a candidate says about itself, so it is
// computed here from plain data. A caller reads those attributes off the
// document (`readFocusCandidates`, dom.ts) and asks this module what the browser
// would do with them; nothing here needs an element, a render or a document.
//
// The rejected alternative is a function that walks the document itself. It
// cannot be tested without a DOM, cannot run on the server, and quietly answers
// "what is rendered" instead of "what a Tab press visits" — a distinction that
// matters the moment a trap has to wrap at the right end.
//
// Three rules decide the answer, and each is one a component gets wrong when it
// keeps its own copy:
//
//   - tabindex -1 is focusable from script but is not a Tab stop, so a dialog
//     root with tabindex="-1" never appears in its own trap;
//   - a positive tabindex jumps the queue, ascending, before every 0 — the
//     browser really does visit those first, and a trap that keeps document
//     order wraps Tab at a part the browser does not consider the last;
//   - one radio per group is a stop: the checked one, else the first that can
//     take focus, so a group is one Tab press and not five.

/**
 * A part the focus order can include, described by the attributes that decide it.
 * @experimental
 */
export interface FocusCandidate {
  /** The key the caller names this part with; it should be the part's own key. */
  readonly key: string;
  /**
   * The tab index the browser sees. Absent reads as 0, which is what a plain
   * `<button>` means; -1 is focusable from script and not a Tab stop; a positive
   * number is an author-chosen stop.
   */
  readonly tabIndex?: number;
  /** Disabled: takes no focus, and neither does anything inside it. */
  readonly disabled?: boolean;
  /** Not rendered: `display: none`, `visibility: hidden`, or a collapsed branch. */
  readonly hidden?: boolean;
  /**
   * Inside an inert subtree. `inert` removes focusability without touching any
   * attribute on the part itself, which is why it cannot be read from tabindex.
   */
  readonly inert?: boolean;
  /** The radio group it belongs to, when it is one radio of a group. */
  readonly radioGroup?: string;
  /** Whether this radio is the group's chosen one. */
  readonly checked?: boolean;
}

/** The tab index a candidate is visited with. */
function tabIndexOf(candidate: FocusCandidate): number {
  return candidate.tabIndex ?? 0;
}

/**
 * One stop per radio group: the checked radio that can take focus, else the
 * first that can. A group whose checked radio is disabled leaves the rest
 * reachable, which is why the candidates are filtered before the group is
 * decided rather than after.
 */
function radioStops(stops: readonly FocusCandidate[]): FocusCandidate[] {
  const checked = new Map<string, string>();
  const first = new Map<string, string>();
  for (const candidate of stops) {
    const group = candidate.radioGroup;
    if (group === undefined) {
      continue;
    }
    if (!first.has(group)) {
      first.set(group, candidate.key);
    }
    if (candidate.checked === true && !checked.has(group)) {
      checked.set(group, candidate.key);
    }
  }
  return stops.filter((candidate) => {
    const group = candidate.radioGroup;
    return group === undefined || (checked.get(group) ?? first.get(group)) === candidate.key;
  });
}

/**
 * Whether a part can take focus at all, by pointer or from script.
 * @experimental
 */
export function isFocusable(candidate: FocusCandidate): boolean {
  return candidate.disabled !== true && candidate.hidden !== true && candidate.inert !== true;
}

/**
 * Whether a Tab press stops on a part, from the part's own attributes.
 *
 * The radio rule needs the group's other radios, so it lives in
 * `tabbableKeys`; this answers for one part that is not a radio, which is what
 * a caller testing a single element wants.
 * @experimental
 */
export function isTabbable(candidate: FocusCandidate): boolean {
  return isFocusable(candidate) && tabIndexOf(candidate) >= 0;
}

/**
 * The keys a Tab press visits, in the order the browser visits them: positive
 * tab stops first, ascending, then every 0 in document order.
 *
 * The positive pass is not a nicety. An author who writes `tabindex="1"` has
 * moved that part ahead of the page's own stops, and a trap that keeps document
 * order then wraps at a part the browser does not consider the last one: the
 * user tabs out of the dialog's beginning and focus escapes.
 * @experimental
 */
export function tabbableKeys(candidates: readonly FocusCandidate[]): string[] {
  const stops = radioStops(candidates.filter(isTabbable));
  // Two candidates with one key keep document order, which is the order their
  // objects appear in the list; the sort is stable but the tiebreak is explicit
  // so the answer does not depend on that being true.
  const order = (candidate: FocusCandidate): number => candidates.indexOf(candidate);
  const positive = stops
    .filter((candidate) => tabIndexOf(candidate) > 0)
    .sort((a, b) => tabIndexOf(a) - tabIndexOf(b) || order(a) - order(b));
  const zero = stops.filter((candidate) => tabIndexOf(candidate) === 0);
  return [...positive, ...zero].map((candidate) => candidate.key);
}

/**
 * The keys that can take focus from script, in document order: every Tab stop
 * plus the tabindex="-1" parts, which is what a dialog's own root is.
 *
 * Kept apart from `tabbableKeys` because the two answer different questions. A
 * trap that pulled focus back to a tabindex="-1" root, or "focused the first
 * part" by this list, would put focus on something Tab never visits and the
 * next Tab would jump past the trap.
 * @experimental
 */
export function focusableKeys(candidates: readonly FocusCandidate[]): string[] {
  return candidates.filter(isFocusable).map((candidate) => candidate.key);
}

/**
 * What `nextTabbable` may be told about the end of the list.
 * @experimental
 */
export interface NextTabbableOptions {
  /**
   * Whether the last stop wraps to the first. Defaults to true: inside a trap a
   * Tab press always lands somewhere, and a caller that wants the page's own
   * next stop should ask the document for it, since this list is all it knows.
   */
  readonly wrap?: boolean;
}

/**
 * The key Tab moves to from `from`, or undefined at the end when wrapping is
 * turned off.
 *
 * A `from` that is no longer a stop — the part that opened a popup, the row a
 * filter just hid — sends Tab to the first stop rather than nowhere, because
 * "focus is here and cannot move" is never the answer a user can act on.
 * @experimental
 */
export function nextTabbable(
  candidates: readonly FocusCandidate[],
  from: string | null,
  options: NextTabbableOptions = {},
): string | undefined {
  const order = tabbableKeys(candidates);
  if (order.length === 0) {
    return undefined;
  }
  const index = from === null ? -1 : order.indexOf(from);
  const next = index + 1;
  if (next < order.length) {
    return order[next];
  }
  return options.wrap === false ? undefined : order[0];
}
