// useDragProp: the `drag` prop on motion.* — pointer drag with constraints,
// direction lock, momentum, snap-to-origin and DndContext integration. Split
// out of compat.tsx; the engine's drag controller does the physics, this hook
// is the React wiring between props, gesture state and the controller.
//
// @stable — follows semver.

import { useContext, useRef } from "react";
import { inertiaSegment, springSegment } from "@ui-kit/motion";
import type { PanGestureInfo } from "@ui-kit/motion";
import type { FrameLoop } from "@ui-kit/runtime";
import { createDragController, createDragSpace } from "@ui-kit/dnd";
import { DragContext } from "./compat-dnd";
import type { MotionValueFacade } from "./compat-facades";
import type { Stage } from "@ui-kit/motion";
import { compatFrame, createBrowserDriver } from "./compat-internal";
import { useIsomorphicLayoutEffect } from "./primitive";

/**
 * The dragTransition prop's physics subset: what the inertia segment reads.
 *
 * `power` is how much of the throw survives (0-1) and overrides the retention
 * `dragMomentum` implies; `timeConstant` is how fast the throw decays;
 * `bounceStiffness`/`bounceDamping` are the spring constants the segment uses
 * when the travel meets a `dragConstraints` bound. The reference's
 * modifyTarget/restDelta/restSpeed have no counterpart in the inertia segment
 * and are not modeled here.
 */
export interface DragTransitionOptions {
  readonly power?: number | undefined;
  readonly timeConstant?: number | undefined;
  readonly bounceStiffness?: number | undefined;
  readonly bounceDamping?: number | undefined;
}

export interface DragPosition {
  readonly x: number;
  readonly y: number;
  readonly translateX?: number;
  readonly translateY?: number;
}

export interface DragHookOptions {
  /** The id this element registers under inside a DndContext. */
  readonly id?: string | undefined;
  readonly axis?: "x" | "y" | undefined;
  readonly constraints?:
    | number
    | { readonly left?: number; readonly right?: number; readonly top?: number; readonly bottom?: number }
    | { readonly element: Element }
    | { readonly relative: "parent" | "x" | "y" }
    | undefined;
  readonly elastic?: number | undefined;
  readonly momentum?: boolean | number | undefined;
  readonly snapToOrigin?: boolean | undefined;
  /** Once the pointer has moved this far, only that axis may still move. */
  readonly directionLock?: boolean | undefined;
  /** Called once, at the moment directionLock picks the drag's axis. */
  readonly onDirectionLock?: ((direction: "x" | "y") => void) | undefined;
  /** The release physics a momentum throw inherits; see the dragTransition prop. */
  readonly transition?: DragTransitionOptions | undefined;
  /** Facades the drag writes its constrained position into each move. */
  readonly dragX?: MotionValueFacade<number> | undefined;
  readonly dragY?: MotionValueFacade<number> | undefined;
  /** MotionConfig's transformPagePoint, applied to info.point only. */
  readonly transformPoint?: ((point: { readonly x: number; readonly y: number }) => { readonly x: number; readonly y: number }) | undefined;
  readonly stage?: { readonly current: Stage | undefined } | undefined;
  readonly position?: { current: DragPosition } | undefined;
  readonly blocked?: { readonly current: boolean } | undefined;
  readonly controls?:
    | {
        start?: (
          event?: { readonly clientX?: number; readonly clientY?: number },
          options?: { readonly snapToCursor?: boolean },
        ) => void;
        stop?: () => void;
        cancel?: (reason?: string) => void;
      }
    | undefined;
  readonly onStart?: ((event: unknown, info: PanGestureInfo) => void) | undefined;
  readonly onDrag?: ((event: unknown, info: PanGestureInfo) => void) | undefined;
  readonly onEnd?: ((event: unknown, info: PanGestureInfo) => void) | undefined;
}


