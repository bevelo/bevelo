// The live half of the drag engine: a registry of nodes that exist in the DOM, a
// controller that owns one drag, and a plan that says how every item moves.
//
// The pure half next door already answers the hard questions — what collides with
// what, what the order becomes — as functions over rects and ids. Nothing in this
// file reads geometry itself; it is the seam between those answers and elements.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { ActivationConstraints, FrameLoop, Rect, RectCache } from "@bevelo/runtime";
import type { Strategy } from "../collision";
import type { Point } from "../geometry";
import type { Modifier } from "../modifiers";

/** A node the user can pick up. */
export interface DraggableNode {
  readonly id: string;
  /** The element that moves. Its rect is what collides. */
  readonly element: Element;
  /** Where the press has to land, when the whole element must stay clickable. */
  readonly handle?: Element;
  /** Anything the host wants back in an event payload. Never read by the engine. */
  readonly data?: unknown;
  readonly disabled?: boolean;
}

/** A node something can be dropped on. A container is a droppable with children. */
export interface DroppableNode {
  readonly id: string;
  /** The element whose rect is the drop area. Defaults to the draggable's own element. */
  readonly element: Element;
  readonly data?: unknown;
  readonly disabled?: boolean;
  /** Which container this node belongs to, for boards. Undefined means "the root". */
  readonly containerId?: string;
}

/** What a drag knows at any moment: enough to render, and nothing derived twice. */
export interface DragSnapshot {
  readonly phase: "idle" | "dragging" | "settling";
  readonly activeId: string | undefined;
  /** Where the pointer has taken the active node, from the activation point. */
  readonly delta: Point;
  /**
   * How far the layout moved under the drag since activation — what a scroll
   * (manual or auto) did to every item's slot. `delta + compensation` is the
   * translate that keeps the dragged element under the pointer; `delta` alone is
   * what collision and ordering reason about, because candidate rects are
   * measured in the same moved layout.
   */
  readonly compensation: Point;
  readonly overId: string | undefined;
  readonly overContainerId: string | undefined;
  /** The order the list would have if the drag ended now, in item order. */
  readonly order: readonly string[];
}

/** One event of a drag's life, delivered through one subscribe. */
export type DragLifecycleEvent =
  | { readonly type: "start"; readonly snapshot: DragSnapshot }
  | { readonly type: "move"; readonly snapshot: DragSnapshot }
  | { readonly type: "over"; readonly snapshot: DragSnapshot }
  | { readonly type: "end"; readonly snapshot: DragSnapshot }
  | { readonly type: "cancel"; readonly snapshot: DragSnapshot; readonly reason: string };

/**
 * The nodes that exist, and their measured rects.
 *
 * A registry rather than an array the host rebuilds: registering is a DOM fact (this
 * element is draggable), and the rects change without the fact changing. That split is
 * also what lets one drag re-measure fifty nodes while nothing re-renders.
 */
export interface DragSpace {
  /** Registers a draggable. Returns the unregister; calling it twice is safe. */
  registerDraggable(node: DraggableNode): () => void;
  /**
   * Whether an id is already registered as a draggable.
   *
   * A controller attaches to a node it may not own — a `motion.div drag` outside a
   * DndContext, or one controller per list sharing one space. Registering unconditionally
   * would put one element in the space twice (its rect measured twice, its entry in
   * `draggables()` doubled), and registering never leaves the drag with no rect to start
   * from. The registration is what makes `rectOf` answer, and `beginDrag` drops a drag it
   * cannot measure.
   */
  hasDraggable(id: string): boolean;
  /** Registers a droppable. Returns the unregister; calling it twice is safe. */
  registerDroppable(node: DroppableNode): () => void;
  /** The registered draggables, in registration order. */
  draggables(): readonly DraggableNode[];
  /** The registered droppables, in registration order. */
  droppables(): readonly DroppableNode[];
  /** A node's rect from the cache, or undefined when it is not registered. */
  rectOf(id: string): Rect | undefined;
  /** Drops cached rects, so the next read measures again. */
  invalidate(id?: string): void;
  /**
   * The rect cache the space measures through.
   *
   * Exposed because a controller needs the same rects and must not create a second cache:
   * two caches mean two measurements of one element and two invalidation policies, which
   * is how a drag ends up colliding with a rect the other half already knows is stale.
   */
  cache(): RectCache;
  /** Stops observing. */
  dispose(): void;
}

