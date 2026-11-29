// The pure logic of the `sortable` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type {
  CancelReason,
  DragEvent as DndDragEvent,
  Point,
} from "@ui-kit/dnd";
import type { Animation, Driver, Scheduler } from "@ui-kit/motion";

// A sortable list: items reorder by pointer or keyboard, and the gap between
// them is closed with motion. Three packages meet here and each keeps its job:
//
//   @ui-kit/dnd     the sensors turn DOM events into one drag-event union, the
//                   collision strategy decides what the drag is over, applySort
//                   gives the prospective order, measureRects reads the layout
//   @ui-kit/motion  one animation: the translate that moves an item to the slot
//                   it would occupy if the drag were dropped now
//   this file       the interaction machine (idle | pending | dragging |
//                   settling), the attributes, and the wiring between them
//
// The list is controlled: props.items is the rendered order, a drag only *shows*
// a prospective order by translating elements, and onReorder tells the host what
// to render next. Reordering the DOM nodes instead was rejected: a host that
// ignores the callback would leave the list reordered anyway, and the keyboard
// drag — which has no pointer to follow — would need a second code path. One
// translate per item is the half both input methods can share.
//
// Keyboard drags are announced and explained. A visually hidden instructions
// element is referenced by aria-describedby from the list and from every item,
// as the APG sortable pattern asks: a keyboard user who lands on a row needs to
// know that Space lifts it before pressing anything. Its wording is a prop
// (keyboardInstructions), because "the host's words" are the host's to choose.
// The arrow step is one measured slot rather than a fixed 20px: a fixed step
// made a 400px row take twenty presses to pass its neighbour, and a screen
// reader's announcement of the new position then trailed the visual order.
// Rejected: leaving the step to the sensor's default and asking hosts to
// narrow the gap; the component is the only layer that has the measured rects.
//
// The gap closing itself is motion, and motion is an input. A displaced row
// animates from the offset it is currently showing to the offset its prospective
// slot gives it, over `gapDurationMs`, on an injected `scheduler` — so a test can
// step frames instead of sleeping. Two moves in the same drag compose because a
// new animation starts from the *current visual* offset (the last frame's value),
// never from the previous target: superseding an animation must not make the row
// jump to where it was going. Reduced motion, or `animateGaps: false`, writes the
// final offset synchronously, with no frame requested at all.
//
// @stable — follows semver.


/** One row of the list. The label is what the row shows; the id is its identity. */
export interface SortableItem {
  readonly id: string;
  readonly label: string;
}

/** The axis the list runs along; it decides the axis a gap opens on. */
export type SortableOrientation = "vertical" | "horizontal";

export type SortableStates = "idle" | "pending" | "dragging" | "settling";

/**
 * The drag events the machine accepts. They mirror @ui-kit/dnd's DragEvent
 * union one-for-one, so the sensor's output is the machine's input with the
 * timing fields kept as they arrived; the pointer sensor and the keyboard sensor
 * therefore drive exactly the same graph.
 */
export interface SortableEvents {
  start: { readonly id: string; readonly atTime: number };
  activate: undefined;
  move: { readonly by: Point };
  drop: undefined;
  cancel: { readonly reason: CancelReason };
  settle: undefined;
}

/**
 * What the machine remembers. `order` is the prospective id order, recomputed on
 * every move; `delta` is measured from the activation point, not from the
 * pointerdown, so a press that never became a drag never moves anything.
 */
export interface SortableContext {
  readonly activeId: string | undefined;
  readonly delta: Point;
  readonly overId: string | undefined;
  readonly order: readonly string[];
}

/** The imperative surface an adapter exposes. */
export interface SortableApi {
  /** The id order currently shown: prospective while dragging, props order otherwise. */
  order(): string[];
  /** The item a press or a lift belongs to, if any. */
  readonly activeId: string | undefined;
  /** The item the drag is over, while dragging. */
  readonly overId: string | undefined;
  /** Ends a drag from outside the sensors, as a route change or an unmount would. */
  cancel(): void;
}

const ORIGIN: Point = { x: 0, y: 0 };

/**
 * Default duration of a gap closing. Short enough that the eye reads it as the
 * list rearranging rather than as an item travelling; longer would lag the
 * pointer. A host overrides it with `gapDurationMs`.
 */
const DEFAULT_GAP_DURATION_MS = 180;

/**
 * How long a drop's offsets wait for the host to render the committed order,
 * in frames. The host's update is its own commit, and clearing the offsets in
 * the drop's commit would paint the old layout for a frame — the collapse the
 * drop used to flash. Thirty frames is ~500ms at 60fps: generous for a
 * committed React tree, short enough that a host which ignores onReorder gets
 * its rows back without looking stuck.
 */
const PENDING_RESET_FRAMES = 30;

/** Why each item carries a transform, and what it is currently showing. */
interface Motion {
  /** The offset written to the element, so an interrupted animation resumes here. */
  applied: Point;
  /** The offset the running animation is heading for, if one is running. */
  target: Point | undefined;
  /** The animation heading for the next offset, if one is running. */
  animation: Animation | undefined;
  /** Guards callbacks of an animation that a newer target has replaced. */
  token: number;
}

/**
 * Reads the user's motion preference from the platform.
 *
 * The driver is the layer that knows about `matchMedia`, so it is built at the
 * component boundary rather than by the motion package; a host (and a test)
 * decides the answer by providing the platform's `matchMedia`.
 */
function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") return false;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isCancelKey(key: string): boolean {
  return key === "Escape" || key === "Esc";
}

/** The roving-focus step an arrow asks for, along the list's axis. */
function focusStep(key: string, orientation: SortableOrientation): number {
  if (orientation === "vertical") {
    if (key === "ArrowDown") return 1;
    if (key === "ArrowUp") return -1;
    return 0;
  }
  if (key === "ArrowRight") return 1;
  if (key === "ArrowLeft") return -1;
  return 0;
}

function idsOf(items: readonly SortableItem[]): string[] {
  return items.map((item) => item.id);
}

function sameIds(first: readonly string[], second: readonly string[]): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index += 1) {
    if (first[index] !== second[index]) return false;
  }
  return true;
}

/**
 * The default keyboard contract, in the component's own words. A screen-reader
 * user who lands on a row has no other way to learn that Space lifts it.
 */
const DEFAULT_KEYBOARD_INSTRUCTIONS =
  "Press Space or Enter to lift an item, use the arrow keys to move it, Space or Enter to drop it, and Escape to cancel.";

/**
 * Visually hidden but still in the accessibility tree: display:none or
 * visibility:hidden can drop the description in some screen readers, and the
 * point of this element is to be an aria-describedby target.
 */
const INSTRUCTIONS_STYLE =
  "position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap";

function sameOrigin(offset: Point): boolean {
  return offset.x === 0 && offset.y === 0;
}

