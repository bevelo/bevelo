// The DOM half of every pointer sensor: one press, its moves, its release — with
// pointer capture, coalesced samples, velocity, and the primary-button guard
// applied once instead of once per component.
//
// @stable — follows semver.

import type {
  ActivationOptions,
  CancelReason,
  PointerSignal,
  PointerTracker,
  PointerTrackerOptions,
  SignalBase,
} from "./types";

/** What a press activates at when the caller passes no activation options at all. */
const DEFAULT_DISTANCE = 2;

/** The subset of a pointer event the tracker reads; a coalesced sample has it too. */
interface PointerSample {
  readonly clientX: number;
  readonly clientY: number;
  readonly timeStamp: number;
}

/** One element watched by `attach`, with the listener that starts its presses. */
interface Attachment {
  readonly node: Element;
  readonly activator: Element;
  /**
   * Typed as `EventListener`, not `(event: PointerEvent) => void`: `Element`'s own
   * event map only lists fullscreen events (pointer events live on
   * `GlobalEventHandlers`), so its typed overload rejects "pointerdown". The cast
   * at the one place the handler is built is where we state the real event type.
   */
  readonly listener: EventListener;
}

/** One activation constraint as the press runs it: resolved numbers plus its own delay timer. */
interface ActivationCandidate {
  readonly distance: number;
  readonly delayMs: number | undefined;
  readonly tolerance: number | undefined;
  timer: ReturnType<typeof setTimeout> | number | undefined;
  /** True once tolerance ruled this candidate out; the others keep racing. */
  dead: boolean;
}

/** The one press in flight. A second pointer never gets this far. */
interface Press {
  readonly attachment: Attachment;
  readonly document: Document;
  readonly window: Window | null;
  readonly pointerId: number;
  /**
   * The button or contact that started the press. A mouse reports 0 for the
   * primary button, but a right/middle/side click or a pen barrel fires its own
   * pointerdown and pointerup on the same pointer while the drag is held — only
   * this button's release may end the press, or the drag drops mid-gesture.
   */
  readonly button: number;
  readonly startX: number;
  readonly startY: number;
  /** Last accepted sample: the base for velocity. */
  lastX: number;
  lastY: number;
  lastT: number;
  /** Last emitted sample: the base for `dx`/`dy`, seeded at activation. */
  emitX: number;
  emitY: number;
  /** Velocity of the last sample that moved, in px/ms: a flick ends with a still finger. */
  movedVx: number;
  movedVy: number;
  /** When the last movement happened, for the stillness decay below. */
  movedAt: number;
  /** True between activate and release/cancel. */
  active: boolean;
  /**
   * The constraints this press resolved at pointerdown, racing: the first one
   * satisfied activates, and one tolerance breach rules out only its own
   * candidate. An empty list is a press that can never activate.
   */
  readonly candidates: readonly ActivationCandidate[];
}

const noop = (): void => {};