/** What the controller needs. */
export interface DragControllerOptions {
  /** The nodes. Without one, the controller creates and owns its own. */
  readonly space?: DragSpace;
  /** The frame the drag's measurement and auto-scroll run on. */
  readonly frame: FrameLoop;
  /** Decides what the active node is over. Defaults to the sortable-aware strategy. */
  readonly collision?: Strategy;
  /** Constraints applied to the proposed position before collision, once per move. */
  readonly modifiers?: readonly Modifier[];
  /** The rect cache. Without one, one is created per controller. */
  readonly cache?: RectCache;
  /**
   * When a press becomes a drag. A plain object applies to every node; a list is
   * several constraints racing on the same press (the dnd-kit shape of stacked
   * pointer sensors, first satisfied wins); a function is resolved per pointerdown
   * with the node and the event, which is how touch gets a long-press while a
   * handle gets an instant grab — or how a press on a nested control is refused
   * by answering `null` (the dnd-kit PointerSensor activator split, extended to
   * the target).
   */
  readonly activation?:
    | ActivationConstraints
    | ((
        event: PointerEvent,
        node: DraggableNode,
      ) => ActivationConstraints | null | undefined);
  /**
   * Edge scrolling while dragging: the window and the active element's scrollable
   * ancestors scroll when the pointer sits in their edge zone. Undefined disables
   * it; an empty object takes the policy's defaults.
   */
  readonly autoScroll?: { readonly threshold?: number; readonly maxSpeed?: number };
  /** Called for every event, in order. */
  readonly onEvent?: (event: DragLifecycleEvent) => void;
  /** The order the items would take, when the host wants sortable behaviour. */
  readonly ordering?: (input: { activeId: string; overId: string | undefined; order: readonly string[] }) => readonly string[];
  /** The document the pointer events come from. */
  readonly document?: Document;
  /**
   * The axis the sortable plan displaces on. Defaults to "vertical"; a
   * horizontal list or a grid passes its own, exactly as it passes its
   * collision strategy.
   */
  readonly orientation?: SortableOrientation;
}

/**
 * One drag at a time, driven by pointer signals.
 *
 * Rejected alternative: a reducer the host feeds with sensor events. The host would
 * then owe the engine activation, modifiers, measurement and clearing, which is
 * exactly the per-component code this layer exists to delete — and the one existing
 * component that did it by hand is where the stale-rect bug lives.
 */
export interface DragController {
  /** Watch a node; a press on it (or on its handle) starts a drag. Returns the unsubscribe. */
  attach(node: DraggableNode): () => void;
  /** The current snapshot; stable between events. */
  readonly snapshot: DragSnapshot;
  /** Notified on every event. Returns the unsubscribe. */
  subscribe(listener: (event: DragLifecycleEvent) => void): () => void;
  /** Abandons the drag (Escape, a route change, an unmount). */
  cancel(reason?: string): void;
  /** Ends a drag that is settling, once the host's animation has finished. */
  settle(): void;
  /** The plan for the current drag: how every item should move. Empty while idle. */
  plan(): ReadonlyMap<string, PlanEntry>;
  dispose(): void;
}

/** Where one item should be drawn, relative to where it is in the document. */
export interface PlanEntry {
  readonly x: number;
  readonly y: number;
  /** Uniform scale, when the move implies one (grid slots of differing sizes). */
  readonly scale?: number;
  /** Per-axis scale, when x and y differ — dnd-kit's rectSortingStrategy answer. */
  readonly scaleX?: number;
  readonly scaleY?: number;
}

/** A spatial answer for a whole list or board: id to offset. */
export type Plan = ReadonlyMap<string, PlanEntry>;

/** How a sortable list runs. */
export type SortableOrientation = "vertical" | "horizontal" | "grid";
