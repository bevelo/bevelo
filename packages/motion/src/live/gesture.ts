// Gesture state: hover, press and focus as state, not as values.
//
// The host's intent function reads `gestures.hovered ? raised : rest`; nothing here knows
// what raised or rest are, which policy travels between them, or which element a stage
// writes. That split is why there is no `whileHover`/`whileTap`/`whileFocus` prop family: a prop that names a visual state is a second way to say
// what the intent already says, and two ways to say it is how a component hover-animates
// through the prop and drag-animates through the tracker. Rejected alternative: shipping the
// props, which would have to resolve variants, merge with an animate target and decide
// precedence — a resolver that belongs above this engine, not inside it.
//
// It is event -> state and nothing else. No clock, no frame loop, no requestAnimationFrame:
// a gesture that needed a frame to notice the pointer moved would report the hover one frame
// after the frame that reacted to it, and the stage would then segment from a value that was
// already a frame stale.
//
// Three decisions that are not obvious:
//
// 1. Hover ignores a touch pointer. A finger held on a button is not a hovering mouse, and a
//    tap that leaves its finger down must not read as "hovered" — that is the state a host
//    uses to keep a hover style, so the emulated hover some platforms report for touch would
//    raise the element the tap just lowered.
// 2. A press keeps the element hovered after the pointer drifts out, and that is the
//    difference between a button that stays pressed and one whose style flickers as the
//    finger slides off during a click.
// 3. Press is not a click. There is no click synthesis and no preventDefault of text
//    selection: the state says "a press started here and has not ended", and the host decides
//    what a release means. Rejected alternative: emitting click after a release inside the
//    element, which is a second event source that disagrees with the platform's own click in
//    the cases that matter (a press that drifts out and back, a disabled control, a nested
//    control that already handled the pointer).
//
// Focus is `:focus-visible`, not `:focus`: a ring means "the keyboard is driving", and a
// mouse click focusing a button is not the keyboard driving. Two signals decide it, because
// neither is enough alone: the last input on the document (a key, or a pointer press), and
// the platform's own `:focus-visible` answer when it can give one. The first is the only
// signal that survives a UA which parses the selector by aliasing it to `:focus` — jsdom 26
// does exactly that, so trusting it alone would report a mouse-click focus as focused and the
// distinction could not be tested below a real browser. The second is the only signal that
// knows about autofocus, restored focus and focus moved by a screen reader. So the modality
// gates, and the platform vetoes: `focused = last input was a key && the platform does not
// say otherwise`. Rejected alternative: reading `matches` alone, which reports true for a
// focused element in jsdom whether it was tabbed to or clicked, and makes the one behaviour
// this module exists for unobservable.
//
// @experimental — may change in any minor release.

/** What createGestureState needs. */
export interface GestureStateOptions {
  /**
   * The element to attach during creation: the same thing as calling attach() first, and the
   * shape a host that builds the state inside a render wants. Rejected alternative: making
   * attach mandatory, which leaves a window in which the host holds a state nothing can
   * reach.
   */
  readonly element?: Element;
  /**
   * The CSS `pointer-events` the host gives the element. "auto" (the default) means it is a
   * hit target, so hover and press are observed. "none" declares the opposite: an overlay or
   * decorative layer the pointer passes through, so nothing is wired to the pointer and
   * hovered/pressed stay false forever.
   *
   * A declaration rather than a computed style, for a reason that shows up in real overlays:
   * `pointer-events: none` on a wrapper still lets a pointer entering an *interactive child*
   * fire pointerenter on the wrapper through the ancestor path, so the events look exactly
   * like a genuine hover and only the host can say they are not. Reading
   * getComputedStyle would add a layout read to an event path and would have to be re-read
   * after every style change. Rejected alternative: silently trusting the events, which makes
   * an overlay over a draggable hover both elements at once.
   */
  readonly pointerEvents?: "auto" | "none";
  /**
   * Read live at release time, not cached at attach: when true, a press
   * released anywhere — inside the element or not — still reports a tap.
   * The host mutates the options object; the gesture never copies it.
   */
  globalTapTarget?: boolean;
}

/** The three answers as one object, so a host can compare two reads by reference. */
export interface GestureSnapshot {
  readonly hovered: boolean;
  readonly pressed: boolean;
  readonly focused: boolean;
}

