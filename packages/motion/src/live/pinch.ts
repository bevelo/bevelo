// Pinch and resize as state: two or more pointers on one element, reported as a
// frozen snapshot — center, distance, scale, rotation, pan.
//
// This is a sibling of gesture.ts, not an extension of it. GestureState answers
// three booleans about *one* element's hover/press/focus; a pinch answers a
// continuous measurement about a *set* of pointers, and folding a Map<pointerId>
// into a boolean triple would lose the only data a resize gesture has. Rejected
// alternative: overloading GestureState with pointer bookkeeping, which would
// make every hover/press consumer carry multi-pointer state it never reads.
//
// The same event -> state discipline holds: no clock, no frame loop. Every
// pointermove publishes synchronously, so a host writing a transform sees the
// frame the finger produced, not the frame after it.
//
// Three decisions that are not obvious:
//
// 1. The baseline belongs to a *pairing*, not to a pointer session. When the
//    count drops below two and later returns, scale/rotation/pan re-baseline
//    from the new pair — a pinch that lifted one finger and pinched again is a
//    new gesture, not a continuation measured against fingers that are gone.
//    Rejected alternative: one baseline per "all pointers up" session, which
//    makes the second pinch jump relative to a configuration nobody is touching.
// 2. An event with no pointerId is treated as ending or moving *everything*
//    tracked — the same compromise gesture.ts makes for presses, for the same
//    reason: a synthetic event is the only thing that reports none, and
//    refusing it leaves pointers stuck down forever.
// 3. `center` stays live while the gesture is inactive: with one finger still
//    down after its partner lifts, the midpoint is that finger — a host can
//    keep panning a map with the remainder instead of the value freezing at the
//    last two-finger position. distance/scale/rotation/pan report their neutral
//    values (0, 1, 0, 0) whenever fewer than two pointers remain, because those
//    numbers are only defined for a pair.
//
// Rotation is reported in degrees, normalized to (-180, 180], measured as the
// shortest arc from the baseline angle. Scale is distance / baseline distance,
// so 1 is "unchanged" — a host multiplies, it never adds. Pan is the baseline
// center's displacement in client coordinates.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/** What createPinchGesture needs. */
export interface PinchGestureOptions {
  /**
   * The element to attach during creation: the same thing as calling attach()
   * first. Every pointer in a gesture must *start* on this element — a finger
   * that lands elsewhere is tracking something else, and letting it join would
   * measure a pinch across two unrelated surfaces.
   */
  readonly element?: Element;
}

/** A point in client (viewport) coordinates. */
export interface PinchPoint {
  readonly x: number;
  readonly y: number;
}

/** The pinch measurement as one object, so a host can compare two reads by reference. */
export interface PinchSnapshot {
  /** True while two or more pointers are down on the element. */
  readonly active: boolean;
  /** How many pointers are currently down on the element, gesture or not. */
  readonly pointerCount: number;
  /** Midpoint of the tracked pointers; with one pointer it is that pointer. */
  readonly center: PinchPoint;
  /** Distance between the two farthest-tracked pointers; 0 with fewer than two. */
  readonly distance: number;
  /** distance / baseline distance; 1 while inactive. Multiply, don't add. */
  readonly scale: number;
  /** Shortest-arc rotation from the baseline angle, in degrees; 0 while inactive. */
  readonly rotation: number;
  /** Center displacement since the baseline was taken, in client px. */
  readonly pan: PinchPoint;
}

/** Pinch/resize measurements for one element at a time, as an intent source. */
export interface PinchGesture {
  /** The current measurement. Replaced only when a number actually changed. */
  readonly state: PinchSnapshot;
  /** Convenience read of `state.active`. */
  readonly active: boolean;
  /** Binds an element. Idempotent per element, like GestureState.attach. */
  attach(element: Element): () => void;
  /** Fires with the new snapshot only when a measured value actually changed. */
  onChange(listener: (state: PinchSnapshot, event?: Event) => void): () => void;
  /** Removes every listener and forgets every pointer. Fires no notification. */
  dispose(): void;
}

/** The pointer fields a pinch reads. Structural, not PointerEvent — jsdom 26 has none. */
interface PointerFields {
  readonly pointerId?: number;
  readonly clientX?: number;
  readonly clientY?: number;
}

