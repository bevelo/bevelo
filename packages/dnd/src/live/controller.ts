// One drag at a time.
//
// The controller is the object the old component code wrote by hand: it turns pointer
// signals into a session, applies the modifiers once, measures through one cache,
// resolves what the active node is over, and reports the order the list would take.
// Everything it decides is a pure function from the modules next door; what it owns is
// the lifecycle.
//
// The pipeline is fixed, and having exactly one is the point of the file:
//
//   tracker signal -> sensor event -> sensor -> modifiers (once) -> session
//                  -> snapshot -> one DragLifecycleEvent
//
// Rejected alternative: reading the tracker's dx/dy here and calling the collision
// strategy directly. That is the per-component code this layer deletes, and a second
// "translate the active rect, collide, sort" is one that can disagree with the session
// about what `over` means.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type {
  ActivationConstraints,
  PointerSignal,
  PointerTracker,
  PointerTrackerOptions,
  Size,
} from "@bevelo/runtime";
import { createPointerTracker } from "@bevelo/runtime";
import { computeAutoscroll } from "../autoscroll";
import { systemClock } from "../clock";
import type { Point, Rect } from "../geometry";
import type { ModifierFrame } from "../modifiers";
import { withModifiers } from "../modifiers";
import type { DragSession, DragState } from "../session";
import { createDragSession } from "../session";
import type { PointerSensorEvent, PointerSensorState } from "../sensors";
import { createPointerSensor } from "../sensors";
import type { DragItem } from "../sortable";
import { applySort } from "../sortable";
import { closestCenter } from "../collision";
import { sortablePlan } from "./plan";
import { createDragSpace } from "./space";
import type {
  DragController,
  DragControllerOptions,
  DragLifecycleEvent,
  DragSnapshot,
  DragSpace,
  DraggableNode,
  PlanEntry,
} from "./types";

/** The delta and the rect an idle controller reports. Shared because nothing writes them. */
const ORIGIN: Point = { x: 0, y: 0 };
const ZERO_RECT: Rect = { x: 0, y: 0, width: 0, height: 0 };

/** No plan: the answer while no drag is in flight, given out as one value. */
const NO_PLAN: ReadonlyMap<string, PlanEntry> = new Map();

const NOOP = (): void => { };

/** What an ordering decides from: the shape DragControllerOptions declares. */
interface OrderingInput {
  readonly activeId: string;
  readonly overId: string | undefined;
  readonly order: readonly string[];
}

/**
 * One attached node. A fresh object per attach, not the node itself: attaching the same
 * element twice must produce two independent presses, and "the press this controller is
 * following" has to name exactly one of them.
 */
interface Attachment {
  readonly node: DraggableNode;
}

/** What one attach installed, so detaching can undo exactly that and nothing else. */
interface AttachmentTeardown {
  readonly tracker: PointerTracker;
  /** The tracker's pointerdown listener. */
  readonly stop: () => void;
  /** The owned space's registration, when this controller created that space. */
  readonly unregister: (() => void) | undefined;
}

/**
 * Creates a controller. It owns nothing until `attach` is called for a node, so a
 * context can create one while no items exist yet.
 */