/** Hover, press and focus for one element, as an intent source. */
export interface GestureState {
  /** True while a hover-capable pointer is over the element, or a press that started there is down. */
  readonly hovered: boolean;
  /** True between a pointerdown on the element and its release or cancel. */
  readonly pressed: boolean;
  /** True while the element has focus *and* its ring should show: `:focus-visible`, not `:focus`. */
  readonly focused: boolean;
  /**
   * The current triple. Replaced, and frozen, only when one of the three changed, so
   * `before === after` answers "did anything change" without reading the fields. It is also
   * what a React adapter hands to useSyncExternalStore as its snapshot: a getter that built a
   * fresh object per read would re-render for a change that did not happen.
   */
  readonly state: GestureSnapshot;
  /**
   * Binds an element. Idempotent per element — the same element returns the same detach, so
   * an idempotent ref callback costs nothing — and a *different* element replaces the bound
   * one, because a single hovered flag cannot honestly describe two elements at once.
   */
  attach(element: Element): () => void;
  /** Fires with the new triple only when hovered, pressed or focused actually changed. Returns the unsubscribe. */
  onChange(listener: (state: GestureSnapshot) => void): () => void;
  /**
   * Fires with each gesture occurrence — hoverStart/End, pressStart,
   * panSessionStart, panStart/pan/panEnd, tap, tapCancel, focus, blur.
   * Occurrences, not state: a listener that misses one misses it for good,
   * which is why the state channel exists beside it. Returns the unsubscribe.
   */
  onGesture(listener: (event: GestureEvent) => void): () => void;
  /** Removes every listener, on the element and on the document. Fires no notification. */
  dispose(): void;
}

/** Which input decided the last focus: a key, or a pointer press. */
type Modality = "key" | "pointer";

/**
 * The pointer fields gesture state reads. Structural, not `PointerEvent`: jsdom 26 has no
 * PointerEvent, so its tests dispatch a MouseEvent carrying these fields, and an instanceof
 * test would reject the only event a jsdom test can send. The runtime pointer tracker makes
 * the same compromise for the same reason.
 */
interface PointerFields {
  readonly pointerId?: number;
  readonly pointerType?: string;
  readonly isPrimary?: boolean;
  readonly button?: number;
  readonly clientX?: number;
  readonly clientY?: number;
}

/** The one press in flight. A second pointer never replaces it. */
interface Press {
  /** undefined when the event carried none: a synthetic press still ends. */
  readonly pointerId: number | undefined;
  /**
   * The button or contact that started the press. A right/middle/side click or
   * a pen barrel fires its own pointerup on the same pointer while the press is
   * held; only the press button's release may end it.
   */
  readonly button: number | undefined;
  /**
   * Whether this press counts as hover. A touch press does not: a held finger is not a
   * hovering mouse, and treating it as one lifts the element back to its hover style the
   * press just lowered it from.
   */
  readonly hover: boolean;
  readonly document: Document;
  /** Pan/tap geometry: mutable, because every move updates it. */
  readonly geometry: PressGeometry;
}

/** Shared document modality tracker: one keydown + pointerdown capture pair per Document. */
interface DocumentModality {
  modality: Modality;
  seq: number;
  count: number;
  readonly onKeyDown: () => void;
  readonly onPointerDown: () => void;
}

const documentModalities = new WeakMap<Document, DocumentModality>();

function acquireModality(doc: Document): DocumentModality {
  let tracker = documentModalities.get(doc);
  if (tracker === undefined) {
    const entry: DocumentModality = {
      modality: "key",
      seq: 0,
      count: 0,
      onKeyDown: () => {
        entry.modality = "key";
        entry.seq += 1;
      },
      onPointerDown: () => {
        entry.modality = "pointer";
        entry.seq += 1;
      },
    };
    doc.addEventListener("keydown", entry.onKeyDown, true);
    doc.addEventListener("pointerdown", entry.onPointerDown, true);
    documentModalities.set(doc, entry);
    tracker = entry;
  }
  tracker.count += 1;
  return tracker;
}