interface TrackedPointer {
  x: number;
  y: number;
}

/** The pair's reference frame, captured when the second pointer lands. */
interface Baseline {
  readonly distance: number;
  readonly angle: number;
  readonly center: PinchPoint;
}

const NEUTRAL: PinchSnapshot = Object.freeze({
  active: false,
  pointerCount: 0,
  center: Object.freeze({ x: 0, y: 0 }),
  distance: 0,
  scale: 1,
  rotation: 0,
  pan: Object.freeze({ x: 0, y: 0 }),
});

const noop = (): void => {};

function pointerFields(event: Event): PointerFields {
  return event as Event & PointerFields;
}

function coord(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Angle of the vector between two points, radians. */
function angleBetween(a: TrackedPointer, b: TrackedPointer): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

/** The two tracked pointers with the greatest separation — the pinch's span. */
function extremes(pointers: Map<number, TrackedPointer>): [TrackedPointer, TrackedPointer] | null {
  if (pointers.size < 2) return null;
  let best: [TrackedPointer, TrackedPointer] | null = null;
  let bestDistance = -1;
  const all = [...pointers.values()];
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const a = all[i] as TrackedPointer;
      const b = all[j] as TrackedPointer;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d > bestDistance) {
        bestDistance = d;
        best = [a, b];
      }
    }
  }
  return best;
}

/** Shortest-arc difference between two angles, normalized to (-PI, PI]. */
function angleDelta(from: number, to: number): number {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta <= -Math.PI) delta += Math.PI * 2;
  return delta;
}

function samePoint(a: PinchPoint, b: PinchPoint): boolean {
  return a.x === b.x && a.y === b.y;
}

