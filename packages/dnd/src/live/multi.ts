// Multi-select drag: one drag, many travelling items.
//
// The controller next door owns a drag of exactly one item — pointer signals, modifiers,
// collision, the prospective order, and a plan for the rows it displaces. None of that
// changes here. A selection is a second lens on the same drag: it decides which ids travel
// with the primary, and it publishes a plan that says where every one of them goes.
//
// Two facts make the lens possible without touching the controller:
//
//   * every frame the controller already names the primary (`snapshot.activeId`) and where
//     it has been taken (`snapshot.delta`), and
//   * "travelling with the primary" is that one delta applied to the others — a group keeps
//     its relative layout, so there is no second collision or ordering to resolve.
//
// Rejected alternative: giving the controller a set of active ids. Collision, ordering and
// the session's state machine are all written around one active id; a second active id
// would need a second answer from each of them, and the two answers could disagree
// mid-gesture. Cargo is a *plan* question, and a plan is data.
//
// The host's selection is not owned here. Which items a click or a modifier picked is host
// state; this module reads it once, when a drag starts, and never writes it. Two
// consequences, both deliberate:
//
//   * a selection that changed mid-drag cannot shed or add cargo under the pointer, and
//   * collapsing the selection (the rule below) is reported, not performed: the host's
//     `onDragStart` handler is where its selection state catches up.
//
// Keyboard parity is out of scope. A keyboard adapter will drive the same controller and
// publish the same start/end events, so this layer would not need to know how a drag was
// driven; the arrow-key navigation that builds the selection is the keyboard layer's, not
// this one's.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Point } from "../geometry";
import type { DragController, DragLifecycleEvent, Plan, PlanEntry } from "./types";

/** No plan: the answer while nothing is travelling, shared because nothing mutates it. */
const NO_PLAN: Plan = new Map();

/** The unsubscribe a disposed selection hands out: there is nothing left to hear. */
const NOOP = (): void => { };

/** What one drop tells the host: where the drag landed, and everything that moved. */
export interface DragSelectionDrop {
  /** The item the press landed on — the one whose collision chose the target. */
  readonly primaryId: string;
  /** Every id that moved with it, the primary included, frozen when the drag started. */
  readonly ids: readonly string[];
  /** The target, reported exactly once; `undefined` is a drop on empty space. */
  readonly overId: string | undefined;
  /** The target's container, for a board whose columns are droppables. */
  readonly overContainerId: string | undefined;
}

/**
 * What a selection needs: the drag it observes, and the host's own selection.
 *
 * No `frame` and no `space`, and that is the design rather than an omission. The selection
 * schedules no work of its own — the host pulls `plan()` in the read pass the controller's
 * events already put it in — and it measures nothing: the ids the controller reports as
 * measured (`snapshot.order`) are exactly the ids that can be cargo, so a rect read here
 * would be a second measurement path for an answer that is already on the snapshot.
 */
export interface DragSelectionOptions {
  /** The host's one controller. The selection borrows it, and never disposes it. */
  readonly controller: DragController;
  /** The host's selection, read once per drag, when the drag starts. */
  readonly ids: () => readonly string[];
}

/** A view of one controller that makes a drag carry the whole selection. */
export interface DragSelection {
  /** The ids the current drag is carrying, in measured order; empty while nothing travels. */
  travelling(): readonly string[];
  /** The plan for the current drag: every travelling item plus the controller's other rows. */
  plan(): Plan;
  /** Called once per drag with the ids that will travel together. Returns the unsubscribe. */
  onDragStart(listener: (ids: readonly string[]) => void): () => void;
  /** Called once per completed drag, and never for a cancel. Returns the unsubscribe. */
  onDrop(listener: (drop: DragSelectionDrop) => void): () => void;
  /** Stops listening to the controller. The controller keeps working on its own. */
  dispose(): void;
}

/**
 * Creates the selection layer.
 *
 * The rules, in the order they are applied:
 *
 * 1. **Read the selection once**, at the start event. See the header: a set that could
 *    change mid-drag is a set the plan cannot describe.
 * 2. **Collapse when the press starts outside it.** If the pressed item is not selected,
 *    the drag carries that item alone. This is the rule hosts forget, so it lives here
 *    and the host's only job is to copy the reported ids back into its selection state.
 * 3. **Drop what the drag engine cannot move.** A selected id that is not in the
 *    controller's measured order (a deleted row, a virtualised one, a selection from
 *    another list) is not cargo.
 * 4. **Report in measured order**, because a selection is a set and a block reorder is a
 *    sequence; the order the controller measured is the one the host renders.
 */
