// What the page's media queries say, as one snapshot, and the questions a
// component asks about it.
//
// Reduced motion, colour scheme, contrast, the primary pointer, hover, the
// orientation and the width are seven answers that only mean something together.
// Read one at a time, two components end up with two answers from two moments: a
// sheet that opened while the OS was switching to dark, a menu that thinks the
// pointer is fine while the toolbar thinks it is coarse. So the snapshot is read
// once, passed as a value, and every question is a pure function of it.
//
// The probe answers "unknown" as data — `undefined`, not `false`. A browser
// without `matchMedia` (jsdom, a text-mode client) is not a browser that says the
// user prefers no motion and has no pointer; it is a browser that cannot be asked,
// and the fallbacks below are picked so an unanswerable question degrades to the
// answer that is safe on every device.
//
// The adapter that opens the queries and subscribes to them lives in `dom.ts`:
// one listener set per window, because a component that calls `matchMedia` itself
// is the component that disagrees with the rest of the app.
//
// @experimental — the shape may change in any minor release; it becomes semver-stable
// when a component ships on it.

/** What the CSS `pointer` media feature reports: the primary input device's
 * precision, or that there is none. */
export type PointerPrecision = "none" | "coarse" | "fine";

/** The colour scheme in effect. `no-preference` resolves to light, which is what
 * CSS does with it, so it is not a third value here. */
export type ColorScheme = "light" | "dark";

/** What `prefers-contrast` reports. `less` exists because Windows' "high
 * contrast" theme is `more` while a "wash out the page" utility reports `less`. */
export type ContrastPreference = "no-preference" | "more" | "less";

/** Which way round the viewport is. */
export type Orientation = "portrait" | "landscape";

/**
 * One read of every preference a component's appearance depends on.
 * @experimental
 */
export interface MediaSnapshot {
  readonly reducedMotion: boolean;
  readonly colorScheme: ColorScheme;
  readonly contrast: ContrastPreference;
  /** The primary pointer. */
  readonly pointer: PointerPrecision;
  /** Whether any pointer the device has is precise, which is the question a
   * hover affordance asks: a tablet with a trackpad can hover. */
  readonly anyPointer: PointerPrecision;
  readonly hover: boolean;
  readonly anyHover: boolean;
  readonly orientation: Orientation;
  /** The layout viewport in CSS pixels, for {@link breakpointOf}. */
  readonly width: number;
  readonly height: number;
}

/**
 * What the adapter can answer.
 *
 * `matches` answers `undefined` for a query the environment cannot answer at all,
 * which is different from `false`: a host that guessed at the difference would be
 * reporting a preference the user never expressed.
 * @experimental
 */
export interface MediaFacts {
  readonly width?: number;
  readonly height?: number;
  /** `navigator.maxTouchPoints`, used only when the pointer queries cannot be
   * asked — on a browser old enough to lack `matchMedia` this is the only hint
   * that the device is a touch device. */
  readonly touchPoints?: number;
  readonly matches: (query: string) => boolean | undefined;
}

/**
 * The query strings, in one place, so the adapter and a stylesheet cannot drift.
 *
 * `prefers-color-scheme: light` is deliberately absent: the absence of `dark` is
 * light, and a browser that matches neither is a browser with no preference, which
 * CSS resolves the same way.
 * @experimental
 */
export const MEDIA_QUERIES = Object.freeze({
  reducedMotion: "(prefers-reduced-motion: reduce)",
  dark: "(prefers-color-scheme: dark)",
  moreContrast: "(prefers-contrast: more)",
  lessContrast: "(prefers-contrast: less)",
  coarsePointer: "(pointer: coarse)",
  finePointer: "(pointer: fine)",
  anyCoarsePointer: "(any-pointer: coarse)",
  anyFinePointer: "(any-pointer: fine)",
  hover: "(hover: hover)",
  anyHover: "(any-hover: hover)",
  portrait: "(orientation: portrait)",
} as const);