/** Creates pinch/resize measurement state for one element at a time. */
export function createPinchGesture(options: PinchGestureOptions = {}): PinchGesture {
  let snapshot: PinchSnapshot = NEUTRAL;
  const listeners = new Set<(state: PinchSnapshot, event?: Event) => void>();

  /** The attachment in force. */
  let binding: { element: Element; document: Document; detach: () => void } | null = null;
  /** Live pointers, keyed by pointerId. */
  const pointers = new Map<number, TrackedPointer>();
  /** Fallback key for events that carry no pointerId — see decision 2 above. */
  let anonymousId = -1;
  /** The pair's reference frame, or null while fewer than two pointers are down. */
  let baseline: Baseline | null = null;
  /** Whether document move/up/cancel listeners are bound (only while pointers are down). */
  let documentBound = false;
  let doc: Document | null = null;
  let disposed = false;

  const measure = (): PinchSnapshot => {
    const count = pointers.size;
    const span = extremes(pointers);
    // Centroid of everything tracked: with two pointers it equals the midpoint
    // the baseline was taken from; with one it keeps the center live.
    let cx = 0;
    let cy = 0;
    for (const p of pointers.values()) {
      cx += p.x;
      cy += p.y;
    }
    const center: PinchPoint = count === 0 ? { x: 0, y: 0 } : { x: cx / count, y: cy / count };

    if (span === null || baseline === null) {
      return Object.freeze({
        active: false,
        pointerCount: count,
        center: Object.freeze(center),
        distance: 0,
        scale: 1,
        rotation: 0,
        pan: Object.freeze({ x: 0, y: 0 }),
      });
    }
    const [a, b] = span;
    const distance = Math.hypot(b.x - a.x, b.y - a.y);
    const angle = angleBetween(a, b);
    return Object.freeze({
      active: true,
      pointerCount: count,
      center: Object.freeze(center),
      distance,
      scale: baseline.distance === 0 ? 1 : distance / baseline.distance,
      rotation: (angleDelta(baseline.angle, angle) * 180) / Math.PI,
      pan: Object.freeze({ x: center.x - baseline.center.x, y: center.y - baseline.center.y }),
    });
  };

  const publish = (event?: Event): void => {
    const next = measure();
    const prev = snapshot;
    if (
      next.active === prev.active &&
      next.pointerCount === prev.pointerCount &&
      next.distance === prev.distance &&
      next.scale === prev.scale &&
      next.rotation === prev.rotation &&
      samePoint(next.center, prev.center) &&
      samePoint(next.pan, prev.pan)
    ) {
      return;
    }
    snapshot = next;
    for (const listener of [...listeners]) listener(next, event);
  };

  const unbindDocument = (): void => {
    if (!documentBound || doc === null) return;
    documentBound = false;
    doc.removeEventListener("pointermove", onDocumentPointerMove, true);
    doc.removeEventListener("pointerup", onDocumentPointerEnd, true);
    doc.removeEventListener("pointercancel", onDocumentPointerEnd, true);
  };

  const bindDocument = (): void => {
    if (documentBound || doc === null) return;
    documentBound = true;
    doc.addEventListener("pointermove", onDocumentPointerMove, true);
    doc.addEventListener("pointerup", onDocumentPointerEnd, true);
    doc.addEventListener("pointercancel", onDocumentPointerEnd, true);
  };

  const syncBaseline = (): void => {
    if (pointers.size >= 2) {
      if (baseline === null) {
        const span = extremes(pointers);
        if (span !== null) {
          const [a, b] = span;
          baseline = {
            distance: Math.hypot(b.x - a.x, b.y - a.y),
            angle: angleBetween(a, b),
            center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          };
        }
      }
      return;
    }
    baseline = null;
  };

  const keyFor = (event: Event): number => {
    const id = pointerFields(event).pointerId;
    if (id !== undefined) return id;
    // No id: mint one for this down so the pointer can still be tracked and
    // ended. An id-less *move/up* never reaches here — it addresses everything.
    anonymousId -= 1;
    return anonymousId;
  };

  const onPointerDown = (event: Event): void => {
    if (binding === null || disposed) return;
    const fields = pointerFields(event);
    const x = coord(fields.clientX);
    const y = coord(fields.clientY);
    const key = keyFor(event);
    pointers.set(key, { x, y });
    doc = binding.document;
    bindDocument();
    syncBaseline();
    publish(event);
  };

  const onDocumentPointerMove = (event: Event): void => {
    const fields = pointerFields(event);
    const id = fields.pointerId;
    if (id === undefined) {
      // No id: move everything by the event's delta is unknowable, so treat it
      // as a no-op rather than teleporting every pointer to one coordinate.
      return;
    }
    const tracked = pointers.get(id);
    if (tracked === undefined) return;
    tracked.x = coord(fields.clientX);
    tracked.y = coord(fields.clientY);
    publish(event);
  };

  const onDocumentPointerEnd = (event: Event): void => {
    const id = pointerFields(event).pointerId;
    if (id === undefined) {
      // The gesture.ts compromise: an id-less end belongs to everything.
      pointers.clear();
    } else {
      pointers.delete(id);
    }
    if (pointers.size === 0) {
      unbindDocument();
      doc = null;
    }
    syncBaseline();
    publish(event);
  };

  const attach = (element: Element): (() => void) => {
    if (disposed) return noop;
    while (binding !== null) {
      const current = binding;
      if (current.element === element) return current.detach;
      current.detach();
    }

    const ownerDocument = element.ownerDocument;
    let live = true;

    const detach = (): void => {
      if (!live) return;
      live = false;
      element.removeEventListener("pointerdown", onPointerDown);
      unbindDocument();
      doc = null;
      pointers.clear();
      baseline = null;
      binding = null;
      publish();
    };

    element.addEventListener("pointerdown", onPointerDown);
    binding = { element, document: ownerDocument, detach };
    return detach;
  };

  // Attach during creation when an element was supplied — the same contract
  // GestureStateOptions.element gives, so a host building inside render needs
  // no attach window.
  if (options.element !== undefined) {
    attach(options.element);
  }

  return {
    get state() {
      return snapshot;
    },
    get active() {
      return snapshot.active;
    },
    attach,
    onChange(listener: (state: PinchSnapshot) => void): () => void {
      if (disposed) return noop;
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      // Listeners leave first: detach publishes the reset, and a disposed host
      // must not hear it — the same "fires no notification" contract
      // GestureState.dispose keeps.
      listeners.clear();
      binding?.detach();
      binding = null;
      snapshot = NEUTRAL;
    },
  };
}