export function createDragController(options: DragControllerOptions): DragController {
  const doc = options.document ?? rootDocument();
  const ownsSpace = options.space === undefined;
  const space: DragSpace = options.space ?? createDragSpace(doc);
  const spaceCache = space.cache();
  const externalCache =
    options.cache !== undefined && options.cache !== spaceCache ? options.cache : undefined;
  const frame = options.frame;
  // dnd-kit's sortable default: closestCenter over the droppable rects, the
  // active item's own slot among them. The self-candidate is what keeps "still
  // home" from reading as a reorder on the first pixel of travel.
  const collision = options.collision ?? closestCenter;
  const modifiers = options.modifiers ?? [];
  const activation = options.activation;
  const autoScroll = options.autoScroll;
  const hostListener = options.onEvent;
  const ordering = options.ordering ?? defaultOrdering;

  /** One tracker per attach; disposing the controller ends every press it owns. */
  const attachments = new Map<Attachment, AttachmentTeardown>();
  const listeners = new Set<(event: DragLifecycleEvent) => void>();

  /** The measured list, in draggable registration order: the order and the plan are about these. */
  let list: readonly DragItem[] = [];
  /** What the session collides against: the list, plus the droppable-only targets. */
  let candidates: readonly DragItem[] = [];
  let droppableContainerById = new Map<string, string>();
  let droppableElementById = new Map<string, Element>();
  /** The active node's id and rect as measured when the drag began. */
  let activeId: string | undefined;
  let activeRect: Rect | undefined;
  /** The attachment whose press is in flight; every other tracker's signals are noise. */
  let owner: Attachment | undefined;
  /** Where and by which pointer the press landed, held until the drag begins. */
  let pending: { readonly at: Point; readonly pointerId: number } | undefined;
  /** A measurement change arrived and the frame has not re-resolved `over` yet. */
  let stale = false;
  let disposed = false;
  let snapshot: DragSnapshot = idleSnapshot([]);
  /**
   * How far the layout moved under the drag since activation, in viewport pixels.
   *
   * Recomputed from fresh measurements rather than accumulated from scroll events:
   * the pinned activation rect minus the element's transform-agnostic rect *is*
   * the total scroll, however it happened — wheel, autoscroll, a nested container,
   * or the window itself. An accumulator would drift on the first missed event.
   */
  let compensation: Point = ORIGIN;
  /** The pointer's last reported position; autoscroll polls it every frame. */
  let lastPointer: Point = ORIGIN;
  /** The previous autoscroll tick's timestamp, for the policy's interval. */
  let autoScrollLastAt = 0;

  /**
   * The frame a modifier chain is given: the active rect as it was measured when the drag
   * began, and the viewport as it is now. Reading the viewport per move is deliberate — a
   * window resize is exactly the change a modifier like restrictToWindow has to see — and
   * it is a window metric, not a layout measurement, so it cannot force a reflow inside a
   * pointer handler.
   */
  function modifierFrame(): ModifierFrame {
    return { rect: activeRect ?? ZERO_RECT, viewport: viewportOf(doc) };
  }

  const session: DragSession<PointerSensorEvent> = createDragSession<
    PointerSensorState,
    PointerSensorEvent
  >({
    // The sensor's own threshold is off: activation belongs to the runtime's pointer tracker,
    // which is the one activation guard per document (the dedup ledger of phase 0). Two
    // thresholds disagree, and the loser is the first pixels of every gesture.
    sensor: withModifiers(
      { sensor: createPointerSensor({ clock: systemClock, activationDistance: 0 }), measure: modifierFrame },
      modifiers,
    ),
    collision,
    items: [],
    // The session's own order is applySort over the candidate ids; the controller replaces it
    // with `ordering` (whose default is applySort) on every snapshot. Sorting here too would
    // compute the same answer twice and hide which one the host configured.
    sortable: false,
  });

  /**
   * Measures every candidate through the space, in registration order.
   *
   * Every rect is the fresh transform-agnostic slot — the same value dnd-kit
   * keeps in droppableRects — except the active item's `pinnedRect`, which
   * stays at its activation-time measurement so the drag delta keeps meaning
   * "travel since the press" even after a scroll moved the whole list. A
   * scroll re-measures everything else and the collision reads the list
   * passing under the item, which is what the pinned rect exists to see.
   */
  function measureAll(): void {
    const droppables = space.droppables();
    const droppableIds = new Set<string>();
    const nextContainers = new Map<string, string>();
    const nextElements = new Map<string, Element>();
    for (const node of droppables) {
      if (node.disabled === true) continue;
      droppableIds.add(node.id);
      if (node.containerId !== undefined) {
        nextContainers.set(node.id, node.containerId);
      }
      nextElements.set(node.id, node.element);
    }
    droppableContainerById = nextContainers;
    droppableElementById = nextElements;

    const measured: DragItem[] = [];
    const seenIds = new Set<string>();
    knownAtMeasure = new Set(space.draggables().map((node) => node.id));
    for (const node of space.draggables()) {
      seenIds.add(node.id);
      const fresh = space.rectOf(node.id);
      if (fresh === undefined) continue;
      const pinned = pinnedRect(node.id);
      measured.push({
        id: node.id,
        rect: fresh,
        ...(pinned === undefined ? {} : { pinnedRect: pinned }),
        droppable: droppableIds.has(node.id),
      });
    }
    list = measured;

    const extra: DragItem[] = [];
    for (const node of droppables) {
      if (node.disabled === true || seenIds.has(node.id)) continue;
      const rect = space.rectOf(node.id);
      if (rect === undefined) continue;
      extra.push({ id: node.id, rect, droppable: true });
    }
    candidates = extra.length === 0 ? measured : [...measured, ...extra];
  }

  /** The rect a drag pinned for one id, or undefined when that id is not the active one. */
  function pinnedRect(id: string): Rect | undefined {
    return id === activeId ? activeRect : undefined;
  }

  /** Measures and hands the session the new rects without publishing anything. */
  function refresh(): void {
    measureAll();
    session.setItems(candidates);
  }

  /**
   * Re-resolves `over` and the order from fresh rects.
   *
   * The space's cached rects are dropped first: the notification that brought us here is the
   * news that they are stale, and a space that caches without listening to scroll would
   * otherwise hand back exactly the values the regression was made of.
   */
  function remeasure(): void {
    space.invalidate();
    refresh();
    // Fresh candidate rects and a fresh compensation in the same pass: a scroll
    // moved both, and publishing them separately would show the dragged row a
    // frame out of step with the order it is colliding against.
    updateCompensation();
    publishResolved();
  }

  /**
   * One re-resolve per frame, not one per scroll notification: a wheel or a trackpad sends
   * dozens of them per frame, and each one would otherwise measure every item.
   *
   * Two channels report staleness, and both are subscribed: the space's cache —
   * the one whose reads fill the rects a drag collides against, and the only one
   * that installs scroll and resize listeners on its own — and the controller's
   * `cache` option, which a host may share with whatever else measures the same
   * elements. Subscribing to only the option was the old bug: with no option
   * passed, the controller's own cache is never read, so its observers were
   * never installed and a scroll left every candidate rect stale.
   */
  const markStale = (): void => {
    if (disposed || session.state.phase !== "dragging") return;
    stale = true;
    frame.request();
  };
  const stopWaitingForSpace = spaceCache.onChange(markStale);
  const stopWaitingForCache = externalCache ? externalCache.onChange(markStale) : NOOP;

  const stopRemeasuring = frame.job({
    kind: "read",
    beat: "measure",
    name: "drag:remeasure",
    run: () => {
      if (!stale) return;
      stale = false;
      remeasure();
    },
  });

  /**
   * The dragged element's layout shift since activation, or zero.
   *
   * `activeRect` is pinned in activation-time viewport coordinates and the fresh
   * measurement is transform-agnostic, so their difference is exactly the scroll
   * the layout took underneath the drag — for the window, a nested scroller, or
   * both at once. It is what a host adds to `delta` to keep the dragged element
   * glued to the pointer.
   */
  function computeCompensation(): Point {
    if (activeId === undefined || activeRect === undefined) return ORIGIN;
    // Through the space, not the element: `activeRect` was pinned from
    // `space.rectOf`, so the fresh read must come from the same source or the
    // two coordinate systems disagree (a fake space has no DOM rects at all).
    // The space's cache is transform-agnostic and scroll-invalidated, which is
    // exactly the freshness this comparison needs.
    const fresh = space.rectOf(activeId);
    if (fresh === undefined) return ORIGIN;
    return { x: activeRect.x - fresh.x, y: activeRect.y - fresh.y };
  }

  /**
   * Re-reads the compensation and reports it when it moved.
   *
   * Called from the remeasure pass (a scroll notification landed) and from the
   * autoscroll tick (the controller itself moved the layout). A change publishes
   * a "move" so the host's dragged-row transform tracks the scroll in the same
   * frame rather than on the next pointer sample — an autoscrolling pointer is
   * often perfectly still.
   */
  function updateCompensation(): void {
    if (session.state.phase !== "dragging") {
      compensation = ORIGIN;
      return;
    }
    const next = computeCompensation();
    if (next.x === compensation.x && next.y === compensation.y) return;
    compensation = next;
    publishResolved();
  }

  /**
   * Edge scrolling, one tick per frame while a drag is in flight.
   *
   * The policy (`computeAutoscroll`) is pure and per-container; this is the loop
   * it deliberately does not own. Two kinds of target, matching what dnd-kit's
   * autoscroll plugins cover: the window, and every ancestor of the dragged
   * element that can actually scroll. A container that cannot scroll is skipped
   * by its own extent check, so the walk is cheap and needs no computed style.
   *
   * The job re-requests a frame only while a drag runs with autoscroll configured:
   * an idle page and a drag without the option schedule nothing.
   */
  const stopAutoscroll = frame.job({
    kind: "read",
    beat: "sample",
    name: "drag:autoscroll",
    run: (now: number) => {
      if (disposed || autoScroll === undefined || session.state.phase !== "dragging") return;
      frame.request();
      const attachment = owner;
      if (attachment === undefined) return;
      const lastAt = autoScrollLastAt === 0 ? now : autoScrollLastAt;
      autoScrollLastAt = now;
      const input = {
        pointer: lastPointer,
        now,
        lastAt,
        ...(autoScroll.threshold === undefined ? {} : { threshold: autoScroll.threshold }),
        ...(autoScroll.maxSpeed === undefined ? {} : { maxSpeed: autoScroll.maxSpeed }),
      };
      const view = doc?.defaultView;
      const root = doc?.scrollingElement ?? doc?.documentElement;
      // The extent check the ancestor loop applies, applied to the window too:
      // a page that cannot scroll must not pay for a scrollBy per frame, and in
      // a DOM without layout (jsdom) scrollHeight is 0, which would otherwise
      // read as "scrollable" against a 0x0 viewport and call scrollBy forever.
      if (
        view !== null && view !== undefined &&
        root !== null && root !== undefined &&
        (root.scrollHeight > root.clientHeight + 1 || root.scrollWidth > root.clientWidth + 1)
      ) {
        const step = computeAutoscroll({
          ...input,
          viewport: { x: 0, y: 0, width: view.innerWidth, height: view.innerHeight },
        });
        if (step !== undefined) {
          if (typeof view.scrollBy === "function") view.scrollBy(step.x, step.y);
          else {
            root.scrollTop += step.y;
            root.scrollLeft += step.x;
          }
        }
      }
      const scrollTargets = new Set<Element>();
      for (let element = attachment.node.element.parentElement; element !== null; element = element.parentElement) {
        scrollTargets.add(element);
      }
      const overId = session.state.context.overId;
      const overElement = overId === undefined ? undefined : droppableElementById.get(overId);
      for (let element: Element | null = overElement ?? null; element !== null; element = element.parentElement) {
        scrollTargets.add(element);
      }
      for (const element of scrollTargets) {
        const scrollableY = isScrollableAxis(element, "y");
        const scrollableX = isScrollableAxis(element, "x");
        if (!scrollableY && !scrollableX) {
          continue;
        }
        const bounds = element.getBoundingClientRect();
        const step = computeAutoscroll({
          ...input,
          viewport: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
        });
        if (step === undefined) continue;
        if (scrollableY) element.scrollTop += step.y;
        if (scrollableX) element.scrollLeft += step.x;
      }
      // The scroll this tick applied (or a wheel the user applied between ticks)
      // moved every slot; the dragged row's translate has to move with them now,
      // not when the pointer next reports — autoscroll's whole point is a still
      // pointer. The space's cache hears the scroll event on its own schedule;
      // the compensation read here is transform-agnostic and does not wait for it.
      updateCompensation();
    },
  });

  /**
   * The ids the engine knows, in registration order, minus the ones the last measurement could
   * not see.
   *
   * Registration order is the order the space was filled in, which is the order a fresh list
   * has; the measurement exists to drop rows that are in the space but not on screen
   * (`display: none`, a collapsed group), never to reorder them. Rejected alternative: derive
   * the order geometrically here, which duplicates what `ordering` does at drag time and
   * disagrees with it whenever a host's ordering is not "sort by y".
   */
  function measuredIds(): readonly string[] {
    if (list.length === 0) return space.draggables().map((node) => node.id);
    return list.map((item) => item.id);
  }

  /**
   * The order the list had the last time this controller resolved one.
   *
   * Kept here rather than read back from the session, because the two are not the same answer:
   * the session's own ordering runs over its item list and is reset by `setItems` whenever the
   * registry is measured, while the controller's is the one the host is told about (the `end`
   * event and the plan). Reading the session's would make an idle snapshot disagree with the drag
   * that preceded it — which is exactly the bug this whole change is about, one layer down.
   */
  let resolvedOrder: readonly string[] = [];
  /**
   * The ids the space held when the list was last measured.
   *
   * The difference between "this row was not visible" and "this row is new" — see reconcile. Empty
   * until the first measurement, which is what makes a never-measured controller report the whole
   * registered list.
   */
  let knownAtMeasure: ReadonlySet<string> = new Set();
  /**
   * The order the list had when the current drag started.
   *
   * A cancel means "as if the drag never happened", so it restores this rather than keeping the
   * prospective order the drag had reached: an idle controller that reports a cancelled drag's
   * last guess is a controller whose host reorders the list when the user pressed Escape.
   */
  let orderAtStart: readonly string[] = [];

  /**
   * The resolved order, brought up to date with the registry without measuring anything.
   *
   * Three cases, and the difference between them is what makes this correct without a layout read:
   * an id that **left** is dropped (the registry is the authority on existence), an id that
   * **arrived since the last measurement** is appended (it has no known position yet, and
   * registration order is the only order knowable for free), and an id that was **already there
   * when the list was measured** and did not appear is dropped too — that is a row the
   * measurement could not see (`display: none`, a collapsed group), and re-adding it would undo
   * the measurement that decided it.
   */
  function reconcile(order: readonly string[]): readonly string[] {
    const registered = space.draggables().map((node) => node.id);
    const registeredSet = new Set(registered);
    const kept = order.filter((id) => registeredSet.has(id));
    const seen = new Set(kept);
    for (const id of registered) {
      if (seen.has(id) || knownAtMeasure.has(id)) continue;
      seen.add(id);
      kept.push(id);
    }
    return kept;
  }

  /** The order the list would take if the drag ended now: the host's ordering decides. */
  function orderOf(currentId: string | undefined, overId: string | undefined): readonly string[] {
    // Without a drag there is no prospective order to report, so the answer is the last one this
    // controller resolved, or — if it never has — the registered list, whose order is a fact the
    // registry already knows and no measurement is needed to state.
    if (currentId === undefined) return reconcile(resolvedOrder.length > 0 ? resolvedOrder : measuredIds());
    const order = reconcile(ordering({ activeId: currentId, overId, order: measuredIds() }));
    resolvedOrder = order;
    return order;
  }

  /** The container the over node belongs to, as the droppables declare it. */
  function containerOf(overId: string | undefined): string | undefined {
    if (overId === undefined) return undefined;
    return droppableContainerById.get(overId);
  }

  function snapshotOf(state: DragState): DragSnapshot {
    const currentId = state.context.activeId;
    const overId = state.context.overId;
    return {
      phase: state.phase === "dragging" ? "dragging" : state.phase === "settling" ? "settling" : "idle",
      activeId: currentId,
      delta: state.context.delta,
      compensation,
      overId,
      overContainerId: containerOf(overId),
      order: orderOf(currentId, overId),
    };
  }

  function idleSnapshot(order: readonly string[]): DragSnapshot {
    return {
      phase: "idle",
      activeId: undefined,
      delta: ORIGIN,
      compensation: ORIGIN,
      overId: undefined,
      overContainerId: undefined,
      order,
    };
  }

  /** Publishes one event: the snapshot is replaced as a whole, then the two channels hear it. */
  function publish(event: DragLifecycleEvent): void {
    if (disposed) return;
    snapshot = event.snapshot;
    hostListener?.(event);
    // A listener may subscribe or unsubscribe while being notified. Iterate a copy, not the
    // live Set: deleting a listener that has not been visited yet makes a live Set skip it
    // silently — the comment claimed a copy for months while the code iterated the Set itself.
    for (const listener of [...listeners]) listener(event);
  }

  /** The resolved state changed under a measurement rather than under a pointer. */
  function publishResolved(): void {
    const previous = snapshot;
    const next = snapshotOf(session.state);
    if (next.overId !== previous.overId) {
      publish({ type: "over", snapshot: next });
      return;
    }
    // Compensation is part of "move": a scroll that moved the layout under a
    // still pointer changes what the dragged row must draw, which is a move the
    // host has to hear about even though the order did not change.
    if (
      next.compensation.x !== previous.compensation.x ||
      next.compensation.y !== previous.compensation.y ||
      !sameOrder(next.order, previous.order)
    ) {
      publish({ type: "move", snapshot: next });
    }
  }

  function endPress(): void {
    owner = undefined;
    pending = undefined;
  }

  /** Activation: measure once, start the session, and publish the one start event. */
  function beginDrag(attachment: Attachment, signal: PointerSignal): void {
    if (owner !== attachment) return;
    const press = pending;
    // An activation the tracker never preceded with a press names nothing to drag.
    if (press === undefined) return;

    // Measured ONCE, here. Every move until a change re-measures collides against this frame;
    // measuring per move is the layout read per pointer sample that the frame loop and the
    // rect cache exist to make unnecessary.
    const rect = space.rectOf(attachment.node.id);
    if (rect === undefined) {
      // Not registered, or no rect: there is nothing to move and nothing to collide. The press
      // is dropped rather than started with a zero rect, which would teleport the item to 0,0.
      endPress();
      return;
    }
    activeId = attachment.node.id;
    activeRect = rect;
    compensation = ORIGIN;
    autoScrollLastAt = 0;
    lastPointer = { x: signal.x, y: signal.y };
    // Everything a cancel has to put back: the list as it stands before this drag moves anything.
    orderAtStart = reconcile(resolvedOrder.length > 0 ? resolvedOrder : measuredIds());
    measureAll();
    session.setItems(candidates);
    // The press is replayed now rather than when it landed: the session's start needs measured
    // items, and a press that never activates — a click — must measure nothing and touch no
    // machine. Rejected alternative: starting the session on the press and discarding it, which
    // measured on every click and left a pending phase to map to a snapshot the contract has no
    // name for.
    session.dispatch({
      type: "pointerdown",
      id: activeId,
      pointerId: press.pointerId,
      at: press.at,
    });
    // The tracker owns activation, so the sensor's own threshold is 0 and this first move is
    // what makes it active. It carries the point activation happened at; the sensor reports
    // the travel since the press as the drag's first delta, so the item stays under the
    // pointer instead of lagging it by whatever the activating sample crossed.
    session.dispatch({
      type: "pointermove",
      pointerId: press.pointerId,
      at: { x: signal.x, y: signal.y },
    });
    if (session.state.phase !== "dragging") {
      // The machine refused the activation; nothing was published, so nothing has to be undone.
      activeId = undefined;
      activeRect = undefined;
      endPress();
      return;
    }
    publish({ type: "start", snapshot: snapshotOf(session.state) });
  }

  function receive(attachment: Attachment, signal: PointerSignal): void {
    if (disposed || !attachments.has(attachment)) return;
    // Every signal carries a position; autoscroll polls the latest one between
    // pointer events, which is the only position a still finger ever reports.
    lastPointer = { x: signal.x, y: signal.y };

    switch (signal.phase) {
      case "press": {
        // Nothing visible: a press is a click until it travels. A second press never steals the
        // drag either — one controller owns one drag.
        if (owner !== undefined || attachment.node.disabled === true) return;
        owner = attachment;
        pending = { at: { x: signal.x, y: signal.y }, pointerId: signal.id };
        return;
      }

      case "activate": {
        beginDrag(attachment, signal);
        return;
      }

      case "move": {
        if (owner !== attachment || session.state.phase !== "dragging") return;
        // A move is a stronger commitment than a frame: if the rects changed since the last
        // frame, the collision for this move has to see the fresh ones.
        if (stale) {
          stale = false;
          refresh();
        }
        session.dispatch({ type: "pointermove", pointerId: signal.id, at: { x: signal.x, y: signal.y } });
        const previousOver = snapshot.overId;
        const next = snapshotOf(session.state);
        publish({ type: "move", snapshot: next });
        if (next.overId !== previousOver) publish({ type: "over", snapshot: next });
        return;
      }

      case "release": {
        if (owner !== attachment) return;
        const dragging = session.state.phase === "dragging";
        endPress();
        // A press that never travelled is a click: the machine was never started, so there is
        // nothing to end and nothing to report.
        if (!dragging) return;
        if (stale) {
          stale = false;
          refresh();
        }
        // The release position is a move the tracker never emitted: sampling the
        // up event updates the point but produces no move signal, so a drag that
        // activated and let go between two frames would otherwise drop with the
        // collision of the last *move*, not of where the pointer actually let go.
        session.dispatch({ type: "pointermove", pointerId: signal.id, at: { x: signal.x, y: signal.y } });
        session.dispatch({ type: "pointerup", pointerId: signal.id, at: { x: signal.x, y: signal.y } });
        activeId = undefined;
        activeRect = undefined;
        compensation = ORIGIN;
        publish({ type: "end", snapshot: snapshotOf(session.state) });
        return;
      }

      case "cancel": {
        if (owner !== attachment) return;
        endPress();
        if (session.state.phase === "idle") return;
        // Through the sensor, not only through the session: a cancel the sensor never hears
        // leaves it in `active`, and the next press would be read as a continuation of a dead
        // drag. The reason is the tracker's, so Escape arrives here as "escape".
        session.dispatch({ type: "pointercancel", pointerId: signal.id, at: { x: signal.x, y: signal.y } });
        activeId = undefined;
        activeRect = undefined;
        compensation = ORIGIN;
        stale = false;
        resolvedOrder = orderAtStart;
        publish({ type: "cancel", snapshot: snapshotOf(session.state), reason: signal.reason });
        return;
      }
    }
  }

  function defaultOrdering(input: OrderingInput): readonly string[] {
    // applySort is a function of the measured items, not of their ids, so the default reads the
    // list it was measured from. A host ordering gets the ids in `order`, which is all an
    // ordering written against ids needs.
    if (input.overId === undefined) return input.order;
    return applySort(list, input.activeId, input.overId);
  }

  function cancel(reason: string = "external"): void {
    if (disposed) return;
    endPress();
    // A press in progress is not a drag: dropping it is silent, and the host's reason describes
    // a drag that never began.
    if (session.state.phase === "idle") return;
    // The session drops its sensor with the drag, so the next press starts from a clean machine
    // instead of looking like the middle of the cancelled one. The tracker's own press stays
    // bound until the pointer lifts — the runtime tracker exposes no cancel — but with no owner
    // every signal it still sends is ignored.
    session.cancel();
    activeId = undefined;
    activeRect = undefined;
    compensation = ORIGIN;
    stale = false;
    resolvedOrder = orderAtStart;
    publish({ type: "cancel", snapshot: snapshotOf(session.state), reason });
  }

  function settle(): void {
    if (disposed) return;
    if (session.state.phase !== "settling") return;
    session.settle();
    activeId = undefined;
    activeRect = undefined;
    compensation = ORIGIN;
    // No event: the drag was already reported as ended, and the host called this because its
    // own animation finished. The snapshot moves to idle silently.
    snapshot = snapshotOf(session.state);
  }

  function plan(): ReadonlyMap<string, PlanEntry> {
    const state = session.state;
    const currentId = state.context.activeId;
    // Empty while idle, and while settling: the settle is the host's animation, and a plan
    // recomputed during it would fight the values that animation is writing.
    if (disposed || state.phase !== "dragging" || currentId === undefined) return NO_PLAN;
    return sortablePlan({
      items: list,
      activeId: currentId,
      overId: state.context.overId,
      ...(options.orientation === undefined ? {} : { orientation: options.orientation }),
    });
  }

  function trackerOptionsFor(attachment: Attachment): PointerTrackerOptions {
    const base: PointerTrackerOptions = {
      onSignal: (signal: PointerSignal): void => {
        receive(attachment, signal);
      },
    };
    const withDocument: PointerTrackerOptions = doc === undefined ? base : { ...base, document: doc };
    if (activation === undefined) return withDocument;
    // A function activation is resolved per pointerdown with the node, so a
    // handle can answer differently from the row body and touch from a mouse.
    // The tracker only ever sees the event, so the node is closed over here.
    if (typeof activation === "function") {
      const resolve = activation;
      const node = attachment.node;
      return {
        ...withDocument,
        activation: (event: PointerEvent): ActivationConstraints | null | undefined =>
          resolve(event, node),
      };
    }
    return { ...withDocument, activation };
  }

  function attach(node: DraggableNode): () => void {
    // A disposed controller is inert; installing a listener nothing removes is worse than
    // returning a no-op.
    if (disposed) return NOOP;
    const attachment: Attachment = { node };
    const tracker = createPointerTracker(trackerOptionsFor(attachment));
    const stop = tracker.attach(node.element, node.handle);
    // Register the node only if nothing else has. `ownsSpace` alone was the wrong test: a
    // controller handed a space it did not create — which is what a `motion.div drag` outside
    // a DndContext does, and what a host does when it shares one space between two
    // controllers — refused to register anything, and `beginDrag` then found no rect for the
    // node it was asked to drag. The drag silently never started: no start event, no move, no
    // transform. Measured by the compat suite, which drives a real pointer sequence.
    //
    // Asking the space is what the real question is: a caller that already registered the
    // node keeps its own registration (its data, its disabled flag), and one that did not gets
    // the minimal entry a drag needs.
    const unregister = space.hasDraggable(node.id) ? undefined : space.registerDraggable(node);
    attachments.set(attachment, { tracker, stop, unregister });
    // Deliberately measured later, not here: a row that just mounted may not have been laid out
    // yet, so a measurement now would cache the zero box and the next host that asks for the
    // element's rect would be told 0×0 — the failure the react compat suite caught. The order
    // does not need it either (see reconcile): ids that arrived since the last measurement are
    // appended without a layout read.
    return () => {
      detach(attachment);
    };
  }

  function detach(attachment: Attachment): void {
    const teardown = attachments.get(attachment);
    // Detaching twice is a no-op by construction rather than by a guard at every call site.
    if (teardown === undefined) return;
    attachments.delete(attachment);
    teardown.stop();
    teardown.tracker.dispose();
    teardown.unregister?.();
    // An element that goes away mid-drag abandons the drag: there is nothing left to move.
    if (owner === attachment) cancel("detached");
  }

  function dispose(): void {
    if (disposed) return;
    // Flips before the teardown below: a listener must not be told about the drag that its own
    // controller is ending.
    disposed = true;
    for (const attachment of [...attachments.keys()]) detach(attachment);
    stopRemeasuring();
    stopAutoscroll();
    stopWaitingForSpace();
    stopWaitingForCache();
    session.cancel();
    listeners.clear();
    endPress();
    if (ownsSpace) space.dispose();
  }

  // The idle snapshot is derived on read and memoised: a list changes without a drag (a host
  // adds a row, filters the view), so an idle answer that is a memory of the last drag goes
  // stale, and hosts put this object in dependency arrays, so a fresh object per read would
  // re-render them for nothing.
  let idle: { readonly order: readonly string[]; readonly snapshot: DragSnapshot } | undefined;

  function idleSnapshotNow(): DragSnapshot {
    const order = orderOf(undefined, undefined);
    if (idle !== undefined && sameOrder(idle.order, order)) return idle.snapshot;
    // The last published snapshot is the same answer when it names the same order, and reusing it
    // keeps the object identity a host is already holding.
    if (snapshot.phase === "idle" && sameOrder(snapshot.order, order)) {
      idle = { order, snapshot };
      return snapshot;
    }
    const next = idleSnapshot(order);
    idle = { order, snapshot: next };
    return next;
  }

  return {
    attach,
    get snapshot(): DragSnapshot {
      // Idle is derived, not remembered. During a drag the snapshot is the drag's, published once
      // per resolved frame, which is what makes reading it in a write pass cheap.
      return session.state.phase === "idle" ? idleSnapshotNow() : snapshot;
    },
    subscribe(listener): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    cancel,
    settle,
    plan,
    dispose,
  };
}