export function useDragProp(
  nodeRef: { readonly current: (HTMLElement | SVGElement) | null },
  enabled: boolean,
  options: DragHookOptions,
  frame: FrameLoop | undefined,
  dragging: { current: boolean },
  onPhaseChange: () => void,
): void {
  const loop = compatFrame(frame);
  // The callbacks live in refs so a host's inline arrow does not re-attach the node on
  // every render (attach/unattach per frame would cancel a live drag).
  const latest = useRef(options);
  latest.current = options;
  // Inside a DndContext the drag joins that context's space and controller instead of
  // making its own: two controllers over one document would each measure the same nodes and
  // answer two different `over` ids, and a `motion.div drag` dropped among `useSortable`
  // rows would be invisible to them. `useContext` directly, not useDragContext, because a
  // motion component outside a provider is ordinary and must not throw.
  const outer = useContext(DragContext);

  useIsomorphicLayoutEffect(() => {
    const node = nodeRef.current;
    if (!enabled || node === null || typeof window === "undefined") return;
    // One controller per drag: the context's when there is one, a private one otherwise.
    const shared = outer?.engine ?? null;
    const space = shared?.space ?? createDragSpace(window.document);
    const controller = shared?.controller ?? createDragController({ space, frame: loop });
    const ownsController = shared === null;
    let travel = { x: 0, y: 0 };
    /** Resolved at drag start: element/relative constraints are measured then, not per move. */
    let resolvedBounds: { left: number; right: number; top: number; bottom: number } | null = null;
    /**
     * ViewBox units per screen pixel for SVG descendants: the drag's internal
     * math stays in client px (pointer truth, bounds, velocity), and only the
     * transform write converts — a translate on an SVG child is in local user
     * units, which the viewBox then scales to the screen. 1 for HTML and for
     * the <svg> root itself, whose transform is already a CSS box in px.
     */
    let unitScale = { x: 1, y: 1 };
    /** directionLock's answer, picked by the first decisive movement. */
    let lockedAxis: "x" | "y" | null = null;
    /** Last pointer position during the drag, for the info callbacks' `point`. */
    let pointerPos = { x: 0, y: 0 };
    /** snapToCursor's jump: the offset that put the element's centre under the cursor. */
    let cursorBase = { x: 0, y: 0 };
    let pendingSnapToCursor = false;
    const onTrackPointer = (event: Event): void => {
      const fields = event as PointerEvent;
      if (typeof fields.clientX === "number") pointerPos = { x: fields.clientX, y: fields.clientY };
    };
    // Momentum needs a velocity, and the controller's snapshot does not carry one, so the
    // hook samples its own: the last two deltas over the time between them. That is the same
    // arithmetic the runtime's pointer tracker does, kept here because the tracker is not on
    // the controller's public surface.
    let lastSample = { x: 0, y: 0, t: 0 };
    let velocity = { x: 0, y: 0 };
    const restore = { transform: node.style.transform, transition: node.style.transition };

    const INFINITE = Number.POSITIVE_INFINITY;
    /** Delta bounds an element constraint implies: where the node's box may travel inside it. */
    const boundsWithin = (box: Element): { left: number; right: number; top: number; bottom: number } => {
      const c = box.getBoundingClientRect();
      const n = node.getBoundingClientRect();
      return { left: c.left - n.left, right: c.right - n.right, top: c.top - n.top, bottom: c.bottom - n.bottom };
    };

    /** The bounds the current constraints describe, resolved against the live DOM. */
    const resolveBounds = (): { left: number; right: number; top: number; bottom: number } | null => {
      const constraints = latest.current.constraints;
      if (constraints === undefined) return null;
      if (typeof constraints === "number") {
        return { left: -constraints, right: constraints, top: -constraints, bottom: constraints };
      }
      if ("element" in constraints) return boundsWithin(constraints.element);
      if ("relative" in constraints) {
        const parent = node.parentElement;
        if (parent === null) return null;
        const bounds = boundsWithin(parent);
        if (constraints.relative === "x") return { ...bounds, top: -INFINITE, bottom: INFINITE };
        if (constraints.relative === "y") return { ...bounds, left: -INFINITE, right: INFINITE };
        return bounds;
      }
      return {
        left: constraints.left === undefined ? -INFINITE : constraints.left,
        right: constraints.right === undefined ? INFINITE : constraints.right,
        top: constraints.top === undefined ? -INFINITE : constraints.top,
        bottom: constraints.bottom === undefined ? INFINITE : constraints.bottom,
      };
    };

    const constrain = (delta: { x: number; y: number }): { x: number; y: number } => {
      const current = latest.current;
      const axis = current.axis;
      let x = axis === "y" ? 0 : delta.x;
      let y = axis === "x" ? 0 : delta.y;
      // directionLock: the first decisive movement picks the axis; the other
      // freezes at zero for the rest of the drag.
      if (lockedAxis === "x") y = 0;
      else if (lockedAxis === "y") x = 0;
      const bounds = resolvedBounds;
      if (bounds !== null) {
        const elastic = current.elastic === undefined ? 0 : Math.max(0, current.elastic);
        x = resistAxis(x, bounds.left, bounds.right, elastic);
        y = resistAxis(y, bounds.top, bounds.bottom, elastic);
      }
      return { x, y };
    };

    /** snapToCursor's jump: cursor minus the element's centre, so the centre lands on it. */
    const snapBase = (pos: { readonly x: number; readonly y: number }): { x: number; y: number } => {
      const rect = node.getBoundingClientRect();
      return { x: pos.x - (rect.left + rect.width / 2), y: pos.y - (rect.top + rect.height / 2) };
    };

    /** The info object the drag callbacks receive: pointer truth where the engine has it. */
    const infoFor = (raw: { x: number; y: number }, applied: { x: number; y: number }): PanGestureInfo => ({
      point: latest.current.transformPoint?.(pointerPos) ?? pointerPos,
      // offset is what the pointer asked for; delta is what the element did —
      // constraints and directionLock live in the difference between them.
      offset: raw,
      delta: applied,
      // velocity is sampled per frame (px/frame); PanGestureInfo reports px/s.
      velocity: { x: velocity.x * 60, y: velocity.y * 60 },
    });

    const writeTransform = (x: number, y: number): void => {
      const xValue = (x + cursorBase.x) * unitScale.x;
      const yValue = (y + cursorBase.y) * unitScale.y;
      const svg = node.namespaceURI === "http://www.w3.org/2000/svg";
      const next: DragPosition = svg
        ? { x: xValue, y: yValue, translateX: xValue, translateY: yValue }
        : { x: xValue, y: yValue };
      const stage = latest.current.stage?.current;
      if (stage !== undefined && latest.current.position !== undefined) {
        latest.current.position.current = next;
        stage.jump(svg ? "translateX" : "x", next.x);
        stage.jump(svg ? "translateY" : "y", next.y);
        stage.request();
        return;
      }
      node.style.transform = "translate3d(" + String(next.x) + "px, " + String(next.y) + "px, 0)";
    };

    const stop = controller.subscribe((event) => {
      if (latest.current.blocked?.current === true) return;
      if (event.type === "start") {
        node.style.transition = "none";
        dragging.current = true;
        unitScale = svgUnitScale(node);
        resolvedBounds = resolveBounds();
        lockedAxis = null;
        // cursorBase is the resting offset, persistent across drags: without
        // snapToCursor it carries over so the next drag continues from where
        // this one left the element; with it, the element jumps under the cursor.
        if (pendingSnapToCursor) cursorBase = snapBase(pointerPos);
        pendingSnapToCursor = false;
        window.document.addEventListener("pointermove", onTrackPointer, true);
        // whileDrag reads this ref inside the intent, which the engine samples per frame;
        // asking for a frame is what makes the change visible without a React render.
        onPhaseChange();
        latest.current.onStart?.(event, infoFor(event.snapshot.delta, { x: 0, y: 0 }));
        return;
      }
      if (event.type === "move") {
        const raw = event.snapshot.delta;
        // directionLock picks its axis on the first decisive travel, measured
        // on the raw delta so constraints cannot disguise the direction.
        if (latest.current.directionLock === true && lockedAxis === null) {
          const adx = Math.abs(raw.x);
          const ady = Math.abs(raw.y);
          if (adx > 2 || ady > 2) {
            lockedAxis = adx >= ady ? "x" : "y";
            latest.current.onDirectionLock?.(lockedAxis);
          }
        }
        const next = constrain(raw);
        const now = typeof performance === "undefined" ? Date.now() : performance.now();
        const dt = Math.max(1, now - lastSample.t);
        // A delta that jumped (a re-measure, not a pointer move) must not read as a flick:
        // only a plausible per-frame travel updates the velocity.
        const dx = next.x - lastSample.x;
        const dy = next.y - lastSample.y;
        if (Math.abs(dx) < 200 && Math.abs(dy) < 200) {
          velocity = { x: (dx / dt) * 16.7, y: (dy / dt) * 16.7 };
        }
        lastSample = { x: next.x, y: next.y, t: now };
        travel = next;
        writeTransform(next.x, next.y);
        latest.current.dragX?.set((next.x + cursorBase.x) * unitScale.x);
        latest.current.dragY?.set((next.y + cursorBase.y) * unitScale.y);
        latest.current.onDrag?.(event, infoFor(raw, next));
        return;
      }
      if (event.type === "end" || event.type === "cancel") {
        dragging.current = false;
        onPhaseChange();
        window.document.removeEventListener("pointermove", onTrackPointer, true);
        const momentum = latest.current.momentum;
        // A snap-back beats momentum. The reference's `dragSnapToOrigin` means the element
        // returns to where it started, so a throw that carried it away would contradict the
        // prop; both write the same transform, so only one can own it. A cancel snaps back
        // too — the gesture was abandoned, and leaving the element where the pointer left it
        // is the bug the prop exists to prevent.
        const snapBack = latest.current.snapToOrigin === true;
        // The resting offset for the next drag is where this one left the
        // element: travel + base. snapBack returns to the true origin, so its
        // resting offset is zero.
        const rest = { x: travel.x + cursorBase.x, y: travel.y + cursorBase.y };
        // Where the bounds want the element: travel clamped without elastic, plus
        // the persistent base. An overshot release springs back to it — the
        // constraint owns the return over momentum, the same precedence rule
        // snapToOrigin keeps, because both write the transform. The reference's
        // elastic is exactly this: the excess is a spring, not a position.
        const bounds = resolvedBounds;
        const hard =
          bounds === null
            ? { x: travel.x, y: travel.y }
            : {
                x: clampAxis(travel.x, bounds.left, bounds.right),
                y: clampAxis(travel.y, bounds.top, bounds.bottom),
              };
        const target = { x: hard.x + cursorBase.x, y: hard.y + cursorBase.y };
        const overshot = target.x !== rest.x || target.y !== rest.y;
        const started = snapBack
          ? startSnapBack(node, rest, unitScale)
          : overshot
            ? startSnapBack(node, rest, unitScale, target, {
                stiffness: latest.current.transition?.bounceStiffness,
                damping: latest.current.transition?.bounceDamping,
              })
          : event.type === "end" && momentum !== undefined && momentum !== false
            // velocity is px/frame (px per 16.7 ms); the inertia segment wants
            // units per second, so it gets the px/s conversion infoFor applies.
            ? startMomentum(node, rest, { x: velocity.x * 60, y: velocity.y * 60 }, momentum === true ? 0.8 : momentum, resolvedBounds, unitScale, () => {
                const current = latest.current.position?.current;
                cursorBase = current === undefined ? rest : { x: current.x / unitScale.x, y: current.y / unitScale.y };
                return cursorBase;
              }, latest.current.transition)
            : false;
        if (snapBack) cursorBase = { x: 0, y: 0 };
        else if (overshot && started) cursorBase = target;
        if (!started) {
          node.style.transition = "transform 160ms cubic-bezier(0.2, 0, 0, 1)";
          // Written before cursorBase updates: writeTransform adds the base,
          // and the base is still the old one — travel + oldBase IS the rest.
          writeTransform(travel.x, travel.y);
          cursorBase = rest;
        }
        latest.current.onEnd?.(event, infoFor(event.snapshot.delta, travel));
      }
    });

    // A draggable is also a drop target: a `motion.div drag` among sortable rows has to be
    // something the other rows can be dropped onto, or the plan would route around it.
    //
    // The id has to be unique per element, and a private controller needs no registry entry
    // at all (nothing else would collide with it). A shared one does, so an element without
    // an `id` gets one from a counter — the alternative was every anonymous draggable
    // claiming "motion-drag" and the second registration throwing.
    const dragId = latest.current.id ?? "motion-drag-" + String(nextDragSerial++);
    const unregisterDroppable =
      shared === null ? undefined : space.registerDroppable({ id: dragId, element: node });
    const detach = controller.attach({ id: dragId, element: node });
    // The host's handle is filled here rather than returned, because the controller only
    // exists while the effect does. Assigning onto the object the host passed keeps the
    // reference stable across renders.
    const controls = latest.current.controls;
    if (controls !== undefined) {
      controls.stop = () => controller.cancel("controls");
      controls.cancel = (reason?: string) => controller.cancel(reason ?? "controls");
      controls.start = (
        event?: { readonly clientX?: number; readonly clientY?: number },
        startOptions?: { readonly snapToCursor?: boolean },
      ): void => {
        // The programmatic press is a real pointerdown event dispatched on the node, so
        // the tracker's activation constraints, capture guards and document move binding
        // all apply — start() cannot do what a user's press could not. pointerId 1 is
        // the mouse's id, which is what lets the real pointer's moves and release
        // continue the press in a browser.
        const rect = node.getBoundingClientRect();
        const x =
          typeof event?.clientX === "number" && Number.isFinite(event.clientX)
            ? event.clientX
            : rect.left + rect.width / 2;
        const y =
          typeof event?.clientY === "number" && Number.isFinite(event.clientY)
            ? event.clientY
            : rect.top + rect.height / 2;
        // snapToCursor seeds the pointer position the start handler will read,
        // and flags the jump the element makes once the drag activates.
        pointerPos = { x, y };
        pendingSnapToCursor = startOptions?.snapToCursor === true;
        const synthetic = new MouseEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          button: 0,
        });
        // The pointer fields a MouseEvent lacks; defined as own properties because the
        // platform interfaces are read-only.
        Object.defineProperty(synthetic, "pointerId", { value: 1 });
        Object.defineProperty(synthetic, "pointerType", { value: "mouse" });
        Object.defineProperty(synthetic, "isPrimary", { value: true });
        node.dispatchEvent(synthetic);
      };
    }
    return () => {
      detach();
      stop();
      unregisterDroppable?.();
      // A shared controller belongs to the provider: disposing it here would end every other
      // draggable on the page.
      if (ownsController) controller.dispose();
      node.style.transform = restore.transform;
      node.style.transition = restore.transition;
    };
  }, [nodeRef, enabled, loop, outer]);
}


