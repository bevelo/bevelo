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

import type {
  CancelReason,
  DragEvent as DndDragEvent,
  DragItem,
  KeyboardSensorEvent,
  KeyboardSensorState,
  Point,
  PointerSensorEvent,
  PointerSensorState,
  Strategy,
} from "@ui-kit/dnd";
import {
  applySort,
  closestCenter,
  computeAutoscroll,
  createKeyboardSensor,
  createPointerSensor,
  moveWithin,
  systemClock,
  translateRect,
  withHysteresis,
} from "@ui-kit/dnd";
import { getTransformAgnosticClientRect } from "@ui-kit/runtime";
import type { Animation, Driver, Scheduler } from "@ui-kit/motion";
import { animate, createScheduler, easeOut } from "@ui-kit/motion";
import { defineComponent, prop } from "../component";
import { createInstanceId } from "../id";
import type { Description } from "../render";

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

export const sortable = defineComponent({
  name: "sortable",
  props: {
    /** The rows, in the order to render them; the host owns this order. */
    items: prop.list<SortableItem>([]),
    /** Called once per drag with the id order the drag settled on. */
    onReorder: prop.fn<(ids: string[]) => void>(),
    /** The axis the list runs along. */
    orientation: prop.choice(["vertical", "horizontal"], "vertical"),
    /** Pointer travel, in pixels, that turns a press into a drag. */
    activationDistance: prop.number(4),
    disabled: prop.boolean(false),
    /** Accessible name for the list. */
    label: prop.text(""),
    /** Id prefix for the instructions element that `aria-describedby` points at.
     * Pass `id` for a stable id in server-rendered output; it is generated from a
     * counter when absent. Rendering two lists with the same id is a host error —
     * ids must be unique in a document. */
    id: prop.text(""),
    /** The keyboard contract announced through aria-describedby. Hosts override
     * it to say "section" instead of "item", or to localise it. */
    keyboardInstructions: prop.text(DEFAULT_KEYBOARD_INSTRUCTIONS),
    /** Whether the rows a drag displaces animate to their new slots instead of
     * jumping. `false` restores the instant behaviour and schedules no frames. */
    animateGaps: prop.boolean(true),
    /** How long a gap closing takes, in milliseconds. 0 means instant. */
    gapDurationMs: prop.number(DEFAULT_GAP_DURATION_MS),
    /** Frame source for the gap motion. Keep it stable for the instance's life,
     * as the scheduler is read once; defaults to the platform's frame clock. */
    scheduler: prop.data<Scheduler>(),
    /** Overrides the platform's reduced-motion answer, the same seam carousel
     * exposes; a test can then decide the motion policy. */
    reducedMotion: prop.data<boolean>(),
  },
  setup({ props, machine, signal, scope }) {
    // Allocated on first use, so a host-supplied id consumes no counter value.
    let generatedInstructionsId: string | undefined;
    const instructionsId = (): string => {
      const hostId = props.peek().id;
      if (hostId !== "") return hostId + "-instructions";
      return (generatedInstructionsId ??= createInstanceId("sortable-instructions"));
    };
    let root: HTMLElement | undefined;
    /** The live element of each item, kept by the refs the descriptions carry. */
    const elements = new Map<string, HTMLElement>();
    /** One ref function per item id, so a re-render hands the same callback back. */
    const refs = new Map<string, (element: Element | null) => void>();

    /** The layout measured at activation; the drag is compared against it. */
    const rects = signal<readonly DragItem[]>([]);
    /**
     * The active item's activation-time rect, pinned for the whole drag.
     *
     * Candidates re-measure on scroll; the active one must not, because its
     * collision rect is "where the pointer took it" — origin plus delta — and a
     * fresh measurement would already contain the scroll, making the collision
     * immune to it. The same pin gives scroll compensation for free: pinned
     * minus fresh layout rect is exactly how far the world moved underneath.
     */
    let pinnedActive: DragItem | undefined;
    /** The item a press or a lift belongs to, mirrored so the view can read it. */
    const active = signal<string | undefined>(undefined);
    /** The roving tab stop: the one item that is tabbable. */
    const focused = signal<string | undefined>(props.peek().items[0]?.id);

    /** Which input lifted the current drag; it decides what the active item follows. */
    let input: "pointer" | "keyboard" | undefined;

    const motions = new Map<string, Motion>();

    /**
     * A drop's commit waiting on the host's reorder. `from` is the rendered id
     * order at commit time: while props.items still reads it, the DOM has not
     * moved and the prospective offsets stay; the moment it differs — the host
     * adopted the order, or changed the list itself — the reset is safe,
     * because it lands in the same flush as the reorder's DOM patch.
     */
    let pendingReset:
      | { readonly from: readonly string[]; frames: number; handle: number }
      | undefined;

    // Read once: a scheduler is a frame source for the instance's life, and a
    // host that swapped it mid-drag would leave frames queued on both.
    const scheduler = props.peek().scheduler ?? createScheduler();
    /** The motion policy: the host's override, else the platform's answer. */
    const isReduced = (): boolean =>
      props.peek().reducedMotion ?? prefersReducedMotion();
    const driver: Driver = {
      scheduler,
      reducedMotion: isReduced,
    };

    let pointerState: PointerSensorState | undefined;
    let keyboardState: KeyboardSensorState | undefined;
    let pointerDistance = props.peek().activationDistance;
    /**
     * The activation contract the current press runs under, keyed by pointer
     * type — the split dnd-kit's PointerSensor makes: a touch waits out a
     * long-press so a scroll wins the gesture, everything else travels the
     * configured distance. The sensor is a pure reducer with fixed options, so
     * a press of a different kind rebuilds it (the same move a changed
     * activationDistance already made).
     */
    interface PointerSpec {
      readonly distance: number;
      readonly delayMs: number;
      readonly delayTolerance: number | undefined;
    }
    let pointerSpec: PointerSpec = {
      distance: pointerDistance,
      delayMs: 0,
      delayTolerance: undefined,
    };
    let activePointerType = "mouse";
    const specFor = (type: string): PointerSpec =>
      type === "touch"
        ? { distance: Number.POSITIVE_INFINITY, delayMs: 250, delayTolerance: 5 }
        : {
            distance: props.peek().activationDistance,
            delayMs: 0,
            delayTolerance: undefined,
          };
    let pointerSensor = createPointerSensor({
      activationDistance: pointerSpec.distance,
      delayMs: pointerSpec.delayMs,
      ...(pointerSpec.delayTolerance === undefined
        ? {}
        : { delayTolerance: pointerSpec.delayTolerance }),
      clock: systemClock,
    });
    /** The last pointer position; autoscroll polls it between pointer events. */
    let lastPointer: Point = ORIGIN;
    /**
     * The press the pointer handlers are feeding: its pointer and its button.
     * A right/middle/side click or a second finger fires pointer events on the
     * same root, and feeding them to the sensor would end or steer a drag they
     * do not own — the same guard runtime/pointer.ts keeps for its tracker.
     */
    let pressPointerId: number | undefined;
    let pressButton: number | undefined;
    /** Edge-scroll loop state: the interval, and the previous tick's timestamp. */
    let scrollTimer: ReturnType<typeof setInterval> | undefined;
    let scrollLastAt = 0;
    /** A touch press's long-press ticker: feeds the held point once the delay passes. */
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    let holdPointerId = 0;
    let holdPoint: Point = ORIGIN;
    // A keyboard step is one slot, and a slot is only known once the drag has
    // measured the list. The sensor is rebuilt when the measurement arrives; it
    // is a pure reducer, so the running gesture's state is kept in
    // keyboardState and handed to the new instance.
    let keyboardStep = 20;
    let keyboardSensor = createKeyboardSensor({ clock: systemClock, step: keyboardStep });

    /** Which item owns the roving tab stop; a stale id falls back to the first row. */
    const rovingStop = (
      items: readonly SortableItem[],
      current: string | undefined,
    ): string | undefined => {
      if (current !== undefined && items.some((item) => item.id === current)) return current;
      return items[0]?.id;
    };
    const tabbableId = (): string | undefined => rovingStop(props.peek().items, focused.peek());

    const elementRef = (id: string): ((element: Element | null) => void) => {
      const existing = refs.get(id);
      if (existing !== undefined) return existing;
      const ref = (element: Element | null): void => {
        if (element === null) {
          elements.delete(id);
          return;
        }
        if (element instanceof HTMLElement) elements.set(id, element);
      };
      refs.set(id, ref);
      return ref;
    };

    /**
     * The list's layout, transform-agnostic.
     *
     * A gap offset is a transform, not a layout change: measuring with
     * getBoundingClientRect mid-drag would read the displaced rows where they
     * are *drawn* rather than where their slots are, and every collision and
     * slot offset computed from that is wrong by exactly the gap. The runtime's
     * transform-agnostic read gives the slot rect at activation and after every
     * scroll, which is the only measurement a reorder can reason about.
     */
    const measure = (): readonly DragItem[] => {
      const measured: DragItem[] = [];
      for (const item of props.peek().items) {
        const element = elements.get(item.id);
        if (element === undefined) continue;
        measured.push({ id: item.id, rect: getTransformAgnosticClientRect(element) });
      }
      return measured;
    };

    /**
     * The dead band around a slot boundary, as a fraction of the active item's
     * size on the list's axis. Without it a pointer resting on the boundary
     * flips the over id every sample and the displaced rows' gap motion
     * restarts each time — the shimmer this component used to show.
     */
    const COLLISION_HYSTERESIS = 0.25;
    let cachedCollision:
      | { readonly orientation: SortableOrientation; readonly strategy: Strategy }
      | undefined;
    const collision = (): Strategy => {
      const orientation = props.peek().orientation;
      if (cachedCollision === undefined || cachedCollision.orientation !== orientation) {
        cachedCollision = {
          orientation,
          strategy: withHysteresis(closestCenter, (input) =>
            COLLISION_HYSTERESIS *
            (orientation === "horizontal" ? input.active.rect.width : input.active.rect.height)),
        };
      }
      return cachedCollision.strategy;
    };

    /**
     * What the drag is over, dnd-kit style: closestCenter over every measured
     * slot — the active item's own fresh slot included. Self-candidacy is the
     * whole trick: while the translated rect is still nearest its own home,
     * "over" is the active id and applySort is a no-op, so the first pixels of
     * travel reorder nothing. Only when a neighbour's centre wins does the
     * order move — which is also why this file no longer needs the axis-aware
     * slot strategy the old collision used.
     */
    const overFor = (id: string, delta: Point): string | undefined => {
      const measured = rects.peek();
      // The pinned activation rect, not a fresh one: after a scroll the fresh
      // rect already contains the shift, and translating it by delta would
      // collide against a position the pointer never took the item to. Every
      // candidate — the active item's own home slot included — is offered at
      // its fresh measurement, which is the transform-agnostic rect a scroll
      // just moved.
      const activeItem = pinnedActive ?? measured.find((item) => item.id === id);
      if (activeItem === undefined) return undefined;
      return collision()({
        active: { id, rect: translateRect(activeItem.rect, delta) },
        candidates: measured.map((item) => ({ id: item.id, rect: item.rect })),
      })?.id;
    };

    const orderFor = (id: string, overId: string | undefined): readonly string[] => {
      const measured = rects.peek();
      if (overId === undefined || measured.length === 0) return idsOf(props.peek().items);
      return applySort(measured, id, overId);
    };

    const m = machine<SortableStates, SortableContext, SortableEvents>({
      initial: "idle",
      create: () => ({
        activeId: undefined,
        delta: ORIGIN,
        overId: undefined,
        order: idsOf(props.peek().items),
      }),
      states: {
        idle: {
          enter: () => {
            // A gesture that is over has no state left: the sensors start from
            // "never seen an event" instead of replaying a synthetic one.
            pointerState = undefined;
            keyboardState = undefined;
            input = undefined;
            pinnedActive = undefined;
            clearHoldTimer();
            stopScrollLoop();
          },
          on: {
            start: {
              guard: (_context, event) =>
                !props.peek().disabled &&
                props.peek().items.some((item) => item.id === event.id),
              to: "pending",
              assign: (_context, event) => ({
                activeId: event.id,
                delta: ORIGIN,
                overId: undefined,
                order: idsOf(props.peek().items),
              }),
            },
          },
        },
        pending: {
          on: {
            activate: {
              to: "dragging",
              effect: () => {
                // Measured once, at activation. The drag is compared against the
                // layout the user started from, and measuring again mid-drag
                // would move the target under the item that is chasing it. The
                // active item's rect is pinned out of the set: it is the one
                // rect a scroll must not refresh (see pinnedActive).
                const measured = measure();
                rects.set(measured);
                pinnedActive = measured.find(
                  (item) => item.id === m.machine.context().activeId,
                );
              },
            },
            // A drop from pending is a press that never crossed the threshold:
            // the click survives, the list goes home and nothing is announced.
            drop: { to: "idle" },
            cancel: { to: "idle" },
          },
        },
        dragging: {
          on: {
            move: {
              to: "dragging",
              assign: (context, event) => {
                if (context.activeId === undefined) return undefined;
                const delta = {
                  x: context.delta.x + event.by.x,
                  y: context.delta.y + event.by.y,
                };
                const overId = overFor(context.activeId, delta);
                return {
                  activeId: context.activeId,
                  delta,
                  overId,
                  order: orderFor(context.activeId, overId),
                };
              },
            },
            drop: {
              to: "settling",
              // The commit moved to settling.enter: it waits for the dragged
              // row's glide so the host's reorder lands on the arrangement the
              // rows already show, the same ordering the engine component uses.
            },
            cancel: { to: "idle" },
          },
        },
        settling: {
          // The drop's last motion: the dragged row slides the rest of the way
          // into its slot while the displaced rows hold the prospective offsets
          // they already show. When the glide lands — or immediately, when there
          // is nothing to animate — the order is committed and the machine goes
          // home. A host that ignores onReorder gets the rows back either way.
          enter: (context) => {
            const p = props.peek();
            const activeId = context.activeId;
            const element = activeId === undefined ? undefined : elements.get(activeId);
            const landing = glideLanding(context);
            const commit = (): void => {
              // `from` is captured before onReorder: a host that adopts inside
              // the callback has already moved props.items by the time it
              // returns, and the wait below is measured against the order the
              // DOM was in, not the one it is becoming.
              const from = idsOf(props.peek().items);
              const order = [...context.order];
              p.onReorder?.(order);
              // Only a reported reorder can be adopted: the same order, or no
              // callback at all, leaves nothing to wait for and the rows go
              // home in this flush as they always have. The wait must be armed
              // *before* settle: the machine mirrors transitions into signals
              // inside a synchronous flush, so on the glide path — where this
              // commit runs from an animation callback, not inside the drop's
              // own drain — the idle state's applyOffsets would otherwise run
              // while pendingReset is still unset and clear the offsets the
              // host has not rendered yet.
              if (p.onReorder !== undefined && !sameIds(order, from)) {
                armPendingReset(from);
              }
              m.send("settle", undefined);
            };
            if (
              activeId === undefined ||
              element === undefined ||
              landing === undefined ||
              !p.animateGaps ||
              p.gapDurationMs <= 0 ||
              isReduced()
            ) {
              commit();
              return;
            }
            shiftTo(activeId, element, landing, commit);
          },
          on: {
            settle: { to: "idle" },
          },
        },
      },
    });

    // The machine is the source of truth; the signal only tells the view when it
    // moved. One subscription keeps the mirror from drifting.
    scope.add(
      m.machine.subscribe(() => {
        const phase = m.machine.state();
        active.set(
          phase === "pending" || phase === "dragging"
            ? m.machine.context().activeId
            : undefined,
        );
      }),
    );

    const send = (event: DndDragEvent): void => {
      switch (event.type) {
        case "start":
          m.send("start", { id: event.id, atTime: event.atTime });
          return;
        case "activate":
          m.send("activate", undefined);
          return;
        case "move":
          m.send("move", { by: event.by });
          return;
        case "drop":
          m.send("drop", undefined);
          return;
        case "cancel":
          m.send("cancel", { reason: event.reason });
          return;
        case "settle":
          m.send("settle", undefined);
          return;
      }
    };

    const feed = (
      events: readonly DndDragEvent[] | undefined,
      source: "pointer" | "keyboard",
    ): void => {
      for (const event of events ?? []) {
        // The start event is where a gesture begins, so it is the one place the
        // source is recorded: a later keypress during a pointer drag must not
        // claim it.
        if (event.type === "start") input = source;
        send(event);
      }
    };

    const feedPointer = (event: PointerSensorEvent): void => {
      // The spec follows the pointer type of the press in flight: touch waits
      // out a long-press, everything else travels the configured distance. A
      // changed spec — a different pointer kind, or a host that changed the
      // threshold — replaces the sensor; a press in flight is dropped rather
      // than finished under options nobody chose.
      const desired = specFor(activePointerType);
      if (
        desired.distance !== pointerSpec.distance ||
        desired.delayMs !== pointerSpec.delayMs ||
        desired.delayTolerance !== pointerSpec.delayTolerance ||
        props.peek().activationDistance !== pointerDistance
      ) {
        pointerDistance = props.peek().activationDistance;
        pointerSpec = desired;
        pointerSensor = createPointerSensor({
          activationDistance: desired.distance,
          delayMs: desired.delayMs,
          ...(desired.delayTolerance === undefined
            ? {}
            : { delayTolerance: desired.delayTolerance }),
          clock: systemClock,
        });
        pointerState = undefined;
      }
      const result = pointerSensor(pointerState, event);
      pointerState = result.state;
      feed(result.emit, "pointer");
      if (m.machine.state() === "dragging") ensureScrollLoop();
    };

    const feedKeyboard = (event: KeyboardSensorEvent): void => {
      const result = keyboardSensor(keyboardState, event);
      keyboardState = result.state;
      feed(result.emit, "keyboard");
      // Activation is when rects are measured, so this is the first moment the
      // slot size is known for the arrow presses that follow.
      if (m.machine.matches("dragging")) refreshKeyboardStep();
    };

    const writeOffset = (element: HTMLElement, offset: Point): void => {
      if (sameOrigin(offset)) {
        // Removing rather than writing translate(0px) keeps the element at its
        // natural position for the next layout, and leaves no inline style.
        element.style.removeProperty("transform");
        return;
      }
      element.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
    };

    const record = (id: string): Motion => {
      const existing = motions.get(id);
      if (existing !== undefined) return existing;
      const created: Motion = {
        applied: ORIGIN,
        target: undefined,
        animation: undefined,
        token: 0,
      };
      motions.set(id, created);
      return created;
    };

    /** Writes the final offset with no frame requested, cancelling any motion. */
    const showInstantly = (motion: Motion, element: HTMLElement, target: Point): void => {
      motion.applied = target;
      motion.target = target;
      writeOffset(element, target);
    };

    /**
     * Animates an item from the offset it shows to the slot it should occupy.
     *
     * `from` is the last value an animation frame wrote — the position the eye
     * currently sees — not the target of an animation still in flight. That is
     * what makes a second move compose instead of jumping: the new motion starts
     * exactly where the old one was interrupted.
     */
    const shiftTo = (
      id: string,
      element: HTMLElement,
      target: Point,
      then?: () => void,
    ): void => {
      const motion = record(id);
      // Already animating to this target: a pointer move that changes nothing
      // must not restart the clock, or a drag faster than the gap duration
      // keeps every displaced row trailing forever. A caller that passes `then`
      // still goes through, so its callback lands on a motion that completes.
      if (
        then === undefined &&
        motion.animation !== undefined &&
        motion.target !== undefined &&
        motion.target.x === target.x &&
        motion.target.y === target.y
      ) {
        return;
      }
      // Settled already: nothing to write and nothing to cancel.
      if (
        motion.animation === undefined &&
        motion.applied.x === target.x &&
        motion.applied.y === target.y
      ) {
        then?.();
        return;
      }
      const from = motion.applied;
      motion.token += 1;
      const token = motion.token;
      // Supersede: stop the old motion before deciding the new one. Its callbacks
      // are fenced off by the token, so it cannot write a stale value.
      motion.animation?.stop();
      motion.animation = undefined;

      const requested = props.peek().gapDurationMs;
      const durationMs = Number.isFinite(requested) && requested > 0 ? requested : 0;
      if (!props.peek().animateGaps || durationMs === 0 || isReduced()) {
        showInstantly(motion, element, target);
        then?.();
        return;
      }
      // A cancelled motion can leave the visible offset exactly on the target
      // (a move and its reverse before the first frame): the row is already
      // there, so finish it rather than start a zero-length animation.
      if (from.x === target.x && from.y === target.y) {
        showInstantly(motion, element, target);
        then?.();
        return;
      }
      motion.target = target;
      motion.animation = animate({
        from: 0,
        to: 1,
        easing: easeOut,
        durationMs,
        driver,
        onUpdate(progress: number) {
          if (motion.token !== token) return;
          motion.applied = {
            x: from.x + (target.x - from.x) * progress,
            y: from.y + (target.y - from.y) * progress,
          };
          writeOffset(element, motion.applied);
        },
        onComplete() {
          if (motion.token !== token) return;
          motion.applied = target;
          motion.animation = undefined;
          writeOffset(element, target);
          then?.();
        },
      });
    };

    /**
     * Puts the dragged item under the pointer.
     *
     * Direct manipulation, not motion: the item is attached to the finger, so an
     * easing curve would make it lag. Reduced motion does not suppress this — it
     * is the pointer's position, not an animation — which is why it bypasses the
     * driver.
     */
    const followPointer = (id: string, element: HTMLElement, delta: Point): void => {
      const motion = record(id);
      motion.token += 1;
      motion.animation?.stop();
      motion.animation = undefined;
      motion.target = undefined;
      motion.applied = delta;
      writeOffset(element, delta);
    };

    /** Drops bookkeeping for items that no longer exist. */
    const prune = (items: readonly SortableItem[]): void => {
      const present = new Set(idsOf(items));
      for (const id of [...motions.keys()]) {
        if (!present.has(id)) motions.delete(id);
      }
      for (const id of [...refs.keys()]) {
        if (!present.has(id)) refs.delete(id);
      }
    };

    /**
     * Where the dragged row lands when the drag ends, as a layout offset — or
     * undefined when there is nothing to animate.
     *
     * Fresh transform-agnostic rects, because the glide runs in the frame the
     * rows already show: the prospective arrangement. `moveWithin` answers
     * centre-to-centre between the row's own slot and the slot the order gives
     * it, which is exactly the last few pixels the pointer left unfinished.
     */
    const glideLanding = (context: SortableContext): Point | undefined => {
      const activeId = context.activeId;
      if (activeId === undefined) return undefined;
      const items = props.peek().items;
      const from = items.findIndex((item) => item.id === activeId);
      const to = context.order.indexOf(activeId);
      if (from < 0 || to < 0 || from === to) return undefined;
      const fresh = measure();
      if (fresh.length !== items.length) return undefined;
      const move = moveWithin(
        fresh.map((item) => item.rect),
        from,
        to,
      );
      const landed = move?.moved;
      if (landed === undefined) return undefined;
      if (!Number.isFinite(landed.dx) || !Number.isFinite(landed.dy)) return undefined;
      if (landed.dx === 0 && landed.dy === 0) return undefined;
      return { x: landed.dx, y: landed.dy };
    };

    /**
     * The dragged row's translate: pointer delta plus the scroll the layout
     * took underneath the drag.
     *
     * `delta` is pointer-pure; the pinned activation rect minus the slot rect
     * the last measurement recorded is the total scroll — wheel, autoscroll, a
     * nested scroller, the window — however it happened. The measurement is
     * refreshed on scroll, which is the only event that can move it, so the
     * compensation reads the cache rather than forcing a layout per move.
     * Without it a scroll mid-drag leaves the row floating where the layout
     * used to be.
     */
    const compensatedDelta = (
      id: string,
      delta: Point,
      measured: readonly DragItem[],
    ): Point => {
      if (pinnedActive === undefined) return delta;
      const fresh = measured.find((item) => item.id === id)?.rect;
      if (fresh === undefined) return delta;
      return {
        x: delta.x + pinnedActive.rect.x - fresh.x,
        y: delta.y + pinnedActive.rect.y - fresh.y,
      };
    };

    /** One autoscroll policy tick: the window, then every scrollable ancestor. */
    const autoscrollTick = (): void => {
      if (root === undefined || m.machine.state() !== "dragging") {
        stopScrollLoop();
        return;
      }
      const now = systemClock.now();
      const lastAt = scrollLastAt === 0 ? now : scrollLastAt;
      scrollLastAt = now;
      const input = { pointer: lastPointer, now, lastAt };
      const doc = root.ownerDocument;
      const view = doc.defaultView;
      const scroller = doc.scrollingElement ?? doc.documentElement;
      // Same extent check the ancestor loop applies: a page that cannot scroll
      // must not pay for a scrollBy per tick, and in a DOM without layout
      // (jsdom) scrollHeight is 0, which would read as scrollable against a
      // 0x0 viewport and call the unimplemented scrollBy forever.
      if (
        view !== null &&
        scroller !== null &&
        (scroller.scrollHeight > scroller.clientHeight + 1 ||
          scroller.scrollWidth > scroller.clientWidth + 1)
      ) {
        const step = computeAutoscroll({
          ...input,
          viewport: { x: 0, y: 0, width: view.innerWidth, height: view.innerHeight },
        });
        if (step !== undefined) {
          if (typeof view.scrollBy === "function") view.scrollBy(step.x, step.y);
          else {
            scroller.scrollTop += step.y;
            scroller.scrollLeft += step.x;
          }
        }
      }
      for (
        let element = root.parentElement;
        element !== null;
        element = element.parentElement
      ) {
        if (!(element instanceof HTMLElement)) continue;
        const scrollableY = element.scrollHeight > element.clientHeight + 1;
        const scrollableX = element.scrollWidth > element.clientWidth + 1;
        if (!scrollableY && !scrollableX) continue;
        const bounds = element.getBoundingClientRect();
        const step = computeAutoscroll({
          ...input,
          viewport: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
        });
        if (step === undefined) continue;
        if (scrollableY) element.scrollTop += step.y;
        if (scrollableX) element.scrollLeft += step.x;
      }
    };

    const ensureScrollLoop = (): void => {
      if (scrollTimer !== undefined) return;
      scrollLastAt = 0;
      scrollTimer = setInterval(autoscrollTick, 16);
    };

    const stopScrollLoop = (): void => {
      if (scrollTimer === undefined) return;
      clearInterval(scrollTimer);
      scrollTimer = undefined;
    };

    /**
     * A scroll moved every slot under the drag. Candidates re-measure (fresh,
     * transform-agnostic) and the offsets re-apply: the active row picks up the
     * compensation, the displaced rows keep the same slot diffs — scroll moves
     * both ends of a diff equally, so their targets do not change.
     */
    const onScroll = (): void => {
      if (!m.machine.matches("dragging")) return;
      rects.set(measure());
      applyOffsets();
    };

    const clearHoldTimer = (): void => {
      if (holdTimer === undefined) return;
      clearTimeout(holdTimer);
      holdTimer = undefined;
    };

    /** Returns every item to its rendered slot, cancelling whatever was in flight. */
    const resetOffsets = (): void => {
      for (const [id, motion] of motions) {
        motion.token += 1;
        motion.animation?.stop();
        motion.animation = undefined;
        motion.target = undefined;
        motion.applied = ORIGIN;
        const element = elements.get(id);
        if (element !== undefined) element.style.removeProperty("transform");
      }
      motions.clear();
    };

    const clearPendingReset = (): void => {
      if (pendingReset === undefined) return;
      scheduler.cancel(pendingReset.handle);
      pendingReset = undefined;
    };

    /**
     * The patience budget's tick. Adoption is normally caught earlier, inside
     * applyOffsets' flush when props.items moves; this only ends the wait for
     * a host that never renders the committed order.
     */
    const pendingResetTick = (state: {
      readonly from: readonly string[];
      frames: number;
      handle: number;
    }): void => {
      if (pendingReset !== state) return;
      state.frames += 1;
      if (
        state.frames >= PENDING_RESET_FRAMES ||
        !sameIds(idsOf(props.peek().items), state.from)
      ) {
        pendingReset = undefined;
        resetOffsets();
        return;
      }
      state.handle = scheduler.request(() => pendingResetTick(state));
    };

    /**
     * Holds the prospective offsets until the host's reorder lands. Called only
     * when onReorder reported an order the rendered items do not already have —
     * a same-order commit or a missing callback has nothing to wait for.
     */
    const armPendingReset = (from: readonly string[]): void => {
      clearPendingReset();
      const state = { from, frames: 0, handle: 0 };
      state.handle = scheduler.request(() => pendingResetTick(state));
      pendingReset = state;
    };

    /**
     * Writes every row's offset for the machine's current state.
     *
     * Runs as the state effect and again from the scroll handler: a scroll
     * changes what "the slot" means in viewport pixels without changing the
     * machine, so the offsets have to be recomputed against fresh measurements
     * rather than waiting for the next pointer sample.
     */
    const applyOffsets = (): void => {
      const p = props();
      const phase = m.state();
      const context = m.context();

      if ((phase === "pending" || phase === "dragging") && pendingReset !== undefined) {
        // A new gesture owns the offsets now; the dropped commit's patience is
        // moot. "settling" is the drop's own tail — the commit arms the wait
        // inside it, and the machine's batched flush runs this effect while the
        // settle is still queued, so settling must not count as a new gesture.
        clearPendingReset();
      }

      if (phase === "idle") {
        if (pendingReset !== undefined) {
          if (sameIds(idsOf(p.items), pendingReset.from)) {
            // The host has not rendered the committed order yet: keep showing
            // the arrangement the drop reported. The frame tick ends the wait
            // if the host never does.
            return;
          }
          // The DOM just moved — the host adopted the order or changed the
          // list — so clearing the offsets lands in the same flush as the
          // reorder's patch and no frame shows the old layout without them.
          clearPendingReset();
        }
        // Nothing is in flight: an item that was showing a prospective slot is
        // back where the host rendered it. This is also the task in which the
        // host is expected to adopt the order onReorder handed it, so the DOM
        // nodes move to that order and no return motion is needed or wanted.
        resetOffsets();
        prune(p.items);
        return;
      }

      const measured = rects();
      const axis = p.orientation === "vertical" ? "y" : "x";
      const aligned = measured.length === p.items.length;
      const order = context.order;

      p.items.forEach((item, index) => {
        const element = elements.get(item.id);
        if (element === undefined) return;
        // Settling: the drop glide owns the dragged row's motion record — a
        // slot write here would cancel the animation mid-flight. The displaced
        // rows keep their prospective offsets; when the host adopts the order
        // their slot math answers ORIGIN and they animate home on their own.
        if (phase === "settling" && item.id === context.activeId) return;
        if (input === "pointer" && phase === "dragging" && item.id === context.activeId) {
          followPointer(item.id, element, compensatedDelta(item.id, context.delta, measured));
          return;
        }
        const slot = order.indexOf(item.id);
        const from = aligned ? measured[index] : undefined;
        const to = aligned && slot >= 0 ? measured[slot] : undefined;
        if (from === undefined || to === undefined || slot === index) {
          shiftTo(item.id, element, ORIGIN);
          return;
        }
        // The gap opens on the list's axis only; an item never drifts sideways.
        shiftTo(
          item.id,
          element,
          axis === "y"
            ? { x: 0, y: to.rect.y - from.rect.y }
            : { x: to.rect.x - from.rect.x, y: 0 },
        );
      });

      prune(p.items);
    };

    scope.effect(applyOffsets);

    scope.add(() => {
      clearHoldTimer();
      stopScrollLoop();
      clearPendingReset();
      resetOffsets();
      elements.clear();
      refs.clear();
    });

    /**
     * The distance between two adjacent slots along the list's axis, in pixels.
     *
     * The pitch between measured rows is the honest answer: it includes the gap
     * a stylesheet added. When the rows overlap or only one was measured, its
     * own size is the best available; when the drag measured nothing at all
     * (a lift before layout), 20px is the sensor's default and keeps one press
     * moving the item in the right direction.
     */
    const slotSize = (): number => {
      const measured = rects.peek();
      const vertical = props.peek().orientation === "vertical";
      for (let index = 1; index < measured.length; index += 1) {
        const previous = measured[index - 1];
        const current = measured[index];
        if (previous === undefined || current === undefined) continue;
        const pitch = vertical
          ? current.rect.y - previous.rect.y
          : current.rect.x - previous.rect.x;
        if (Number.isFinite(pitch) && pitch > 0) return pitch;
      }
      const first = measured[0];
      if (first !== undefined) {
        const size = vertical ? first.rect.height : first.rect.width;
        if (Number.isFinite(size) && size > 0) return size;
      }
      return 20;
    };

    /** Rebuilds the keyboard sensor when the measured slot changed. */
    const refreshKeyboardStep = (): void => {
      const step = slotSize();
      if (step === keyboardStep) return;
      keyboardStep = step;
      keyboardSensor = createKeyboardSensor({
        clock: systemClock,
        step,
        // Shift still asks for a bigger jump, in slots rather than pixels.
        stepLarge: step * 2,
      });
    };

    const moveFocus = (step: number): void => {
      const items = props.peek().items;
      if (items.length === 0) return;
      const current = tabbableId();
      const index = items.findIndex((item) => item.id === current);
      const next = items[Math.min(Math.max(index + step, 0), items.length - 1)];
      if (next === undefined || next.id === current) return;
      focused.set(next.id);
      elements.get(next.id)?.focus();
    };

    const idAt = (target: EventTarget | null): string | undefined => {
      if (!(target instanceof Element)) return undefined;
      const id = target.closest("[data-id]")?.getAttribute("data-id");
      return id === null || id === undefined ? undefined : id;
    };

    const pointOf = (event: PointerEvent): Point => ({ x: event.clientX, y: event.clientY });

    const releaseCapture = (pointerId: number): void => {
      try {
        root?.releasePointerCapture?.(pointerId);
      } catch {
        // A synthetic event has no active pointer to release.
      }
    };

    const onPointerDown = (event: Event): void => {
      if (!(event instanceof PointerEvent) || props.peek().disabled) return;
      // A press while another gesture owns the list is ignored: feeding it to
      // the sensor would make its later pointerup look like a second drag ending.
      if (!m.machine.matches("idle")) return;
      // Only the primary mouse button may start a press — a right-click must
      // keep its context menu and its focus, not preventDefault and a sensor
      // press it can never complete.
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const id = idAt(event.target);
      if (id === undefined) return;
      // The press belongs to the list: stop the browser starting a selection and
      // move focus ourselves, so the roving tab stop and the drag agree.
      event.preventDefault();
      elements.get(id)?.focus();
      activePointerType = event.pointerType;
      pressPointerId = event.pointerId;
      pressButton = event.button;
      lastPointer = pointOf(event);
      feedPointer({ type: "pointerdown", id, pointerId: event.pointerId, at: pointOf(event) });
      // A touch drag is a long-press: the sensor only sees real moves, and a
      // held-still finger reports none — so the binding feeds the held point
      // once the delay has passed, which is what "held long enough" means to a
      // reducer with no timer of its own.
      if (event.pointerType === "touch") {
        holdPointerId = event.pointerId;
        holdPoint = pointOf(event);
        holdTimer = setTimeout(() => {
          holdTimer = undefined;
          if (!m.machine.matches("pending")) return;
          feedPointer({
            type: "pointermove",
            pointerId: holdPointerId,
            at: holdPoint,
          });
        }, 250);
      }
      try {
        root?.setPointerCapture?.(event.pointerId);
      } catch {
        // Synthetic events have no pointer to capture; real ones always do.
      }
    };

    /** True while the event belongs to the press the sensor is tracking. */
    const ownsPress = (event: PointerEvent): boolean =>
      pressPointerId === undefined || event.pointerId === pressPointerId;

    const onPointerMove = (event: Event): void => {
      if (!(event instanceof PointerEvent) || props.peek().disabled) return;
      if (!ownsPress(event)) return;
      lastPointer = pointOf(event);
      holdPoint = lastPointer;
      feedPointer({ type: "pointermove", pointerId: event.pointerId, at: pointOf(event) });
      if (m.machine.state() === "dragging") {
        // A drag owns the pointer: nothing else should follow it across the list.
        event.preventDefault();
      }
    };

    const onPointerUp = (event: Event): void => {
      if (!(event instanceof PointerEvent)) return;
      // Only the press pointer's release of the press button ends the drag: a
      // second finger's lift, or a right/middle/side-button release on the same
      // pointer, must not read as the drop the user never made.
      if (!ownsPress(event) || event.button !== pressButton) return;
      clearHoldTimer();
      pressPointerId = undefined;
      pressButton = undefined;
      feedPointer({ type: "pointerup", pointerId: event.pointerId, at: pointOf(event) });
      releaseCapture(event.pointerId);
    };

    const onPointerCancel = (event: Event): void => {
      if (!(event instanceof PointerEvent)) return;
      if (!ownsPress(event)) return;
      clearHoldTimer();
      pressPointerId = undefined;
      pressButton = undefined;
      feedPointer({ type: "pointercancel", pointerId: event.pointerId, at: pointOf(event) });
      releaseCapture(event.pointerId);
    };

    const onFocusIn = (event: Event): void => {
      const id = idAt(event.target);
      if (id !== undefined) focused.set(id);
    };

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || props.peek().disabled) return;
      const key = event.key;

      if (m.machine.matches("pending", "dragging")) {
        if (keyboardState?.phase === "active") {
          // The sensor owns the gesture it began: it turns arrows into movement
          // and Space, Enter or Escape into a drop or a cancel.
          feedKeyboard({ type: "keydown", key, shiftKey: event.shiftKey });
          event.preventDefault();
          return;
        }
        // A pointer drag has no keyboard state, and the pointer sensor never
        // emits a cancel for a key, so Escape is the binding's to handle.
        if (isCancelKey(key)) {
          m.send("cancel", { reason: "escape" });
          event.preventDefault();
        }
        return;
      }

      const step = focusStep(key, props.peek().orientation);
      if (step !== 0) {
        event.preventDefault();
        moveFocus(step);
        return;
      }

      const before = m.machine.state();
      const id = tabbableId();
      // id is only needed to lift an item, and an exact optional property cannot
      // be written as undefined when there is no roving stop (an empty list).
      feedKeyboard(
        id === undefined
          ? { type: "keydown", key, shiftKey: event.shiftKey }
          : { type: "keydown", key, id, shiftKey: event.shiftKey },
      );
      // Space and Enter would scroll or submit if the sensor did not take them.
      if (m.machine.state() !== before) event.preventDefault();
    };

    return {
      api: {
        order(): string[] {
          const phase = m.machine.state();
          if (phase === "dragging" || phase === "settling") {
            return [...m.machine.context().order];
          }
          return idsOf(props.peek().items);
        },
        get activeId(): string | undefined {
          return active();
        },
        get overId(): string | undefined {
          return m.machine.matches("dragging") ? m.machine.context().overId : undefined;
        },
        cancel(): void {
          if (m.machine.state() !== "idle") m.send("cancel", { reason: "external" });
        },
      } satisfies SortableApi,
      mount(element: HTMLElement) {
        root = element;
        // Capture phase on the document: scroll does not bubble, but capture
        // still reaches the scrolling element, so one listener covers the
        // window, the list's own scroller and every nested one.
        const doc = element.ownerDocument;
        doc.addEventListener("scroll", onScroll, { capture: true, passive: true });
        return () => {
          doc.removeEventListener("scroll", onScroll, { capture: true });
          root = undefined;
        };
      },
      view(): Description {
        const p = props();
        const phase = m.state();
        const context = m.context();
        const dragging = phase === "dragging";
        const current = active();
        const over = dragging ? context.overId : undefined;
        // Read through the signal, not peek: a move of the roving stop is what
        // re-renders the tabindex.
        const tabbable = rovingStop(p.items, focused());
        const instructions = instructionsId();
        return {
          tag: "div",
          attrs: {
            // role="list" is what makes aria-label meaningful: a bare div accepts
            // a label and ignores it.
            role: "list",
            "aria-label": p.label === "" ? undefined : p.label,
            // APG: the list and each row describe the keyboard contract, so a
            // screen-reader user hears it when either becomes current.
            "aria-describedby": instructions,
            "data-state": phase,
            "data-orientation": p.orientation,
            "data-disabled": p.disabled ? "" : undefined,
          },
          on: {
            pointerdown: onPointerDown,
            pointermove: onPointerMove,
            pointerup: onPointerUp,
            pointercancel: onPointerCancel,
            keydown: onKeyDown,
            focusin: onFocusIn,
          },
          children: [
            {
              tag: "div",
              key: "instructions",
              attrs: {
                id: instructions,
                "data-part": "instructions",
                style: INSTRUCTIONS_STYLE,
              },
              children: [p.keyboardInstructions],
            },
            ...p.items.map((item) => ({
              tag: "div",
              key: item.id,
              ref: elementRef(item.id),
              attrs: {
                role: "listitem",
                "aria-describedby": instructions,
                "data-id": item.id,
                "data-dragging": dragging && current === item.id ? "" : undefined,
                "data-over": over === item.id ? "" : undefined,
                // Roving tabindex: one item is reachable by Tab, the arrows move
                // the stop between rows. Disabled offers no stop at all, which is
                // how the native controls in this kit behave.
                tabindex: p.disabled ? undefined : item.id === tabbable ? 0 : -1,
              },
              children: [item.label],
            }))],
        };
      },
    };
  },
});