function releaseModality(doc: Document, tracker: DocumentModality): void {
  tracker.count -= 1;
  if (tracker.count > 0) return;
  doc.removeEventListener("keydown", tracker.onKeyDown, true);
  doc.removeEventListener("pointerdown", tracker.onPointerDown, true);
  if (documentModalities.get(doc) === tracker) documentModalities.delete(doc);
}

let placeholderEvent: Event | undefined;
function gesturePlaceholderEvent(): Event {
  return (placeholderEvent ??= new Event("gesture"));
}

/** One attachment: the element, its document, its detach, the platform probe, and its modality tracker. */
interface Binding {
  readonly element: Element;
  readonly document: Document;
  readonly detach: () => void;
  /** Whether this element's engine can evaluate `:focus-visible`, probed once at attach. */
  readonly focusVisible: boolean;
  readonly tracker: DocumentModality;
  readonly attachSeq: number;
}

/**
 * The press in flight, with the geometry a pan or tap needs: where it began,
 * where the pointer last was, and whether it has already become a pan.
 */
interface PressGeometry {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  lastTime: number;
  velocityX: number;
  velocityY: number;
  /** True once travel crossed PAN_THRESHOLD_PX: the press is a pan now, never a tap. */
  panning: boolean;
  panStartX: number;
  panStartY: number;
}

/** The all-false triple: the value every gesture state starts at and returns to. */
const EMPTY: GestureSnapshot = Object.freeze({ hovered: false, pressed: false, focused: false });

// ---------------------------------------------------------------------------
// Gesture events: occurrences, not state
// ---------------------------------------------------------------------------

/** Where a gesture event happened, in client coordinates. */
export interface GesturePoint {
  readonly x: number;
  readonly y: number;
}

/**
 * A pan's geometry: offset is travel from the press's pointerdown, delta is
 * travel since the pan started (the deadzone is not part of it), and velocity
 * is the last sampled rate in px per second.
 */
export interface PanGestureInfo {
  readonly point: GesturePoint;
  readonly offset: GesturePoint;
  readonly delta: GesturePoint;
  readonly velocity: GesturePoint;
}

/**
 * One gesture occurrence. State answers "is it hovered"; events answer "it
 * just happened" — a tap completed, a pan crossed its threshold, a hover
 * began. The engine names them after what it observed; a host maps them onto
 * its own callback names.
 */
export type GestureEvent =
  | { readonly type: "hoverStart" | "hoverEnd" | "pressStart" | "panSessionStart" | "tap" | "tapCancel" | "focus" | "blur"; readonly event: Event; readonly point: GesturePoint }
  | { readonly type: "panStart" | "pan" | "panEnd"; readonly event: Event; readonly info: PanGestureInfo };

/** Pixels of travel before a press becomes a pan rather than a tap candidate. */
const PAN_THRESHOLD_PX = 3;