/**
 * Snap the element back to where the drag started, on the engine's spring.
 *
 * The reference's `dragSnapToOrigin` is one line of policy — "return" — and the interesting
 * part is what it returns *on*: a spring, not a tween, because a snap-back that eases out on a
 * fixed duration reads as a UI transition while a spring reads as the element being pulled
 * home. The engine's default spring is the same one every other settle here uses.
 *
 * Both axes are animated from the travel the drag ended at, which is the constrained travel
 * rather than the raw pointer delta: an element dragged past a constraint and released must
 * spring from the edge it was held at, not from where the pointer was.
 *
 * Returns false when there is nothing to animate, so the caller can fall back to a plain write.
 */
/**
 * ViewBox units per screen pixel for an SVG descendant, 1 otherwise.
 *
 * A translate on an SVG child is in local user units; the nearest ancestor
 * <svg>'s viewBox maps those to screen px, so pointer deltas measured in px
 * must be multiplied by units-per-px to land where the pointer is. The <svg>
 * root itself is a CSS box — its transform is already px, so it and every
 * HTML node get 1. preserveAspectRatio letterboxing makes the true mapping
 * non-uniform with offsets; the per-axis viewBox ratio is the honest
 * approximation, and an unmeasurable viewBox (jsdom, no layout) falls back
 * to 1 rather than inventing a scale.
 */
