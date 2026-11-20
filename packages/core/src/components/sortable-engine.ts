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

import type {
  DragController,
  DragControllerOptions,
  DragLifecycleEvent,
  DragSpace,
  DraggableNode,
  PlanEntry,
} from "@ui-kit/dnd";
import {
  closestCenter,
  createDragController,
  createDragSpace,
  moveWithin,
  reorder,
  withHysteresis,
} from "@ui-kit/dnd";
import type { ActivationOptions, FrameLoop, Rect } from "@ui-kit/runtime";
import { createFrameLoop } from "@ui-kit/runtime";
import type { ResolvedPolicy, Stage, Track } from "@ui-kit/motion";
import { createStage, tweenSegment } from "@ui-kit/motion";
import { defineComponent, prop } from "../component";
import { createInstanceId } from "../id";
import { announce as announceOnPlatform } from "../platform";
import type { Description } from "../render";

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

export const sortableEngine = defineComponent({
  name: "sortable-engine",
  props: {
    /** The rows' ids, in the order to render them; the host owns this order. */
    items: prop.list<string>([]),
    /** Called once per drag with the id order the drag settled on. */
    onSortChange: prop.fn<(ids: string[]) => void>(),
    /** The axis the list runs along, and the axis a gap opens on. */
    orientation: prop.choice(["vertical", "horizontal"], "vertical"),
    /** Pointer travel, in pixels, that turns a press into a drag. */
    activationDistance: prop.number(4),
    /** Edge scrolling while a drag is in flight: the window and scrollable ancestors. */
    autoScroll: prop.boolean(true),
    /** Drag only from each row's handle element, when the row body must stay clickable. */
    handle: prop.boolean(false),
    disabled: prop.boolean(false),
    /** Accessible name for the list. */
    label: prop.text(""),
    /** Id prefix for the instructions element that `aria-describedby` points at. Pass
     * `id` for a stable id in server-rendered output; it is generated from a counter
     * when absent. Rendering two lists with the same id is a host error. */
    id: prop.text(""),
    /** The keyboard contract announced through aria-describedby. */
    keyboardInstructions: prop.text(DEFAULT_KEYBOARD_INSTRUCTIONS),
    /** Whether the rows a drag displaces animate to their new slots instead of jumping.
     * `false` restores the instant behaviour and schedules no frames. */
    animateGaps: prop.boolean(true),
    /** How long a gap closing takes, in milliseconds. 0 means instant. */
    gapDurationMs: prop.number(DEFAULT_GAP_DURATION_MS),
    /** The frame the drag and the stages run on. Read once, as a frame source is for the
     * instance's life; defaults to the platform's frame loop. */
    frame: prop.data<FrameLoop>(),
    /** Overrides the platform's reduced-motion answer, the seam the old component had. */
    reducedMotion: prop.data<boolean>(),
    /** Where a keyboard move is announced. Defaults to the platform's live region. */
    announce: prop.fn<(message: string) => void>(),
  },
  setup({ props, signal, scope }) {
    // Allocated on first use, so a host-supplied id consumes no counter value.
    let generatedInstructionsId: string | undefined;
    const instructionsId = (): string => {
      const hostId = props.peek().id;
      if (hostId !== "") return hostId + "-instructions";
      return (generatedInstructionsId ??= createInstanceId("sortable-engine-instructions"));
    };

    /** The live row of each item, kept by the refs the descriptions carry. */
    const elements = new Map<string, HTMLElement>();
    /** One ref function per item id, so a re-render hands the same callback back. */
    const refs = new Map<string, (element: Element | null) => void>();
    /** Bumped by every ref call: a stage is created by an effect once its element exists. */
    const elementVersion = signal(0);

    // Read once: a frame source is for the instance's life, and a host that swapped it
    // mid-drag would leave frames queued on both. The host's frame is preferred; when it
    // has none, the loop this instance creates is disposed with it.
    let ownedFrame: FrameLoop | undefined;
    let resolvedFrame: FrameLoop | undefined;
    const frame = (): FrameLoop =>
      (resolvedFrame ??= props.peek().frame ?? (ownedFrame ??= createFrameLoop()));

    /** The registry: one entry per row, both roles on one id. */
    const space: DragSpace = createDragSpace();

    /** One stage per row and its two lanes; the only objects that write that row's transform. */
    const rows = new Map<string, { readonly stage: Stage; readonly x: Track; readonly y: Track }>();
    /** What every row's transform should be, in pixels from its layout slot. */
    let targets: ReadonlyMap<string, Offset> = new Map();

    const interaction = signal<Interaction>(IDLE);
    /** The roving tab stop: the one item that is tabbable. */
    const focused = signal<string | undefined>(props.peek().items[0]);

    let controller: DragController | undefined;
    /** The options a controller was created with; a change means a new controller. */
    let controllerKey = "";
    /** The ids and flags the current attachments were built from. */
    let attachedSignature = "";
    let attachments = new Map<string, { detach: () => void; unregister: () => void }>();

    /** The keyboard gesture, if one is lifted. Pointer drags live in the controller. */
    let keyboard: KeyboardDrag | undefined;
    /** A drop's settle glide in flight; the commit waits for it so the host's
     * reorder lands on the arrangement the rows already show. */
    let glideTimer: ReturnType<typeof setTimeout> | undefined;
    /**
     * A drop's commit waiting on the host's reorder. `from` is the rendered id
     * order at commit time: while props.items still reads it the DOM has not
     * moved and the prospective offsets stay; the moment it differs — the host
     * adopted the order, or changed the list itself — the reset is safe,
     * because it lands in the same flush as the reorder's DOM patch. The frame
     * job only ends the wait for a host that never renders the order.
     */
    let pendingReset: { readonly from: readonly string[]; frames: number } | undefined;
    let pendingUnsub: (() => void) | undefined;

    /**
     * The gap policy, resolved once but reading its duration at build time: the duration
     * is a prop a host may change, and a track's policy is fixed at registration, so a
     * resolved policy is the one form that stays live. Reduced motion is the track's own
     * decision (positional travel lands instantly), not this policy's.
     */
    const gapPolicy: ResolvedPolicy = {
      kind: "tween",
      build: (input) =>
        tweenSegment(
          { type: "tween", durationMs: Math.max(0, props.peek().gapDurationMs), ease: "easeOut" },
          input,
        ),
    };

    const intentOf = (id: string, axis: "x" | "y"): number => targets.get(id)?.[axis] ?? 0;

    const publishInteraction = (next: Interaction): void => {
      const current = interaction.peek();
      if (
        current.phase === next.phase &&
        current.activeId === next.activeId &&
        current.overId === next.overId
      ) {
        return;
      }
      interaction.set(next);
    };

    /**
     * Writes a target map as intent.
     *
     * With animation on, a request is all that is needed: the stage samples the intent
     * next frame and the track re-segments from what the row currently shows. With it
     * off — `animateGaps: false`, or a zero duration — every lane is jumped and flushed
     * now, which is what makes the instant behaviour schedule no frames at all.
     */
    const applyPlan = (next: ReadonlyMap<string, Offset>): void => {
      targets = next;
      const travelling = props.peek().animateGaps && props.peek().gapDurationMs > 0;
      for (const [id, row] of rows) {
        if (travelling) {
          row.stage.request();
          continue;
        }
        const want = next.get(id) ?? ORIGIN;
        row.x.jump(want.x);
        row.y.jump(want.y);
        row.stage.flush();
      }
    };

    /** Returns every row to its rendered slot, immediately: a dropped row must not travel
     * home while the host is moving its DOM node to the slot the drop chose. */
    const resetOffsets = (): void => {
      targets = new Map();
      for (const row of rows.values()) {
        row.x.jump(0);
        row.y.jump(0);
        row.stage.flush();
      }
    };

    /** Puts the dragged row under the pointer: direct manipulation is not motion. */
    const follow = (id: string, delta: Offset): void => {
      const row = rows.get(id);
      if (row === undefined) return;
      row.x.jump(delta.x);
      row.y.jump(delta.y);
      row.stage.flush();
    };

    const announce = (message: string): void => {
      const sink = props.peek().announce;
      if (sink !== undefined) {
        sink(message);
        return;
      }
      announceOnPlatform(message);
    };

    /** A gesture that changed nothing does not call the host: the order is the one it
     * already renders. Rejected alternative: committing unconditionally, as the old
     * component did, which turns every press-and-release into a host update. */
    const commit = (order: readonly string[]): void => {
      if (sameIds(order, props.peek().items)) return;
      props.peek().onSortChange?.([...order]);
    };

    /**
     * The plan for the current drag.
     *
     * The controller owns the axis: `orientation` is a controller option, so
     * plan() already answers with the list's own displacement strategy — the
     * dnd-kit vertical or horizontal arithmetic, gap included.
     */
    const planFor = (): ReadonlyMap<string, PlanEntry> => {
      if (controller === undefined) return NO_PLAN;
      const snapshot = controller.snapshot;
      if (snapshot.phase !== "dragging" || snapshot.activeId === undefined) return NO_PLAN;
      return controller.plan();
    };

    /**
     * Where the dragged row should land when the drag ends, in layout offsets —
     * or undefined when there is nothing to animate (no reorder, instant gaps,
     * reduced motion, a broken rect).
     *
     * `moveWithin` answers centre-to-centre in the *current* layout, which is
     * exactly the frame the glide runs in: the rows still show the prospective
     * arrangement, so the dragged row sliding to its slot offset finishes the
     * picture the pointer started. The commit then adopts that same order, and
     * every offset returns to zero on a layout that already matches it.
     */
    const glideTarget = (
      activeId: string | undefined,
      order: readonly string[],
    ): Offset | undefined => {
      if (activeId === undefined) return undefined;
      const p = props.peek();
      if (!p.animateGaps || p.gapDurationMs <= 0) return undefined;
      if (p.reducedMotion ?? prefersReducedMotion()) return undefined;
      const ids = p.items;
      const from = ids.indexOf(activeId);
      const to = order.indexOf(activeId);
      if (from < 0 || to < 0 || from === to) return undefined;
      const rects = ids.map((id) => space.rectOf(id) ?? ZERO_RECT);
      const move = moveWithin(rects, from, to);
      const landed = move?.moved;
      if (landed === undefined) return undefined;
      if (!Number.isFinite(landed.dx) || !Number.isFinite(landed.dy)) return undefined;
      if (landed.dx === 0 && landed.dy === 0) return undefined;
      return { x: landed.dx, y: landed.dy };
    };

    const clearGlide = (): void => {
      if (glideTimer === undefined) return;
      clearTimeout(glideTimer);
      glideTimer = undefined;
    };

    const clearPendingReset = (): void => {
      pendingUnsub?.();
      pendingUnsub = undefined;
      pendingReset = undefined;
    };

    /** Ends the wait and returns every row to its rendered slot. */
    const resolvePendingReset = (): void => {
      if (pendingReset === undefined) return;
      clearPendingReset();
      resetOffsets();
    };

    /**
     * Holds the prospective offsets until the host's reorder lands. Called only
     * when onSortChange reported an order the rendered items do not already
     * have — a same-order commit or a missing callback has nothing to wait for.
     */
    const armPendingReset = (from: readonly string[]): void => {
      clearPendingReset();
      const state = { from, frames: 0 };
      pendingReset = state;
      pendingUnsub = frame().job({
        kind: "write",
        name: "sortable-engine:pending-reset",
        run: () => {
          if (pendingReset !== state) return;
          if (
            state.frames >= PENDING_RESET_FRAMES ||
            !sameIds(props.peek().items, state.from)
          ) {
            resolvePendingReset();
            return;
          }
          state.frames += 1;
          // The loop sleeps without demand: owe it the next frame while the
          // wait continues, or the patience budget would never be spent.
          frame().request();
        },
      });
    };

    /**
     * Commits a finished drag's order and holds the offsets until the host
     * renders it. `from` is captured before onSortChange: a host that adopts
     * inside the callback has already moved props.items by the time it returns,
     * and the wait is measured against the order the DOM was in.
     */
    const settleCommit = (order: readonly string[]): void => {
      const from = [...props.peek().items];
      const reported =
        !sameIds(order, from) && props.peek().onSortChange !== undefined;
      commit(order);
      publishInteraction(IDLE);
      if (reported) {
        armPendingReset(from);
      } else {
        resetOffsets();
      }
    };

    /** The drag's own answers, mirrored into the one signal the view reads. */
    const onDragEvent = (event: DragLifecycleEvent): void => {
      const snapshot = event.snapshot;
      // A new gesture or an abandoned one supersedes a drop glide still waiting
      // on its timer, and a commit still waiting on the host's reorder: both
      // belong to a drag that is over.
      if (event.type === "start" || event.type === "cancel") {
        clearGlide();
        clearPendingReset();
      }
      publishInteraction({
        phase: snapshot.phase,
        activeId: snapshot.activeId,
        overId: snapshot.overId,
      });
      switch (event.type) {
        case "start":
        case "move":
        case "over": {
          const plan = planFor();
          const next = new Map<string, Offset>();
          for (const [id, entry] of plan) next.set(id, { x: entry.x, y: entry.y });
          const activeId = snapshot.activeId;
          // The plan deliberately has no entry for the dragged row; its own intent is
          // where the pointer put it — delta plus the scroll the layout took under the
          // drag, which is what keeps it glued while the list moves beneath it.
          const visual =
            activeId === undefined
              ? undefined
              : {
                  x: snapshot.delta.x + snapshot.compensation.x,
                  y: snapshot.delta.y + snapshot.compensation.y,
                };
          if (activeId !== undefined && visual !== undefined) next.set(activeId, visual);
          applyPlan(next);
          if (activeId !== undefined && visual !== undefined) follow(activeId, visual);
          return;
        }
        case "end": {
          const order = snapshot.order;
          const activeId = snapshot.activeId;
          // The session leaves "settling" now — the glide is the component's own
          // animation, not the engine's, so the controller is free for the next
          // press while the row finishes its slide.
          controller?.settle();
          publishInteraction({ phase: "settling", activeId, overId: undefined });
          const finish = (): void => {
            glideTimer = undefined;
            settleCommit(order);
          };
          const landing = glideTarget(activeId, order);
          if (activeId === undefined || landing === undefined) {
            finish();
            return;
          }
          // Glide in the prospective frame: the displaced rows already show their
          // new slots, so the dragged row animating to its own slot offset completes
          // the arrangement instead of snapping. intent() reads `targets`, so the
          // track re-segments from the value follow() last jumped to.
          const next = new Map(targets);
          next.set(activeId, landing);
          targets = next;
          rows.get(activeId)?.stage.request();
          glideTimer = setTimeout(finish, Math.max(1, props.peek().gapDurationMs));
          return;
        }
        case "cancel": {
          resetOffsets();
          publishInteraction(IDLE);
          return;
        }
      }
    };

    /**
     * The activation contract, resolved per pointerdown — the split dnd-kit's
     * PointerSensor makes between its activators:
     *
     *   touch    a 250 ms hold with 5 px of drift tolerance, so a scroll gesture
     *            wins the press instead of becoming a drag
     *   handle   any movement grabs immediately; the press itself still has to
     *            happen, so a click on the handle survives
     *   mouse    `activationDistance` of travel, or a 200 ms hold — the dnd-kit
     *            distance-or-delay default
     */
    const activationFor = (): (
      event: PointerEvent,
      node: DraggableNode,
    ) => ActivationOptions | undefined => {
      return (event: PointerEvent, node: DraggableNode): ActivationOptions | undefined => {
        if (event.pointerType === "touch") return { delayMs: 250, tolerance: 5 };
        if (node.handle !== undefined) return { distance: 0 };
        return {
          distance: props.peek().activationDistance,
          delayMs: 200,
          tolerance: 10,
        };
      };
    };

    const disposeStage = (id: string): void => {
      rows.get(id)?.stage.dispose();
      rows.delete(id);
    };

    /** Creates (or replaces) one row's stage and its two lanes. */
    const ensureStage = (id: string, element: HTMLElement): void => {
      const existing = rows.get(id);
      if (existing !== undefined && existing.stage.element === element) return;
      if (existing !== undefined) existing.stage.dispose();
      const stage = createStage(element, {
        frame: frame(),
        name: "sortable-engine:" + id,
        reducedMotion: () => props.peek().reducedMotion ?? prefersReducedMotion(),
      });
      // Two lanes, not one: a list's displacement runs on its axis, but the dragged row
      // is attached to the pointer on both. One lane would make it lag sideways.
      const x = stage.track({
        name: "x",
        role: "transform",
        policy: gapPolicy,
        intent: () => intentOf(id, "x"),
      });
      const y = stage.track({
        name: "y",
        role: "transform",
        policy: gapPolicy,
        intent: () => intentOf(id, "y"),
      });
      rows.set(id, { stage, x, y });
    };

    const teardownAttachments = (): void => {
      for (const entry of attachments.values()) {
        entry.detach();
        entry.unregister();
      }
      attachments.clear();
      attachedSignature = "";
    };

    /**
     * One reconciliation pass over the DOM the refs reported: stages for the rows that
     * exist, and controller attachments in the host's order.
     *
     * Registration order is the list's order in the controller (its measurement and
     * applySort both read it), so an order change is a re-attach rather than a probe.
     * The signature makes every other host update a no-op.
     */
    const reconcile = (): void => {
      // Read through the signal, not peek: a host update that changes only props (a
      // reorder, a disabled toggle) has no ref call to wake this effect.
      const p = props();
      if (pendingReset !== undefined && !sameIds(p.items, pendingReset.from)) {
        // The host rendered a different order — the committed one or another —
        // so the DOM moved and the held offsets must clear in this same flush,
        // before the paint that shows the new arrangement.
        resolvePendingReset();
      }
      const ids = p.items.filter((id) => elements.has(id));
      const present = new Set(ids);
      // A host update means it rendered: any row may have moved, and the space's cache
      // only listens for scroll and resize. Declaring the layout stale here is what makes
      // the next activation measure the adopted order. The controller pins the active
      // slot at activation, so a mid-drag invalidation moves the candidates past the
      // dragged row instead of dragging it along — the same policy a scroll gets.
      space.invalidate();
      for (const id of [...rows.keys()]) {
        if (!present.has(id)) disposeStage(id);
      }
      // The refs of removed ids are dead weight: their element went with the patch, and a
      // re-added id gets a fresh ref (and therefore a fresh element) anyway.
      for (const id of [...refs.keys()]) {
        if (!present.has(id)) refs.delete(id);
      }
      for (const id of ids) {
        const element = elements.get(id);
        if (element !== undefined) ensureStage(id, element);
      }

      const desiredKey =
        p.orientation + ":" + String(p.activationDistance) + ":" + (p.autoScroll ? "1" : "0");
      if (controller !== undefined && controllerKey !== desiredKey) {
        // Orientation and the activation threshold are controller options, fixed when it
        // is created. Re-creating is the honest way to honour a host that changes them.
        controller.dispose();
        controller = undefined;
        teardownAttachments();
      }
      if (ids.length === 0) {
        if (controller !== undefined) {
          controller.dispose();
          controller = undefined;
          controllerKey = "";
        }
        teardownAttachments();
        return;
      }
      if (controller === undefined) {
        controller = createDragController({
          space,
          frame: frame(),
          // dnd-kit's sortable default: closestCenter over every droppable
          // rect — each row's own slot included, which is what keeps "still
          // home" from reading as a reorder on the first pixel of travel. The
          // hysteresis band keeps a pointer resting on a slot boundary from
          // flipping the over id every sample.
          collision: withHysteresis(closestCenter, (input) =>
            COLLISION_HYSTERESIS *
            (p.orientation === "horizontal" ? input.active.rect.width : input.active.rect.height)),
          orientation: p.orientation,
          activation: activationFor(),
          ...(p.autoScroll ? { autoScroll: {} } : {}),
          onEvent: onDragEvent,
        });
        controllerKey = desiredKey;
      }
      const signature =
        ids.join("|") + ":" + (p.disabled ? "1" : "0") + ":" + (p.handle ? "1" : "0");
      if (signature === attachedSignature) return;

      teardownAttachments();
      for (const id of ids) {
        const element = elements.get(id);
        if (element === undefined) continue;
        const handle = p.handle ? element.querySelector<HTMLElement>('[data-part="handle"]') : null;
        // The node object is shared by the registry and the controller: one id, one
        // element, one handle, and a second copy could disagree about any of them.
        const node = {
          id,
          element,
          disabled: p.disabled,
          ...(handle === null ? {} : { handle }),
        };
        const unregisterDraggable = space.registerDraggable(node);
        const unregisterDroppable = space.registerDroppable({ id, element });
        const detach = controller.attach(node);
        attachments.set(id, {
          detach,
          unregister: () => {
            unregisterDraggable();
            unregisterDroppable();
          },
        });
      }
      attachedSignature = signature;
    };

    // The refs run during the patch, so this effect is what turns "an element exists" and
    // "the host changed the props" into engine objects, in that order once the flush ends.
    scope.effect(() => {
      elementVersion();
      reconcile();
    });

    const rovingStop = (ids: readonly string[], current: string | undefined): string | undefined => {
      if (current !== undefined && ids.includes(current)) return current;
      return ids[0];
    };
    const tabbableId = (): string | undefined => rovingStop(props.peek().items, focused.peek());

    const moveFocus = (step: number): void => {
      const ids = props.peek().items;
      if (ids.length === 0) return;
      const current = tabbableId();
      const index = current === undefined ? -1 : ids.indexOf(current);
      const next = ids[Math.min(Math.max(index + step, 0), ids.length - 1)];
      if (next === undefined || next === current) return;
      focused.set(next);
      elements.get(next)?.focus();
    };

    /** Lifts the roving item. The slots are measured here, as activation did before. */
    const lift = (id: string): void => {
      const ids = props.peek().items;
      const index = ids.indexOf(id);
      if (index < 0) return;
      const rects = ids.map((itemId) => space.rectOf(itemId) ?? ZERO_RECT);
      keyboard = { activeId: id, order: [...ids], index, rects };
      resetOffsets();
      publishInteraction({ phase: "dragging", activeId: id, overId: undefined });
      announce(id + " lifted");
    };

    const moveKeyboard = (step: number): void => {
      const current = keyboard;
      if (current === undefined) return;
      const to = current.index + step;
      if (to < 0 || to >= current.order.length || to === current.index) return;
      const nextOrder = reorder(current.order, current.index, to);
      const move = moveWithin(current.rects, current.index, to);
      if (move === undefined) return;
      const next = new Map<string, Offset>();
      for (const offset of [move.moved, ...move.displaced]) {
        const id = current.order[offset.from];
        if (id === undefined) continue;
        next.set(id, { x: offset.dx, y: offset.dy });
      }
      keyboard = { ...current, order: nextOrder, index: to };
      applyPlan(next);
      // "Over" is the row whose slot was passed, not the lifted row's new neighbour:
      // the drag is over the item it displaced, as the pointer's collision answer is.
      const passed = current.order[to];
      publishInteraction({ phase: "dragging", activeId: current.activeId, overId: passed });
      announce(
        current.activeId + " moved to position " + String(to + 1) + " of " + String(nextOrder.length),
      );
    };

    const dropKeyboard = (): void => {
      const current = keyboard;
      if (current === undefined) return;
      keyboard = undefined;
      settleCommit(current.order);
      focused.set(current.activeId);
      elements.get(current.activeId)?.focus();
    };

    const cancelKeyboard = (): void => {
      if (keyboard === undefined) return;
      keyboard = undefined;
      resetOffsets();
      publishInteraction(IDLE);
      announce("Reordering cancelled");
    };

    const idAt = (target: EventTarget | null): string | undefined => {
      if (!(target instanceof Element)) return undefined;
      const id = target.closest("[data-id]")?.getAttribute("data-id");
      return id === null || id === undefined ? undefined : id;
    };

    const onPointerDown = (event: Event): void => {
      if (!(event instanceof MouseEvent) || props.peek().disabled) return;
      if (event.button !== 0) return;
      const id = idAt(event.target);
      if (id === undefined) return;
      // The press belongs to the list: stop the browser starting a selection and move
      // focus ourselves, so the roving tab stop and the drag agree.
      event.preventDefault();
      elements.get(id)?.focus();
    };

    const onFocusIn = (event: Event): void => {
      const id = idAt(event.target);
      if (id !== undefined) focused.set(id);
    };

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || props.peek().disabled) return;
      const key = event.key;
      const pointerDragging =
        controller?.snapshot.phase === "dragging" || controller?.snapshot.phase === "settling";

      // A pointer drag owns the gesture: its tracker handles Escape and the pointer, and a
      // key must not move an item the pointer is holding.
      if (pointerDragging) return;

      if (keyboard !== undefined) {
        if (isCancelKey(key)) {
          event.preventDefault();
          cancelKeyboard();
          return;
        }
        if (key === " " || key === "Enter") {
          event.preventDefault();
          dropKeyboard();
          return;
        }
        const step = focusStep(key, props.peek().orientation);
        if (step !== 0) {
          event.preventDefault();
          moveKeyboard(step);
        }
        return;
      }

      const step = focusStep(key, props.peek().orientation);
      if (step !== 0) {
        event.preventDefault();
        moveFocus(step);
        return;
      }

      if (key === " " || key === "Enter") {
        const id = tabbableId();
        if (id === undefined) return;
        // Space and Enter would scroll or submit if the list did not take them.
        event.preventDefault();
        lift(id);
      }
    };

    const api: SortableEngineApi = {
      order(): string[] {
        if (keyboard !== undefined) return [...keyboard.order];
        const phase = controller?.snapshot.phase;
        if (phase === "dragging" || phase === "settling") {
          return [...(controller?.snapshot.order ?? [])];
        }
        return [...props.peek().items];
      },
      get activeId(): string | undefined {
        return interaction().activeId;
      },
      get overId(): string | undefined {
        return interaction().overId;
      },
      cancel(): void {
        if (keyboard !== undefined) {
          cancelKeyboard();
          return;
        }
        controller?.cancel();
      },
    };

    const elementRef = (id: string): ((element: Element | null) => void) => {
      const existing = refs.get(id);
      if (existing !== undefined) return existing;
      const ref = (element: Element | null): void => {
        if (element instanceof HTMLElement) elements.set(id, element);
        else elements.delete(id);
        elementVersion.update((version) => version + 1);
      };
      refs.set(id, ref);
      return ref;
    };

    scope.add(() => {
      clearGlide();
      clearPendingReset();
      teardownAttachments();
      controller?.dispose();
      controller = undefined;
      for (const row of rows.values()) row.stage.dispose();
      rows.clear();
      space.dispose();
      ownedFrame?.dispose();
    });

    return {
      api,
      mount(element: HTMLElement) {
        // A pointer press while the keyboard holds an item must not start a second
        // gesture: the tracker listens in the capture phase on the row, so the guard has
        // to sit above it, in the capture phase on the root.
        const guard = (event: Event): void => {
          if (keyboard === undefined) return;
          event.stopPropagation();
          event.preventDefault();
        };
        element.addEventListener("pointerdown", guard, true);
        return () => {
          element.removeEventListener("pointerdown", guard, true);
        };
      },
      view(): Description {
        const p = props();
        const state = interaction();
        const tabbable = rovingStop(p.items, focused());
        const instructions = instructionsId();
        const activeId = state.phase === "idle" ? undefined : state.activeId;
        return {
          tag: "div",
          attrs: {
            // role="list" is what makes aria-label meaningful: a bare div accepts a
            // label and ignores it.
            role: "list",
            "aria-label": p.label === "" ? undefined : p.label,
            // APG: the list and each row describe the keyboard contract, so a
            // screen-reader user hears it when either becomes current.
            "aria-describedby": instructions,
            "data-state": state.phase,
            "data-orientation": p.orientation,
            "data-disabled": p.disabled ? "" : undefined,
          },
          on: {
            pointerdown: onPointerDown,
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
            ...p.items.map((id) => ({
              tag: "div",
              key: id,
              ref: elementRef(id),
              attrs: {
                role: "listitem",
                "aria-roledescription": "sortable item",
                "aria-describedby": instructions,
                "data-id": id,
                "data-dragging": activeId === id ? "" : undefined,
                "data-over": state.overId === id ? "" : undefined,
                // Roving tabindex: one item is reachable by Tab, the arrows move the
                // stop between rows. Disabled offers no stop at all, which is how the
                // native controls in this kit behave.
                tabindex: p.disabled ? undefined : id === tabbable ? 0 : -1,
              },
              children: p.handle
                ? [
                    {
                      tag: "span",
                      key: "handle",
                      attrs: { "data-part": "handle", "aria-hidden": "true" },
                      children: ["⠿"],
                    },
                    id,
                  ]
                : [id],
            })),
          ],
        };
      },
    };
  },
});