export function createDragSelection(options: DragSelectionOptions): DragSelection {
  const { controller, ids: readSelection } = options;
  const startListeners = new Set<(ids: readonly string[]) => void>();
  const dropListeners = new Set<(drop: DragSelectionDrop) => void>();

  /** The frozen set for the drag in flight, empty while there is none. */
  let travelling: readonly string[] = [];
  let primaryId: string | undefined;
  let disposed = false;

  const stop = controller.subscribe((event: DragLifecycleEvent): void => {
    if (disposed) return;
    switch (event.type) {
      case "start": {
        const snapshot = event.snapshot;
        const activeId = snapshot.activeId;
        // The controller starts a drag only for a node it measured, so an absent active id
        // is a contract violation rather than a case to report. Clearing is the safe
        // answer: a travelling set nobody is moving would be a plan for a ghost.
        if (activeId === undefined) {
          travelling = [];
          primaryId = undefined;
          return;
        }
        travelling = travellingOf(readSelection(), activeId, snapshot.order);
        primaryId = activeId;
        // A copy of the listener set: a listener may subscribe or unsubscribe while being
        // notified, and the controller itself iterates its listeners live.
        for (const listener of [...startListeners]) listener(travelling);
        return;
      }

      case "end": {
        const primary = primaryId;
        // An end this layer never saw start is not its drag to report.
        if (primary === undefined) return;
        const carried = travelling;
        const drop: DragSelectionDrop = {
          primaryId: primary,
          ids: carried,
          overId: event.snapshot.overId,
          overContainerId: event.snapshot.overContainerId,
        };
        // Cleared before the listeners run, so a host that starts another drag from its own
        // drop handler finds this layer idle; the payload keeps the ids that moved.
        travelling = [];
        primaryId = undefined;
        for (const listener of [...dropListeners]) listener(drop);
        return;
      }

      case "cancel": {
        // A cancel is not a drop: nothing moved, and the host hears about the abort from the
        // controller it already subscribes to. Rejected alternative: reporting a drop with a
        // null target, which a host would have to tell apart from a drop on empty space.
        travelling = [];
        primaryId = undefined;
        return;
      }

      // A move changes where the group is, not which items are in it; the plan reads the
      // live snapshot, so there is nothing to cache here.
      case "move":
      case "over":
        return;
    }
  });

  function plan(): Plan {
    if (disposed) return NO_PLAN;
    const snapshot = controller.snapshot;
    // The controller's own rule, kept: nothing while idle, and nothing while settling. The
    // settle is the host's animation; a plan recomputed during it would fight the values
    // that animation is writing.
    if (snapshot.phase !== "dragging" || snapshot.activeId === undefined) return NO_PLAN;
    // The dragged item's drawn offset is delta plus the layout shift a scroll
    // caused; the plan positions it where the pointer actually is.
    return groupPlan({
      plan: controller.plan(),
      delta: {
        x: snapshot.delta.x + snapshot.compensation.x,
        y: snapshot.delta.y + snapshot.compensation.y,
      },
      travelling,
    });
  }

  return {
    travelling(): readonly string[] {
      return travelling;
    },
    plan,
    onDragStart(listener): () => void {
      // A disposed selection is inert; accepting the listener would leave a callback that no
      // event can ever call.
      if (disposed) return NOOP;
      startListeners.add(listener);
      return () => {
        startListeners.delete(listener);
      };
    },
    onDrop(listener): () => void {
      if (disposed) return NOOP;
      dropListeners.add(listener);
      return () => {
        dropListeners.delete(listener);
      };
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      stop();
      startListeners.clear();
      dropListeners.clear();
      travelling = [];
      primaryId = undefined;
    },
  };
}

/** What a multi-item plan is computed from. */
export interface GroupPlanInput {
  /** The controller's plan: how the rows that are *not* travelling move. */
  readonly plan: Plan;
  /** The pointer's travel, from the drag's live snapshot. */
  readonly delta: Point;
  /** The ids the drag carries, primary included, as frozen when it started. */
  readonly travelling: readonly string[];
}

/**
 * The plan for a drag that carries several items.
 *
 * Every travelling item takes the primary's delta exactly. A group that keeps its relative
 * layout *is* the primary's motion applied to all of it: there is no second collision to
 * resolve and no slot for cargo to aim at. The controller's entries for the rows that are
 * not travelling are kept untouched — those rows still close and open the gap the drag
 * makes.
 *
 * The primary is *in* the plan, unlike in `controller.plan()`. That plan leaves the active
 * item out because a single-item host applies the pointer transform directly, and two
 * writers on one element would be one too many. A multi-item host writes the whole block
 * from one map, so the primary's entry here is its drag transform, written by the same
 * writer as the cargo's; a host that also follows the pointer writes the same value, not a
 * second one.
 *
 * Rejected alternative: merging per id, letting the controller's slot movement apply to the
 * cargo as well. A selected row between the primary and the target would then slide one slot
 * *and* follow the pointer, landing a row away from the group it belongs to.
 */
export function groupPlan(input: GroupPlanInput): Plan {
  const { travelling } = input;
  const cargo = new Set(travelling);
  const plan = new Map<string, PlanEntry>();
  for (const id of travelling) plan.set(id, { x: input.delta.x, y: input.delta.y });
  for (const [id, entry] of input.plan) {
    // A travelling row follows the pointer, never a slot: keeping the controller's entry for
    // it would move it by the gap instead of by the group.
    if (cargo.has(id)) continue;
    plan.set(id, entry);
  }
  return plan;
}

/**
 * The ids one drag carries.
 *
 * The rule in one line: if the press landed on a selected item, the whole selection travels;
 * otherwise the selection collapses to the pressed item. The second half is the one hosts
 * forget — a drag that kept the old selection would carry items the pointer never touched —
 * so it is decided here, not left to the host's `onDragStart`.
 *
 * The order is the controller's measured order, not the host's selection order: the ids go
 * back to the host for a block reorder and a set has no order of its own. A selected id the
 * controller never measured is left out: cargo the drag engine cannot move is not cargo.
 */
function travellingOf(selection: readonly string[], activeId: string, order: readonly string[]): readonly string[] {
  const carries = selection.includes(activeId);
  const wanted = new Set<string>(carries ? selection : [activeId]);
  const travelling: string[] = [];
  for (const id of order) {
    if (wanted.has(id)) travelling.push(id);
  }
  // A drag always carries its primary. The controller measured it a moment ago, so this is
  // unreachable in practice; it stays because the alternative — a travelling set the pointer
  // is not in — would make the plan and the drop name a block that never moved.
  if (!travelling.includes(activeId)) travelling.unshift(activeId);
  return travelling;
}