function svgUnitScale(node: Element): { x: number; y: number } {
  const owner = (node as SVGElement).ownerSVGElement;
  if (owner === null || owner === undefined) return { x: 1, y: 1 };
  const view = owner.viewBox?.baseVal;
  const rect = owner.getBoundingClientRect();
  if (
    view === undefined ||
    view.width <= 0 ||
    view.height <= 0 ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return { x: 1, y: 1 };
  }
  return { x: view.width / rect.width, y: view.height / rect.height };
}

function startSnapBack(node: HTMLElement | SVGElement, from: { x: number; y: number }, scale: { x: number; y: number }, to: { x: number; y: number } = { x: 0, y: 0 }, tuning?: { readonly stiffness?: number | undefined; readonly damping?: number | undefined }): boolean {
  // Already home: no frame is needed, and animating a zero distance would keep the element's
  // transition attribute busy for a settle that has nothing to settle.
  if (from.x === to.x && from.y === to.y) return false;
  const driver = createBrowserDriver();
  const start = driver.scheduler.now();
  // Velocity is zero, not the release velocity: a snap-back is "the element was let go and
  // returns", so carrying the throw's speed into it would make the same gesture mean two
  // things at once. The reference has the same rule — snap-to-origin wins over momentum.
  const springPolicy = {
    type: "spring" as const,
    ...(tuning?.stiffness === undefined ? {} : { stiffness: tuning.stiffness }),
    ...(tuning?.damping === undefined ? {} : { damping: tuning.damping }),
  };
  const x = springSegment(springPolicy, { from: from.x, to: to.x, velocity: 0 });
  const y = springSegment(springPolicy, { from: from.y, to: to.y, velocity: 0 });
  node.style.transition = "none";

  const tick = (): void => {
    const elapsed = driver.scheduler.now() - start;
    const px = x.at(elapsed).value * scale.x;
    const py = y.at(elapsed).value * scale.y;
    node.style.transform = "translate3d(" + String(px) + "px, " + String(py) + "px, 0px)";
    if (x.done(elapsed) && y.done(elapsed)) {
      // End on the exact target: a spring's asymptote reports "close enough", and
      // leaving a fraction of a pixel on the element would make the next drag
      // start from an offset.
      node.style.transform =
        "translate3d(" + String(to.x * scale.x) + "px, " + String(to.y * scale.y) + "px, 0px)";
      return;
    }
    driver.scheduler.request(tick);
  };
  driver.scheduler.request(tick);
  return true;
}