/** A length that has no meaning at zero: 0 means "not reported". */
function reported(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * Resolve the pair of pointer queries.
 *
 * The two queries are not complements: a device with no pointer matches neither,
 * and a device with a mouse and a touchscreen matches `fine` while `any-pointer`
 * matches both. So an explicit match wins, a pair of explicit "no" answers means
 * no pointer, a single answer implies the other, and two unknowns go to the
 * fallback. The rejected alternative is a single `coarse` check, which calls every
 * touch device coarse and every no-pointer device fine.
 */
function pointerOf(
  fine: boolean | undefined,
  coarse: boolean | undefined,
  fallback: PointerPrecision,
): PointerPrecision {
  if (fine === true) {
    return "fine";
  }
  if (coarse === true) {
    return "coarse";
  }
  if (fine === false && coarse === false) {
    return "none";
  }
  if (fine === undefined && coarse === undefined) {
    return fallback;
  }
  return fine === false ? "coarse" : "fine";
}

/** An answer, or the fallback when the environment could not answer. */
function answered(value: boolean | undefined, fallback: boolean): boolean {
  return value === undefined ? fallback : value;
}

/**
 * The snapshot the answers describe.
 *
 * Orientation comes from the width and height rather than from a query, even
 * though `(orientation: portrait)` exists: the two would have to agree in the same
 * frame anyway, a square viewport is portrait by the specification, and a number
 * the adapter already read cannot be a frame behind the query beside it. The
 * query is used only when the sizes are unknown, which is the server's case.
 *
 * The fallbacks for an unanswerable environment are conservative on purpose: no
 * pointer known means no pointer, which makes a component show keyboard
 * affordances — always correct, if occasionally not optimal — instead of a hover
 * state a finger can never trigger.
 * @experimental
 */
export function mediaSnapshot(facts: MediaFacts): MediaSnapshot {
  const width = reported(facts.width);
  const height = reported(facts.height);
  const touch = typeof facts.touchPoints === "number" && facts.touchPoints > 0;
  const pointerFallback: PointerPrecision = touch ? "coarse" : "none";
  const pointer = pointerOf(
    facts.matches(MEDIA_QUERIES.finePointer),
    facts.matches(MEDIA_QUERIES.coarsePointer),
    pointerFallback,
  );
  // Any pointer falls back through the primary one when the `any-pointer` queries
  // go unanswered: a device that reports a fine primary pointer has a fine pointer
  // by definition, and answering "none" would tell a hover menu there is nothing to
  // hover with on the one machine that has just said it is a mouse.
  const anyPointer = pointerOf(
    facts.matches(MEDIA_QUERIES.anyFinePointer),
    facts.matches(MEDIA_QUERIES.anyCoarsePointer),
    pointer === "none" ? pointerFallback : pointer,
  );
  const hoverAnswer = facts.matches(MEDIA_QUERIES.hover);
  const hover = answered(hoverAnswer, anyPointer === "fine");
  // `any-hover` falls back to the primary pointer's answer when it was answered,
  // and to "is any pointer fine" when the primary answer is missing too: a
  // browser that says the pointer cannot hover but not whether any other pointer
  // can must not then be read as a device with a hovering pointer, which is what
  // turning a missing answer into `true` does.
  const anyHover = answered(
    facts.matches(MEDIA_QUERIES.anyHover),
    hoverAnswer === undefined ? anyPointer === "fine" : hover,
  );
  const orientation: Orientation =
    width > 0 && height > 0
      ? height >= width
        ? "portrait"
        : "landscape"
      : answered(facts.matches(MEDIA_QUERIES.portrait), false)
        ? "portrait"
        : "landscape";
  const contrast: ContrastPreference =
    facts.matches(MEDIA_QUERIES.moreContrast) === true
      ? "more"
      : facts.matches(MEDIA_QUERIES.lessContrast) === true
        ? "less"
        : "no-preference";
  return {
    reducedMotion: answered(facts.matches(MEDIA_QUERIES.reducedMotion), false),
    colorScheme: facts.matches(MEDIA_QUERIES.dark) === true ? "dark" : "light",
    contrast,
    pointer,
    anyPointer,
    hover,
    anyHover,
    orientation,
    width,
    height,
  };
}

/** How the user is most likely to operate the page. */
export type InputKind = "mouse" | "touch" | "stylus" | "hybrid" | "keyboard";

/**
 * What kind of input the snapshot describes, and whether hovering is on offer.
 * @experimental
 */
export interface InputProfile {
  readonly kind: InputKind;
  /** Whether an affordance may appear on hover. Any hover, not the primary
   * pointer's: a tablet with a trackpad must still show its hover hints. */
  readonly hovers: boolean;
  /** Whether the primary pointer is coarse, which is the question a hit target's
   * size asks. */
  readonly coarse: boolean;
}

/**
 * Read the input profile.
 *
 * The table has one row that is not obvious: a fine pointer that cannot hover is a
 * stylus, not a mouse — a mouse always hovers, and a pen hovering over a tablet is
 * a different interaction. A coarse primary pointer on a device that can hover is
 * a tablet with a trackpad, which is the one case where both the touch target and
 * the hover hint are right.
 * @experimental
 */
export function inputProfile(snapshot: MediaSnapshot): InputProfile {
  const kind: InputKind =
    snapshot.pointer === "none"
      ? "keyboard"
      : snapshot.pointer === "fine"
        ? snapshot.hover
          ? "mouse"
          : "stylus"
        : snapshot.anyHover
          ? "hybrid"
          : "touch";
  return { kind, hovers: snapshot.anyHover, coarse: snapshot.pointer === "coarse" };
}

/** The rungs the default ladder names. */
export type BreakpointName = "base" | "sm" | "md" | "lg" | "xl" | "2xl";

/**
 * One rung: a name and the width at which it starts, mobile-first.
 * @experimental
 */
export interface Breakpoint {
  readonly name: BreakpointName;
  readonly minWidth: number;
}

/**
 * The default ladder, mobile-first.
 *
 * These are the widths the kit's own sheets use; they are exported rather than
 * inlined because a component that asks for "lg" and a stylesheet that starts its
 * `lg:` at another width is the drift this layer exists to stop. A host with its
 * own scale passes it to {@link breakpointOf} instead of editing this one.
 * @experimental
 */
export const BREAKPOINTS: readonly Breakpoint[] = Object.freeze([
  { name: "base", minWidth: 0 },
  { name: "sm", minWidth: 640 },
  { name: "md", minWidth: 768 },
  { name: "lg", minWidth: 1024 },
  { name: "xl", minWidth: 1280 },
  { name: "2xl", minWidth: 1536 },
]);

/** The rung a ladder with nothing usable in it falls back to. */
const BASE_BREAKPOINT: Breakpoint = Object.freeze({ name: "base", minWidth: 0 });

/**
 * A ladder with its rungs in the order they answer in.
 *
 * The caller's ladder is sorted rather than trusted, because a host that declared
 * its scale in the order that reads best ("sm, lg, md") would otherwise get the
 * wrong rung for every width between two of them. An entry with an unusable width
 * is dropped; a later entry wins a tie, because a host that lists two names for
 * one width meant the more specific one to answer.
 */
function sortedLadder(ladder: readonly Breakpoint[]): readonly Breakpoint[] {
  const usable = ladder.filter(
    (rung) => Number.isFinite(rung.minWidth) && rung.minWidth >= 0,
  );
  return usable.sort((a, b) => a.minWidth - b.minWidth);
}

/**
 * The rung a width falls in.
 *
 * A width narrower than the ladder's first rung answers the first rung: a host
 * whose scale starts at 768px still needs a name for a phone, and answering
 * "nothing" would make every component handle a fourth state. A width that is not
 * a number answers the base rung, because that is the layout that assumes nothing.
 * @experimental
 */
export function breakpointOf(
  width: number,
  ladder: readonly Breakpoint[] = BREAKPOINTS,
): Breakpoint {
  if (!Number.isFinite(width)) {
    return ladder[0] ?? BASE_BREAKPOINT;
  }
  const rungs = sortedLadder(ladder);
  const first = rungs[0];
  if (first === undefined) {
    return BASE_BREAKPOINT;
  }
  let answer = first;
  for (const rung of rungs) {
    if (rung.minWidth > width) {
      break;
    }
    answer = rung;
  }
  return answer;
}

/** What about a snapshot changed, so a subscriber can react to one thing. */
export type MediaAspect =
  | "motion"
  | "color-scheme"
  | "contrast"
  | "pointer"
  | "hover"
  | "orientation"
  | "breakpoint";

/**
 * Which aspects differ between two snapshots, in a fixed order.
 *
 * A subscriber that re-renders everything on every change is the reason this
 * exists: a phone rotating changes orientation and breakpoint at once but leaves
 * the colour scheme alone, and a component that only draws a hover hint wants to
 * hear about "hover" and nothing else. The breakpoint aspect compares names, not
 * widths, so a one-pixel resize inside a rung is not a change.
 * @experimental
 */
export function mediaChanges(
  before: MediaSnapshot,
  after: MediaSnapshot,
  ladder: readonly Breakpoint[] = BREAKPOINTS,
): readonly MediaAspect[] {
  const changes: MediaAspect[] = [];
  if (before.reducedMotion !== after.reducedMotion) {
    changes.push("motion");
  }
  if (before.colorScheme !== after.colorScheme) {
    changes.push("color-scheme");
  }
  if (before.contrast !== after.contrast) {
    changes.push("contrast");
  }
  if (before.pointer !== after.pointer || before.anyPointer !== after.anyPointer) {
    changes.push("pointer");
  }
  if (before.hover !== after.hover || before.anyHover !== after.anyHover) {
    changes.push("hover");
  }
  if (before.orientation !== after.orientation) {
    changes.push("orientation");
  }
  if (breakpointOf(before.width, ladder).name !== breakpointOf(after.width, ladder).name) {
    changes.push("breakpoint");
  }
  return changes;
}
