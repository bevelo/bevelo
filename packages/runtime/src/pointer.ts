// The DOM half of every pointer sensor: one press, its moves, its release — with
// pointer capture, coalesced samples and the primary-button guard applied once
// instead of once per component. Velocity (`createVelocityTracker`) and racing
// activations (`raceActivation`) are separate imports, so a sensor that needs
// neither ships neither.
//
// @stable — follows semver.

import type {
  ActivationGate,
  ActivationOptions,
  ActivationRun,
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
  /** Last sample. */
  lastX: number;
  lastY: number;
  lastT: number;
  /** Last emitted sample: the base for `dx`/`dy`, seeded at activation. */
  emitX: number;
  emitY: number;
  /** True between activate and release/cancel. */
  active: boolean;
  /** The activation this press resolved at pointerdown, running until it activates or the press ends. */
  run: ActivationRun | null;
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

  const base = (current: Press): SignalBase => ({ id: current.pointerId, x: current.lastX, y: current.lastY, t: current.lastT });

  const endPress = (): void => {
    const current = press;
    if (current === null) return;
    press = null;
    current.run?.stop();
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
    current.run?.stop();
    // The activation sample seeds `dx`/`dy`. Rejected alternative: seeding at the
    // press, which would make the first move report the whole activation travel a
    // second time on top of the drag offset the host already applied.
    current.emitX = current.lastX;
    current.emitY = current.lastY;
    capture(current);
    emit({ phase: "activate", ...base(current) });
  };

  const sample = (current: Press, next: PointerSample): void => {
    current.lastX = next.clientX;
    current.lastY = next.clientY;
    current.lastT = readTime(next, current.window);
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
        current.run?.move(Math.hypot(current.lastX - current.startX, current.lastY - current.startY));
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
    // the last real position, so it is sampled before the release.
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
   * The activation one press runs under, resolved at pointerdown. A resolver is
   * called with the pointerdown event, so touch can get the long-press contract
   * while a mouse keeps the distance one — the split dnd-kit makes between its
   * PointerSensor activators. `null` refuses the press (a target-based refusal); a
   * refused press is not claimed, so an inner attachment the same pointerdown reaches
   * later in the capture phase (a handle inside its item) can still take it.
   */
  const resolveGate = (event: PointerEvent): ActivationGate | null => {
    const resolved = typeof activationOption === "function" ? activationOption(event) : activationOption;
    if (resolved === null) return null;
    return resolved !== undefined && "start" in resolved ? resolved : constraint(resolved ?? {});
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
    const gate = resolveGate(event);
    if (gate === null) return;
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
      active: false,
      run: null,
    };
    press = started;
    listen(started, true);
    // The ambient timers, resolved when the press starts rather than captured at
    // creation, so a test that installs fake timers after building the tracker still
    // controls the delay.
    started.run = gate.start(
      () => {
        if (press === started) activate(started);
      },
      () => {
        if (press === started) cancel("tolerance");
      },
      view ?? globalThis,
    );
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

/**
 * One constraint as a gate. The 2 px default exists so an ordinary press can become a
 * drag. Asking for a delay is asking for a different activation, so the distance default
 * steps aside and the delay is the only route. Rejected alternative: keeping 2 px next to
 * a 250 ms delay, where the first 2 px of finger jitter turns a long-press into an
 * instant drag. An explicit `distance` always combines. Tolerance is the delay's own
 * guard: it applies only while the delay is pending, and a breach rules the constraint out.
 */
function constraint({ distance, delayMs, tolerance = Number.POSITIVE_INFINITY }: ActivationOptions): ActivationGate {
  return {
    start(activate, cancel, timers) {
      let reach = distance ?? (delayMs === undefined ? DEFAULT_DISTANCE : Number.POSITIVE_INFINITY);
      let timer = delayMs === undefined ? undefined : timers.setTimeout(activate, delayMs);
      const stop = (): void => {
        timers.clearTimeout(timer);
        timer = undefined;
      };
      return {
        move(travelled) {
          if (travelled >= reach) {
            activate();
          } else if (timer !== undefined && travelled > tolerance) {
            stop();
            reach = Number.POSITIVE_INFINITY;
            cancel();
          }
        },
        stop,
      };
    },
  };
}

/**
 * Several constraints racing on one press, the dnd-kit shape of stacked pointer sensors:
 * the first one satisfied activates, a tolerance breach rules out only its own
 * constraint, and the press cancels with "tolerance" once every one is ruled out.
 */
export function raceActivation(list: readonly ActivationOptions[]): ActivationGate {
  return {
    start(activate, cancel, timers) {
      let live = list.length;
      const runs = list.map((options) =>
        constraint(options).start(
          activate,
          () => {
            live -= 1;
            if (live === 0) cancel();
          },
          timers,
        ),
      );
      return {
        move(travelled) {
          for (const run of runs) run.move(travelled);
        },
        stop() {
          for (const run of runs) run.stop();
        },
      };
    },
  };
}

export type { PointerTracker, PointerTrackerOptions };