/** The point an event reports; non-pointer events get the element's centre. */
function eventPoint(event: Event, fallback?: Element): GesturePoint {
  const fields = pointerFields(event);
  if (typeof fields.clientX === "number" && typeof fields.clientY === "number") {
    return { x: fields.clientX, y: fields.clientY };
  }
  if (fallback !== undefined) {
    const rect = fallback.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  return { x: 0, y: 0 };
}

const noop = (): void => {};

/** The pointer-relevant fields of any event, by structural read rather than by instanceof. */
function pointerFields(event: Event): PointerFields {
  return event as Event & PointerFields;
}

/** Whether an event came from a touch pointer. A missing type is treated as hover-capable. */
function isTouchPointer(event: Event): boolean {
  return pointerFields(event).pointerType === "touch";
}

/**
 * Whether an ending event belongs to the press in flight.
 *
 * A release from a second finger is not a release of this press, and the pointer id is the
 * only thing that tells them apart. An event with no id is accepted: a synthetic event is the
 * only thing that reports none, and refusing it would leave a press stuck down — worse than
 * ending a press that might have belonged to another pointer.
 */
function endsPress(held: Press, event: Event): boolean {
  const id = pointerFields(event).pointerId;
  return held.pointerId === undefined || id === undefined || id === held.pointerId;
}

/**
 * Whether a pointerup is the release of the press's own button. An auxiliary
 * click's pointerup carries the same pointerId, so the id check alone cannot
 * tell it apart. Undefined on either side is accepted, the same compromise
 * endsPress makes for a synthetic event that reports no fields.
 */
function releasesPress(held: Press, event: Event): boolean {
  if (!endsPress(held, event)) return false;
  const button = pointerFields(event).button;
  return held.button === undefined || button === undefined || button === held.button;
}

/**
 * Whether this element's engine can evaluate `:focus-visible`.
 *
 * Asking matches() and catching the throw is the only portable probe: a pseudo-class is not a
 * declaration, so CSS.supports cannot answer, and a user-agent string is a guess.
 */
function canMatchFocusVisible(element: Element): boolean {
  try {
    element.matches(":focus-visible");
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads the pointerEvents option, rejecting an unknown value.
 *
 * The union is not enforced from plain JavaScript, and accepting an unknown value would pick
 * "auto" silently — installing listeners on an element the host declared decorative.
 */
function resolvePointerEvents(value: string): "auto" | "none" {
  if (value === "auto" || value === "none") return value;
  throw new TypeError('gesture state has an unknown pointerEvents: "' + value + '"');
}

/** Creates hover, press and focus state for one element at a time. */
export function createGestureState(options: GestureStateOptions = {}): GestureState {
  const pointerEvents = resolvePointerEvents(options.pointerEvents ?? "auto");
  /** The published triple: the only object a host sees, and only when it changed. */
  let snapshot: GestureSnapshot = EMPTY;
  const listeners = new Set<(state: GestureSnapshot) => void>();
  const gestureListeners = new Set<(event: GestureEvent) => void>();
  /** The last pointer position any handler saw: hover events have no event of their own. */
  let lastPoint: GesturePoint = { x: 0, y: 0 };
  /** The event behind lastPoint: hoverStart/End are published without one of their own. */
  let lastEvent: Event = gesturePlaceholderEvent();

  /** The attachment in force. Attaching another element tears this one down first. */
  let binding: Binding | null = null;
  /** The press in flight, if one started on the attached element. */
  let press: Press | null = null;
  /** True while a hover-capable pointer is inside the element. A touch pointer never sets it. */
  let over = false;
  /** The published focus-visible answer: state, so it changes only on focus and blur. */
  let focused = false;
  let disposed = false;

  /**
   * Publishes the current triple, allocating and notifying only when it changed.
   *
   * Cheap enough to call from every handler — the comparison is three booleans — which is
   * what keeps the handlers readable: each one mutates one internal flag and publishes,
   * rather than re-deriving the whole triple at every call site.
   */
  const publish = (): void => {
    const held = press;
    const nextPressed = held !== null;
    const nextHovered = over || (held !== null && held.hover);
    if (
      nextHovered === snapshot.hovered &&
      nextPressed === snapshot.pressed &&
      focused === snapshot.focused
    ) {
      return;
    }
    const wasHovered = snapshot.hovered;
    snapshot = Object.freeze({ hovered: nextHovered, pressed: nextPressed, focused });
    // A copy, so a listener that subscribes or unsubscribes during the dispatch cannot change
    // who hears about the change it is being told about. Rejected alternative: iterating the
    // live set, which skips a listener removed mid-dispatch and hands a disposed host a state.
    if (listeners.size === 1) {
      for (const listener of listeners) listener(snapshot);
    } else if (listeners.size > 1) {
      for (const listener of Array.from(listeners)) listener(snapshot);
    }
    // The hovered bit's transitions are gesture events too: a press that keeps an
    // element hovered (or a touch press that never hovered) still crosses the bit.
    if (nextHovered !== wasHovered) {
      emit({ type: nextHovered ? "hoverStart" : "hoverEnd", event: lastEvent, point: lastPoint });
    }
  };

  const emit = (event: GestureEvent): void => {
    if (gestureListeners.size === 1) {
      for (const listener of gestureListeners) listener(event);
    } else if (gestureListeners.size > 1) {
      for (const listener of Array.from(gestureListeners)) listener(event);
    }
  };

  /** The pan's geometry as the event reports it. */
  const panInfo = (held: Press, event: Event): PanGestureInfo => {
    const g = held.geometry;
    const point = eventPoint(event, binding?.element);
    return {
      point,
      offset: { x: point.x - g.startX, y: point.y - g.startY },
      delta: { x: point.x - g.panStartX, y: point.y - g.panStartY },
      velocity: { x: g.velocityX, y: g.velocityY },
    };
  };

  const onPointerEnter = (event: Event): void => {
    // A touch "enter" is not a hover. Ignoring it also keeps a mouse hover that is already
    // true alive when a finger lands on the same element, which is the two-input case on a
    // hybrid laptop.
    if (isTouchPointer(event)) return;
    lastPoint = eventPoint(event);
    lastEvent = event;
    over = true;
    publish();
  };

  const onPointerLeave = (event: Event): void => {
    // Symmetric with enter: a touch leave must not clear a hover a mouse is still holding. A
    // mouse leaving during a press keeps `hovered` true through the press, not through `over`.
    if (isTouchPointer(event)) return;
    lastPoint = eventPoint(event);
    lastEvent = event;
    over = false;
    publish();
  };

  const bindPress = (doc: Document): void => {
    // Capture phase on the document, for the reason runtime/pointer.ts does the same: the
    // release can land on an element outside this one (the press drifted out), and a
    // descendant that stops propagation must not leave the press stuck down. The move
    // listener rides the same window: a pan is only observable while the press lives.
    // Scroll joins them: a scroll that wins the gesture stream is the platform's cancel,
    // and a press that outlives it would report a tap the user never completed.
    doc.addEventListener("pointerup", onDocumentPointerUp, true);
    doc.addEventListener("pointercancel", onDocumentPointerCancel, true);
    doc.addEventListener("pointermove", onDocumentPointerMove, true);
    doc.addEventListener("scroll", onDocumentScroll, true);
    doc.addEventListener("keydown", onPressKeyDown, true);
  };

  /** Ends the press in flight, if any, and unbinds its document listeners. */
  const endPress = (): void => {
    const held = press;
    if (held === null) return;
    press = null;
    held.document.removeEventListener("pointerup", onDocumentPointerUp, true);
    held.document.removeEventListener("pointercancel", onDocumentPointerCancel, true);
    held.document.removeEventListener("pointermove", onDocumentPointerMove, true);
    held.document.removeEventListener("scroll", onDocumentScroll, true);
    held.document.removeEventListener("keydown", onPressKeyDown, true);
  };

  const onPointerDown = (event: Event): void => {
    if (binding === null || press !== null) return;
    const fields = pointerFields(event);
    // Only the primary pointer starts a press: a second finger must not replace the one in
    // flight, and it must not lift a press the first finger is still holding.
    if (fields.isPrimary === false) return;
    // Only the primary mouse button. Touch and pen report button 0 on contact, so the guard is
    // scoped to the mouse rather than applied to every pointer.
    if (fields.pointerType === "mouse" && fields.button !== undefined && fields.button !== 0) return;
    const point = eventPoint(event);
    lastPoint = point;
    const startX = typeof fields.clientX === "number" ? fields.clientX : point.x;
    const startY = typeof fields.clientY === "number" ? fields.clientY : point.y;
    press = {
      pointerId: fields.pointerId,
      button: fields.button,
      hover: fields.pointerType !== "touch",
      document: binding.document,
      geometry: {
        startX,
        startY,
        lastX: startX,
        lastY: startY,
        lastTime: event.timeStamp,
        velocityX: 0,
        velocityY: 0,
        panning: false,
        panStartX: startX,
        panStartY: startY,
      },
    };
    bindPress(binding.document);
    publish();
    // Occurrences after the state: a listener reading snapshot inside the
    // pressStart handler already sees pressed === true.
    emit({ type: "pressStart", event, point });
    emit({ type: "panSessionStart", event, point });
  };

  const onDocumentPointerMove = (event: Event): void => {
    const held = press;
    if (held === null || !endsPress(held, event)) return;
    const fields = pointerFields(event);
    const x = fields.clientX;
    const y = fields.clientY;
    if (typeof x !== "number" || typeof y !== "number") return;
    lastPoint = { x, y };
    lastEvent = event;
    const g = held.geometry;
    const now = event.timeStamp;
    const dt = now - g.lastTime;
    // px per second: the same finite difference useVelocity reports, sampled
    // on pointer events rather than a frame — a pan's velocity is a gesture
    // fact, not an animation fact.
    if (dt > 0) {
      g.velocityX = ((x - g.lastX) / dt) * 1000;
      g.velocityY = ((y - g.lastY) / dt) * 1000;
    }
    g.lastX = x;
    g.lastY = y;
    g.lastTime = now;
    if (!g.panning) {
      const dx = x - g.startX;
      const dy = y - g.startY;
      if (dx * dx + dy * dy < PAN_THRESHOLD_PX * PAN_THRESHOLD_PX) return;
      g.panning = true;
      g.panStartX = x;
      g.panStartY = y;
      emit({ type: "panStart", event, info: panInfo(held, event) });
      // The tap this press might have been is cancelled the moment it becomes
      // a pan.
      emit({ type: "tapCancel", event, point: { x, y } });
      return;
    }
    emit({ type: "pan", event, info: panInfo(held, event) });
  };

  const onDocumentPointerUp = (event: Event): void => {
    const held = press;
    if (held === null || !releasesPress(held, event)) return;
    const g = held.geometry;
    const target = event.target;
    const inside =
      binding !== null && typeof Node !== "undefined" && target instanceof Node
        ? binding.element.contains(target)
        : options.globalTapTarget === true;
    if (g.panning) {
      emit({ type: "panEnd", event, info: panInfo(held, event) });
    } else if (inside || options.globalTapTarget === true) {
      emit({ type: "tap", event, point: eventPoint(event, binding?.element) });
    }
    // A release outside without globalTapTarget reports nothing: the press
    // simply never became a tap, which is the honest answer — there is no
    // "cancel" event for a gesture that never started.
    endPress();
    publish();
  };

  /**
   * A scroll during a press is a cancel: the platform took the gesture stream for
   * scrolling, so the press ends exactly as a pointercancel ends it — panEnd if a
   * pan was live, tapCancel otherwise.
   */
  const onDocumentScroll = (event: Event): void => {
    const held = press;
    if (held === null) return;
    const point = eventPoint(event, binding?.element);
    if (held.geometry.panning) {
      emit({ type: "panEnd", event, info: panInfo(held, event) });
    } else {
      emit({ type: "tapCancel", event, point });
    }
    endPress();
    publish();
  };

  const onDocumentPointerCancel = (event: Event): void => {
    // A cancel is a release that says why: the platform took the pointer away (a scroll
    // gesture won, the window lost the pointer, the element was removed). The state it leaves
    // is the same, because hover and press are booleans; a host that needs the reason reads
    // the event, not this state.
    const held = press;
    if (held === null || !endsPress(held, event)) return;
    const point = eventPoint(event, binding?.element);
    if (held.geometry.panning) {
      emit({ type: "panEnd", event, info: panInfo(held, event) });
    } else {
      emit({ type: "tapCancel", event, point });
    }
    endPress();
    publish();
  };

  const onPressKeyDown = (event: Event): void => {
    if ((event as KeyboardEvent).key !== "Escape") return;
    // Escape is the third way a press can end, because a control that cannot be finished with
    // the pointer must be cancellable from the keyboard. It has no separate state: after it,
    // pressed is false exactly as it is after a release.
    const held = press;
    if (held === null) return;
    const point = eventPoint(event, binding?.element);
    if (held.geometry.panning) {
      emit({ type: "panEnd", event, info: panInfo(held, event) });
    } else {
      emit({ type: "tapCancel", event, point });
    }
    endPress();
    publish();
  };

  /**
   * The platform's answer, when it has one. A UA that cannot evaluate the selector was caught
   * by the probe and this returns true, leaving the modality as the whole answer — the
   * documented fallback. A UA that answers false is allowed to veto a keyboard focus: it is
   * the only signal that knows a programmatic focus should not show a ring.
   */
  const platformFocusVisible = (): boolean => {
    const current = binding;
    if (current === null || !current.focusVisible) return true;
    try {
      return current.element.matches(":focus-visible");
    } catch {
      // The probe succeeded once, so a throw here is a UA that changed its mind; treating it
      // as "no answer" keeps the modality in charge rather than reporting a phantom ring.
      return true;
    }
  };

  const onFocus = (event: Event): void => {
    const activeModality: Modality =
      binding !== null && binding.tracker.seq > binding.attachSeq ? binding.tracker.modality : "key";
    focused = activeModality === "key" && platformFocusVisible();
    publish();
    if (focused) emit({ type: "focus", event, point: eventPoint(event, binding?.element) });
  };

  const onBlur = (event: Event): void => {
    const wasFocused = focused;
    focused = false;
    publish();
    if (wasFocused) emit({ type: "blur", event, point: eventPoint(event, binding?.element) });
  };

  const attach = (element: Element): (() => void) => {
    // A disposed state has nothing left to wire, and a ref cleanup that runs after teardown
    // must not throw inside a renderer's commit. Rejected alternative: throwing, which turns
    // an unmount-ordering quirk into a crash.
    if (disposed) return noop;
    // An idempotent ref callback attaches the same node on every render; the same node must
    // return the same detach and install nothing twice. A different element replaces the bound
    // one — a ref callback receiving a new node is how a host swaps elements, and keeping both
    // would need a rule for which element a single hovered flag describes. Rejected
    // alternative: merging the flags across elements, which reports "hovered" for two elements
    // at once and has no honest answer for focus.
    //
    // A loop rather than an if, because detach() notifies and a listener may attach an element
    // of its own from that notification. The loop lets that attachment be torn down too, so
    // this call always ends with exactly one bound element — its own. An if would install the
    // new listeners over the listener's and leave the listener's element bound to nothing that
    // removes them.
    while (binding !== null) {
      const current = binding;
      if (current.element === element) return current.detach;
      current.detach();
    }

    const doc = element.ownerDocument;
    const tracker = acquireModality(doc);
    const attachSeq = tracker.seq;
    let live = true;

    const detach = (): void => {
      if (!live) return;
      live = false;
      element.removeEventListener("pointerenter", onPointerEnter);
      element.removeEventListener("pointerleave", onPointerLeave);
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("focus", onFocus);
      element.removeEventListener("blur", onBlur);
      releaseModality(doc, tracker);
      // The press's document listeners go through endPress, which is the one place that knows
      // which document they were bound to.
      endPress();
      binding = null;
      over = false;
      focused = false;
      lastEvent = gesturePlaceholderEvent();
      publish();
    };

    if (pointerEvents === "auto") {
      // Bubble phase on the element, not capture: a nested control that stops a pointerdown is
      // saying it handled the press, and the ancestor's press must not override that. The
      // runtime pointer tracker captures instead because a drag sensor must not be disabled by
      // a child; a hover/press state describes the element the event reached.
      element.addEventListener("pointerenter", onPointerEnter);
      element.addEventListener("pointerleave", onPointerLeave);
      element.addEventListener("pointerdown", onPointerDown);
    }
    // Focus and blur are watched even on a pointer-transparent element: keyboard focus does not
    // depend on hit testing, and an overlay that can be focused must still show its ring.
    element.addEventListener("focus", onFocus);
    element.addEventListener("blur", onBlur);

    binding = { element, document: doc, detach, focusVisible: canMatchFocusVisible(element), tracker, attachSeq };
    return detach;
  };

  const gestures: GestureState = {
    get hovered(): boolean {
      return snapshot.hovered;
    },

    get pressed(): boolean {
      return snapshot.pressed;
    },

    get focused(): boolean {
      return snapshot.focused;
    },

    get state(): GestureSnapshot {
      return snapshot;
    },

    attach,

    onChange(listener: (state: GestureSnapshot) => void): () => void {
      if (disposed) return noop;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    onGesture(listener: (event: GestureEvent) => void): () => void {
      if (disposed) return noop;
      gestureListeners.add(listener);
      return () => {
        gestureListeners.delete(listener);
      };
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      // Listeners are dropped before the teardown publishes: a host that is unmounting must
      // not be called back with a state it is in the middle of destroying, which in React is a
      // state update on an unmounted component. The triple itself still resets, so a host that
      // reads it after dispose sees all false rather than the state it had when it left.
      listeners.clear();
      gestureListeners.clear();
      binding?.detach();
      lastEvent = new Event("gesture");
    },
  };

  if (options.element !== undefined) gestures.attach(options.element);
  return gestures;
}