/** Creates a tracker that emits press/activate/move/release/cancel signals. */
export function createPointerTracker(options: PointerTrackerOptions): PointerTracker {
  const activationOption = options.activation;
  const explicitDocument = options.document;
  const attachments = new Set<Attachment>();
  let press: Press | null = null;
  let disposed = false;

  const emit = (signal: PointerSignal): void => {
    options.onSignal(signal);
  };

  /**
   * How still a pointer has to be before its velocity reads as zero, in ms.
   *
   * The bug this exists for: a flick is "move fast, then lift", and the lift is a sample with
   * no movement, so the velocity computed from the last two samples is exactly 0 — the throw
   * gets no momentum at all, in every host, from the most ordinary gesture there is. The fix
   * keeps the last movement's velocity and decays it over this window, which is what a gesture
   * library has to do; the number is the point where a held-still finger should read as a stop.
   * Rejected alternative: report the raw last-sample velocity and let every host decay it,
   * which is the same arithmetic written once per host and forgotten in most of them.
   */
  const STILLNESS_MS = 60;

  /** The signal fields; the velocity is the last movement's, faded out while the pointer rests. */
  const base = (current: Press): SignalBase => {
    const idle = current.lastT - current.movedAt;
    const factor = current.movedAt === 0 || idle >= STILLNESS_MS ? 0 : 1 - idle / STILLNESS_MS;
    return {
      id: current.pointerId,
      x: current.lastX,
      y: current.lastY,
      t: current.lastT,
      vx: factor && current.movedVx * factor,
      vy: factor && current.movedVy * factor,
    };
  };

  /** Stops one candidate's delay timer, on the window its press started in. */
  const stopTimer = (current: Press, candidate: ActivationCandidate): void => {
    if (candidate.timer === undefined) return;
    (current.window ?? globalThis).clearTimeout(candidate.timer as number);
    candidate.timer = undefined;
  };

  const clearCandidateTimers = (current: Press): void => {
    for (const candidate of current.candidates) stopTimer(current, candidate);
  };

  const endPress = (): void => {
    const current = press;
    if (current === null) return;
    press = null;
    clearCandidateTimers(current);
    capture(current, false);
    listen(current, false);
  };

  const cancel = (reason: CancelReason): void => {
    const current = press;
    if (current === null) return;
    // Teardown before notifying: a consumer may start another press from its
    // cancel handler, and it must find a free tracker, not a half-dead one.
    endPress();
    emit({ phase: "cancel", reason, ...base(current) });
  };

  const activate = (current: Press): void => {
    if (current.active) return;
    current.active = true;
    clearCandidateTimers(current);
    // The activation sample seeds `dx`/`dy`. Rejected alternative: seeding at the
    // press, which would make the first move report the whole activation travel a
    // second time on top of the drag offset the host already applied.
    current.emitX = current.lastX;
    current.emitY = current.lastY;
    capture(current);
    emit({ phase: "activate", ...base(current) });
  };

  const sample = (current: Press, next: PointerSample): void => {
    const t = readTime(next, current.window);
    const dt = t - current.lastT;
    // Velocity in CSS px per millisecond from the two most recent samples, kept only for a
    // sample that moved: the release sample has no movement of its own, so the value a throw
    // needs is the last one that did. Skipped when the samples share a timestamp, where the
    // division would be Infinity, not "fast". Rejected alternative: `event.movementX` — it is
    // 0 in jsdom and not available on coalesced samples in every engine.
    if (dt > 0 && (next.clientX !== current.lastX || next.clientY !== current.lastY)) {
      current.movedVx = (next.clientX - current.lastX) / dt;
      current.movedVy = (next.clientY - current.lastY) / dt;
      current.movedAt = t;
    }
    current.lastX = next.clientX;
    current.lastY = next.clientY;
    current.lastT = t;
  };

  const onPointerMove = (event: PointerEvent): void => {
    const current = press;
    if (current === null || event.pointerId !== current.pointerId) return;
    for (const next of samplesOf(event)) {
      // The press can end inside this loop: a tolerance cancel, or a consumer that
      // disposes from a signal. Every later sample of the batch belongs to nothing.
      if (press !== current) return;
      sample(current, next);
      if (!current.active) {
        const travelled = Math.hypot(
          current.lastX - current.startX,
          current.lastY - current.startY,
        );
        // Distance first across every live candidate: a press that has travelled
        // far enough for any of them is a drag. Tolerance is each delay candidate's
        // own guard — "while waiting for the delay" is literal, so it only applies
        // while that candidate's timer is still pending, and a breach rules out that
        // candidate alone, not the press (the dnd-kit shape of stacked sensors,
        // where one sensor's failed delay leaves the others racing).
        // One pass: a candidate ruled out here before a later one activates changes
        // nothing, since activation clears every timer anyway.
        let anyLive = false;
        for (const candidate of current.candidates) {
          if (candidate.dead) continue;
          if (travelled >= candidate.distance) {
            activate(current);
            break;
          }
          if (candidate.timer !== undefined && travelled > (candidate.tolerance ?? Infinity)) {
            candidate.dead = true;
            stopTimer(current, candidate);
          } else {
            anyLive = true;
          }
        }
        if (current.active) continue;
        // Every candidate ruled out means the press can never activate; the reason
        // is still "tolerance", the same abandonment the single-spec press reports.
        if (!anyLive && current.candidates.length > 0) cancel("tolerance");
        continue;
      }
      const dx = current.lastX - current.emitX;
      const dy = current.lastY - current.emitY;
      current.emitX = current.lastX;
      current.emitY = current.lastY;
      emit({ phase: "move", dx, dy, ...base(current) });
    }
  };

  const onPointerUp = (event: PointerEvent): void => {
    const current = press;
    if (current === null || event.pointerId !== current.pointerId) return;
    // Only the button that started the press releases it. The up event carries
    // the last real position, so it is sampled before the release: a flick's
    // final velocity is the one the momentum policy needs.
    if (event.button !== current.button) return;
    sample(current, event);
    endPress();
    emit({ phase: "release", ...base(current) });
  };

  const onPointerCancel = (event: PointerEvent): void => {
    const current = press;
    // Scoped to the press's pointer like every other pointer event: a second
    // finger's cancel (its scroll was taken over, its contact lifted) must not
    // end the drag the first pointer owns.
    if (current === null || event.pointerId !== current.pointerId) return;
    cancel("native");
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") cancel("escape");
  };

  const onContextMenu = (event: Event): void => {
    const current = press;
    if (current === null) return;
    // contextmenu is a PointerEvent in Chromium and a MouseEvent elsewhere; only
    // a menu the press's own pointer asked for may cancel the drag.
    const id = (event as PointerEvent).pointerId;
    if (typeof id === "number" && id !== current.pointerId) return;
    cancel("contextmenu");
  };

  const onVisibilityChange = (): void => {
    const current = press;
    if (current === null) return;
    if (current.document.visibilityState === "hidden") cancel("hidden");
  };

  const onResize = (): void => {
    cancel("resize");
  };

  /**
   * Capture phase on the *document*: the activator is not under the pointer for the whole
   * drag (the pointer leaves it, or the item is re-parented), and a descendant that stops
   * propagation must not blind the sensor. Rejected alternative: listening on the node,
   * which loses every move outside the element's box. The capture flag is harmless on
   * `visibilitychange` and the window's `resize`, so one table covers all of them.
   */
  const listen = (current: Press, on: boolean): void => {
    const method = on ? "addEventListener" : "removeEventListener";
    const listeners: readonly (readonly [string, (event: never) => void])[] = [
      ["pointermove", onPointerMove],
      ["pointerup", onPointerUp],
      ["pointercancel", onPointerCancel],
      ["keydown", onKeyDown],
      ["contextmenu", onContextMenu],
      ["visibilitychange", onVisibilityChange],
    ];
    for (const [type, listener] of listeners) current.document[method](type, listener as EventListener, true);
    current.window?.[method]("resize", onResize, true);
  };

  /**
   * The activation constraints one press runs under, resolved at pointerdown.
   *
   * The 2 px default exists so an ordinary press can become a drag. Asking for a
   * delay is asking for a different activation, so the distance default steps
   * aside and the delay is the only route (the contract says "2px when no delay is
   * given, and 'not by distance' when one is"). Rejected alternative: keeping 2 px
   * next to a 250 ms delay, where the first 2 px of finger jitter turns a
   * long-press into an instant drag. An explicit `distance` always combines.
   *
   * A resolver is called with the pointerdown event, so touch can get the
   * long-press contract while a mouse keeps the distance one — the split dnd-kit
   * makes between its PointerSensor activators. It may also answer a LIST of
   * constraints (several sensors racing) or `null` (this attachment refuses the
   * press, which is how a target-based refusal is expressed). A refused press is
   * not claimed, so an inner attachment the same pointerdown reaches later in the
   * capture phase (a handle inside its item) can still take it.
   */
  const resolveCandidates = (event: PointerEvent): ActivationCandidate[] => {
    const resolved =
      typeof activationOption === "function" ? activationOption(event) : activationOption;
    if (resolved === null) return [];
    const list: readonly ActivationOptions[] = Array.isArray(resolved)
      ? resolved
      : resolved === undefined
        ? [{}]
        : [resolved];
    return list.map((options) => ({
      distance: options.distance ?? (options.delayMs === undefined ? DEFAULT_DISTANCE : Number.POSITIVE_INFINITY),
      delayMs: options.delayMs,
      tolerance: options.tolerance,
      timer: undefined,
      dead: false,
    }));
  };

  const beginPress = (attachment: Attachment, event: PointerEvent): void => {
    if (disposed || press !== null) return;
    // Only the primary pointer of a sequence starts a drag; a second finger must
    // not steal the one in flight.
    if (event.isPrimary === false) return;
    // Only the primary mouse button. Touch and pen report button 0 on contact, so
    // the guard is scoped to the mouse rather than applied to every pointer.
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const doc = explicitDocument ?? attachment.node.ownerDocument;
    if (doc === null) return;
    const view = doc.defaultView;
    const candidates = resolveCandidates(event);
    if (candidates.length === 0) return;
    const started: Press = {
      attachment,
      document: doc,
      window: view,
      pointerId: event.pointerId,
      button: event.button,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      lastT: readTime(event, view),
      emitX: event.clientX,
      emitY: event.clientY,
      movedVx: 0,
      movedVy: 0,
      movedAt: 0,
      active: false,
      candidates,
    };
    press = started;
    listen(started, true);
    for (const candidate of candidates) {
      if (candidate.delayMs === undefined) continue;
      // The ambient timer, resolved when the press starts rather than captured at
      // creation, so a test that installs fake timers after building the tracker
      // still controls the delay. Each candidate keeps its own: the first delay
      // to elapse wins the press, exactly as the first sensor to satisfy its
      // constraint wins in dnd-kit.
      candidate.timer = (view ?? globalThis).setTimeout(() => {
        if (press !== started || candidate.dead) return;
        candidate.timer = undefined;
        activate(started);
      }, candidate.delayMs);
    }
    // Press last: a consumer that calls `dispose()` from its press handler must
    // find everything already registered, so the teardown undoes it all.
    emit({ phase: "press", ...base(started) });
  };

  const attach = (node: Element, activator?: Element): (() => void) => {
    // A disposed tracker is inert; attaching would install a listener nothing
    // removes. Rejected alternative: throwing here, which turns a React unmount
    // ordering quirk into a crash.
    if (disposed) return noop;
    const target = activator ?? node;
    const attachment: Attachment = {
      node,
      activator: target,
      listener: (event: Event): void => {
        beginPress(attachment, event as PointerEvent);
      },
    };
    attachments.add(attachment);
    // Capture phase, for the same reason the document listeners use it: a nested
    // control that stops propagation must not silently disable the sensor. The
    // consumer still decides from `event.target` whether a nested control wins.
    target.addEventListener("pointerdown", attachment.listener, true);
    return () => {
      if (!attachments.delete(attachment)) return;
      target.removeEventListener("pointerdown", attachment.listener, true);
      // Removing the attachment that owns the press tears the press down too; a
      // press owned by another attachment is left alone.
      if (press !== null && press.attachment === attachment) endPress();
    };
  };

  return {
    attach,
    get active(): boolean {
      return press !== null && press.active;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      // Silent teardown: dispose is not a cancel reason, and a component that is
      // unmounting has nothing left to cancel.
      endPress();
      for (const attachment of attachments) {
        attachment.activator.removeEventListener("pointerdown", attachment.listener, true);
      }
      attachments.clear();
    },
  };

  /**
   * Sets or releases pointer capture on the activator, when the platform can. Capture
   * happens at activation, never at the press: pointer capture retargets the subsequent
   * click to the captured element, so a press that drifts off a button would still click
   * it. The document listeners already cover the pre-activation window.
   */
  function capture(current: Press, on = true): void {
    try {
      current.attachment.activator[on ? "setPointerCapture" : "releasePointerCapture"]?.(current.pointerId);
    } catch {
      // jsdom has no capture, a detached node throws, and a browser may have dropped
      // or released it already. Capture is an optimisation, not a requirement.
    }
  }
}

/**
 * The samples of one pointermove: the coalesced batch when the browser offers one,
 * otherwise the event itself. Rejected alternative: emit only the event, which
 * throws away the intermediate positions a 240 Hz trackpad reports between frames.
 */
function samplesOf(event: PointerEvent): readonly PointerSample[] {
  if (typeof event.getCoalescedEvents !== "function") return [event];
  const coalesced = event.getCoalescedEvents();
  return coalesced.length > 0 ? coalesced : [event];
}

/**
 * The sample time. `event.timeStamp` shares the performance timeline's origin in
 * every current engine, so it can be mixed freely with the fallback; it is 0 for
 * some synthetic events, which is where `performance.now()` steps in.
 */
function readTime(sample: PointerSample, view?: Window | null): number {
  const stamp = sample.timeStamp;
  return stamp > 0 && stamp < Infinity ? stamp : (view?.performance ?? performance).now();
}

export type { PointerTracker, PointerTrackerOptions };
