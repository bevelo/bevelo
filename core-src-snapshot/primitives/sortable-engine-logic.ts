// The pure logic of the `sortable-engine` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type {
  PlanEntry,
} from "@ui-kit/dnd";
import type { ActivationOptions, FrameLoop, Rect } from "@ui-kit/runtime";

// The sortable list, rebuilt on the engine. The three packages keep their jobs; this
// file implements none of them:
//
//   @ui-kit/dnd     the controller owns the drag — activation, one measurement, the
//                   collision and the prospective order — and hands over a plan
//   @ui-kit/motion  one stage per row owns its transform; a track per axis carries the
//                   value and the continuity
//   this file       the component: aria wiring, keyboard input, and the one seam the
//                   engine has no contract for
//
// The old file kept a Motion record per item — applied offset, running animation,
// cancellation token — and that record *was* the track: a value plus the segment in
// flight. Here the plan is applied as intent (the controller says "b is at -100", the
// component writes -100 into b's y intent, the stage travels there), so interruption
// is the track's job and there is no per-item state left to keep in sync. Rejected
// alternative: both records and stages, which makes two things believe they own one
// transform.
//
// The dragged row is not a plan entry: the plan omits it on purpose, because it follows
// the pointer and an entry would make two subsystems write one transform. The component
// therefore puts the snapshot's delta into the row's own intent and `jump`s both lanes:
// direct manipulation is not motion, so it lands in the same tick, with no segment and
// no easing curve. Reduced motion does not suppress that — it is the pointer's position,
// not an animation — which is why it bypasses the policy.
//
// Keyboard dragging has no engine contract yet: the controller's only input is the
// runtime pointer tracker and there is no keyboard input adapter. Rather than drop the
// behaviour, the keyboard path lives here, built from the same pure helpers a list move
// needs — `reorder` for the permutation, `moveWithin` for the slot offsets — and
// applies its answer through the same target map a pointer plan uses. The arrows outside
// a drag stay roving focus, as before.
//
// The list is controlled, for the same reason as before: a drag only *shows* a
// prospective order by transform, and onSortChange tells the host what to render next.
// Reordering the DOM nodes here was rejected because a host that ignores the callback
// would find its list reordered anyway.
//
// Aria is carried over: role=list, listitem rows, one roving tab stop, and a visually
// hidden instructions element referenced from the list and every row (the APG pattern).
// A keyboard move is announced through the platform's live region, or the host's
// `announce`, because a transform is invisible to a screen reader.
//
// @stable — follows semver.


/** The axis the list runs along; it decides the axis a gap opens on. */
export type SortableEngineOrientation = "vertical" | "horizontal";

/** One row's offset from its layout slot, in pixels. The plan's unit, and the tracks'. */
type Offset = { readonly x: number; readonly y: number };

/** What the view needs from a drag: no delta, no order — those are not rendered as attributes. */
interface Interaction {
  readonly phase: "idle" | "dragging" | "settling";
  readonly activeId: string | undefined;
  readonly overId: string | undefined;
}

/** One keyboard lift: the order it shows, the slot it is on, and the layout it started from. */
interface KeyboardDrag {
  readonly activeId: string;
  readonly order: readonly string[];
  readonly index: number;
  readonly rects: readonly Rect[];
}

/** The imperative surface an adapter exposes, mirroring the old component's. */
export interface SortableEngineApi {
  /** The id order currently shown: prospective while dragging, props order otherwise. */
  order(): string[];
  /** The item a press or a lift belongs to, if any. */
  readonly activeId: string | undefined;
  /** The item the drag is over, while dragging. */
  readonly overId: string | undefined;
  /** Ends a drag from outside the inputs, as a route change would. */
  cancel(): void;
}

const IDLE: Interaction = { phase: "idle", activeId: undefined, overId: undefined };
const ORIGIN: Offset = { x: 0, y: 0 };
const ZERO_RECT: Rect = { x: 0, y: 0, width: 0, height: 0 };
const NO_PLAN: ReadonlyMap<string, PlanEntry> = new Map();

/**
 * Default duration of a gap closing. Short enough that the eye reads it as the list
 * rearranging rather than as an item travelling; longer would lag the pointer. A host
 * overrides it with `gapDurationMs`.
 */
const DEFAULT_GAP_DURATION_MS = 180;
/**
 * How long a drop's offsets wait for the host to render the committed order,
 * in frames. The host's update is its own commit, and clearing the offsets in
 * the drop's commit would paint the old layout for a frame — the collapse the
 * drop used to flash. Thirty frames is ~500ms at 60fps: generous for a
 * committed tree, short enough that a host which ignores onSortChange gets
 * its rows back without looking stuck.
 */
const PENDING_RESET_FRAMES = 30;
/** The dead band around a slot boundary, as a fraction of the active item's axis size. */
const COLLISION_HYSTERESIS = 0.25;

/**
 * The default keyboard contract, in the component's own words. A screen-reader user who
 * lands on a row has no other way to learn that Space lifts it.
 */
const DEFAULT_KEYBOARD_INSTRUCTIONS =
  "Press Space or Enter to lift an item, use the arrow keys to move it, Space or Enter to drop it, and Escape to cancel.";

/**
 * Visually hidden but still in the accessibility tree: display:none or visibility:hidden
 * can drop the description in some screen readers, and the point of this element is to
 * be an aria-describedby target.
 */
const INSTRUCTIONS_STYLE =
  "position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap";

/**
 * Reads the user's motion preference from the platform.
 *
 * The engine's environment is the default, but the component owns the host's override
 * seam (`reducedMotion`), so it resolves the answer here and hands the stage a function.
 */
function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") return false;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isCancelKey(key: string): boolean {
  return key === "Escape" || key === "Esc";
}

/** The roving-focus step an arrow asks for, along the list's axis. */
function focusStep(key: string, orientation: SortableEngineOrientation): number {
  if (orientation === "vertical") {
    if (key === "ArrowDown") return 1;
    if (key === "ArrowUp") return -1;
    return 0;
  }
  if (key === "ArrowRight") return 1;
  if (key === "ArrowLeft") return -1;
  return 0;
}

function sameIds(first: readonly string[], second: readonly string[]): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index += 1) {
    if (first[index] !== second[index]) return false;
  }
  return true;
}