/**
 * Throw the element: an inertia segment per axis, bounded by the drag constraints.
 *
 * The travel is the engine's own `inertiaSegment`, sampled on a frame like every other
 * animation here, and each axis is clamped by the same bounds the drag used. Returns false
 * when there is nothing to throw (no velocity, or the host said no momentum), so the caller
 * can fall back to its settle.
 */
function startMomentum(
  node: HTMLElement | SVGElement,
  from: { x: number; y: number },
  velocity: { x: number; y: number },
  momentum: number,
  bounds: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number } | null,
  scale: { x: number; y: number },
  readTravel: () => { x: number; y: number },
  transition?: DragTransitionOptions,
): boolean {
  // dragTransition.power is the throw's retention knob; dragMomentum's number
  // is the same idea one level up, so an explicit transition wins.
  const power =
    transition?.power === undefined
      ? Math.min(1, Math.max(0, momentum))
      : Math.min(1, Math.max(0, transition.power));
  if (power === 0) return false;
  const speed = Math.hypot(velocity.x, velocity.y);
  // Below one pixel per frame the release was a stop, not a throw.
  if (speed < 1) return false;
  // Resolved bounds use ±Infinity for "unbounded"; the segment wants undefined.
  const finite = (value: number): number | undefined =>
    Number.isFinite(value) ? value : undefined;
  const low = bounds === null ? undefined : bounds;
  const minX = low === undefined ? undefined : finite(low.left);
  const maxX = low === undefined ? undefined : finite(low.right);
  const minY = low === undefined ? undefined : finite(low.top);
  const maxY = low === undefined ? undefined : finite(low.bottom);
  const limit = (value: number, lowBound: number | undefined, highBound: number | undefined): number => {
    if (lowBound !== undefined && value < lowBound) return lowBound;
    if (highBound !== undefined && value > highBound) return highBound;
    return value;
  };
  const inertiaPolicy = {
    type: "inertia" as const,
    power,
    ...(transition?.timeConstant === undefined ? {} : { timeConstant: transition.timeConstant }),
    ...(transition?.bounceStiffness === undefined ? {} : { bounceStiffness: transition.bounceStiffness }),
    ...(transition?.bounceDamping === undefined ? {} : { bounceDamping: transition.bounceDamping }),
  };
  const segments = {
    x: inertiaSegment(
      { ...inertiaPolicy, ...(minX === undefined ? {} : { min: minX }), ...(maxX === undefined ? {} : { max: maxX }) },
      { from: from.x, to: from.x, velocity: velocity.x },
    ),
    y: inertiaSegment(
      { ...inertiaPolicy, ...(minY === undefined ? {} : { min: minY }), ...(maxY === undefined ? {} : { max: maxY }) },
      { from: from.y, to: from.y, velocity: velocity.y },
    ),
  };
  const driver = createBrowserDriver();
  const start = driver.scheduler.now();
  let handle: number | undefined;
  let cancelled = false;
  const tick = (): void => {
    if (cancelled) return;
    const elapsed = driver.scheduler.now() - start;
    const doneX = segments.x.done(elapsed);
    const doneY = segments.y.done(elapsed);
    const x = limit(segments.x.at(elapsed).value, minX, maxX);
    const y = limit(segments.y.at(elapsed).value, minY, maxY);
    node.style.transition = "none";
    node.style.transform =
      "translate3d(" + String(x * scale.x) + "px, " + String(y * scale.y) + "px, 0)";
    if (doneX && doneY) {
      readTravel();
      return;
    }
    handle = driver.scheduler.request(tick);
  };
  handle = driver.scheduler.request(tick);
  return handle !== undefined;
}

/** Distinguishes anonymous draggables inside one shared controller. */
let nextDragSerial = 1;

/** Clamp one delta axis to its bounds; ±Infinity bounds pass everything through. */
function clampAxis(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/** One axis of a constraint, with an elastic overshoot that keeps a fraction of the excess. */
function resistAxis(value: number, min: number, max: number, elastic: number): number {
  if (elastic <= 0) {
    return Math.min(max, Math.max(min, value));
  }
  // The reference's mix, not a saturating wall: travel past a bound keeps
  // `elastic` of its excess, so 1 is a free drag and 0.2 follows at a fifth of
  // the pointer's speed — the pinned-box rubber band the Drag example needs.
  // Above 1 the overshoot amplifies, which the reference also allows.
  if (value > max) return max + (value - max) * elastic;
  if (value < min) return min + (value - min) * elastic;
  return value;
}

