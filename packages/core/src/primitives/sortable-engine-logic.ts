// The shared types of the sortable list built on the drag and motion engines. Each
// framework adapter implements the component; three packages split the work:
//
//   @bevelo/dnd     the controller owns the drag: activation, one measurement, the
//                   collision and the prospective order, handed over as a plan
//   @bevelo/motion  one stage per row owns its transform; a track per axis carries the
//                   value and the continuity
//   the adapter     aria wiring, keyboard input, and the one seam the engine has no
//                   contract for
//
// The plan is applied as intent: the controller says "b is at -100", the component
// writes -100 into b's y intent, and the stage travels there. Interruption is the
// track's job, so no per-item state needs to stay in sync. Keeping a per-item record
// beside the stages would make two things believe they own one transform.
//
// The dragged row is not a plan entry, because it follows the pointer and an entry
// would make two subsystems write one transform. The component puts the snapshot's
// delta into the row's own intent and `jump`s both lanes: direct manipulation is not
// motion, so it lands in the same tick, with no segment and no easing curve. Reduced
// motion does not suppress it, because it is the pointer's position, not an animation.
//
// The controller's only input is the runtime pointer tracker, so the keyboard path
// lives in the component. It uses the pure helpers a list move needs (`reorder` for
// the permutation, `moveWithin` for the slot offsets) and applies its answer through
// the same target map a pointer plan uses. Outside a drag the arrows move roving focus.
//
// The list is controlled: a drag only *shows* a prospective order by transform, and
// onSortChange tells the host what to render next. Reordering the DOM nodes in the
// component would leave a host that ignores the callback with a reordered list anyway.
//
// Aria: role=list, listitem rows, one roving tab stop, and a visually hidden
// instructions element referenced from the list and every row (the APG pattern). A
// keyboard move is announced through the platform's live region, or the host's
// `announce`, because a transform is invisible to a screen reader.
//
// @experimental

/** The axis the list runs along; it decides the axis a gap opens on. */
export type SortableEngineOrientation = "vertical" | "horizontal";

/** The imperative surface an adapter exposes. */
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