/** Whether two orders name the same ids in the same places. */
function sameOrder(first: readonly string[], second: readonly string[]): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index += 1) {
    if (first[index] !== second[index]) return false;
  }
  return true;
}

/**
 * The document a drag runs in. `options.document` is the explicit form; the global is the
 * fallback the optional field implies, resolved once at creation so one controller cannot
 * observe two documents inside one drag.
 */
function rootDocument(): Document | undefined {
  return typeof document === "undefined" ? undefined : document;
}

/** Whether an element can scroll along the given axis and is not overflow-hidden/clip. */
function isScrollableAxis(element: Element, axis: "x" | "y"): boolean {
  const hasExtent =
    axis === "y"
      ? element.scrollHeight > element.clientHeight + 1
      : element.scrollWidth > element.clientWidth + 1;
  if (!hasExtent) return false;
  const view = element.ownerDocument.defaultView;
  if (view === null || typeof view.getComputedStyle !== "function") return true;
  const style = view.getComputedStyle(element);
  const overflow = axis === "y" ? style.overflowY : style.overflowX;
  return overflow !== "hidden" && overflow !== "clip";
}

/** The viewport a modifier chain is allowed to reason about, in CSS pixels. */
function viewportOf(doc: Document | undefined): Size {
  const view = doc === undefined ? null : doc.defaultView;
  if (view !== null) return { width: view.innerWidth, height: view.innerHeight };
  const root = doc?.documentElement;
  return { width: root?.clientWidth ?? 0, height: root?.clientHeight ?? 0 };
}

export type { DragController, DragControllerOptions, DragSpace };
