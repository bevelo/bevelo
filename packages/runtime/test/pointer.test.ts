/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createPointerTracker } from "../src/pointer";
import type { ActivationConstraints, ActivationOptions, ActivationResolver, PointerSignal, PointerTracker } from "../src/types";

interface PointerInit {
  readonly pointerId?: number;
  readonly isPrimary?: boolean;
  readonly pointerType?: string;
  readonly button?: number;
  readonly clientX?: number;
  readonly clientY?: number;
  readonly timeStamp?: number;
  /** Extra samples a coalescing browser would have batched into this event. */
  readonly coalesced?: readonly PointerInit[];
}

/**
 * jsdom 26 has no PointerEvent, so the pointer-only fields are defined on a
 * MouseEvent (button and the coordinates are the mouse's). The tracker reads only
 * those fields, and a real browser needs none of this — the shim stays in the test
 * so the tracker is never written against it.
 */
function pointerEvent(type: string, init: PointerInit = {}): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: init.button ?? 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  define(event, "pointerId", init.pointerId ?? 1);
  define(event, "isPrimary", init.isPrimary ?? true);
  define(event, "pointerType", init.pointerType ?? "mouse");
  // MouseEvent.timeStamp is read at construction; the tracker needs a
  // deterministic clock, so the value is replaced outright.
  define(event, "timeStamp", init.timeStamp ?? 1000);
  const coalesced = init.coalesced;
  if (coalesced !== undefined) {
    define(event, "getCoalescedEvents", (): PointerEvent[] =>
      coalesced.map((sample) => pointerEvent("pointermove", sample)),
    );
  }
  return event as unknown as PointerEvent;
}

function define(event: Event, property: string, value: unknown): void {
  Object.defineProperty(event, property, { configurable: true, value });
}

const down = (init: PointerInit = {}): PointerEvent => pointerEvent("pointerdown", init);
const move = (x: number, y: number, timeStamp: number, init: PointerInit = {}): PointerEvent =>
  pointerEvent("pointermove", { ...init, clientX: x, clientY: y, timeStamp });
const up = (x: number, y: number, timeStamp: number, init: PointerInit = {}): PointerEvent =>
  pointerEvent("pointerup", { ...init, clientX: x, clientY: y, timeStamp });

const mounted: Element[] = [];
const trackers: PointerTracker[] = [];

function mount(): HTMLElement {
  const node = document.createElement("div");
  document.body.appendChild(node);
  mounted.push(node);
  return node;
}

function createTestTracker(activation?: ActivationConstraints | ActivationResolver): {
  readonly tracker: PointerTracker;
  readonly signals: PointerSignal[];
} {
  const signals: PointerSignal[] = [];
  const onSignal = (signal: PointerSignal): void => {
    signals.push(signal);
  };
  const tracker = createPointerTracker(activation === undefined ? { onSignal } : { onSignal, activation });
  trackers.push(tracker);
  return { tracker, signals };
}

/** Phases in emission order, with the cancel reason folded in so a failure reads. */
function phases(signals: readonly PointerSignal[]): string[] {
  return signals.map((signal) => (signal.phase === "cancel" ? `cancel:${signal.reason}` : signal.phase));
}

function moves(signals: readonly PointerSignal[]): Array<{ readonly dx: number; readonly dy: number; readonly vx: number; readonly t: number }> {
  const result: Array<{ readonly dx: number; readonly dy: number; readonly vx: number; readonly t: number }> = [];
  for (const signal of signals) {
    if (signal.phase === "move") result.push({ dx: signal.dx, dy: signal.dy, vx: signal.vx, t: signal.t });
  }
  return result;
}

/** Starts a press, moves past the default 2 px distance and returns the signal log. */
function pressedAndActive(activation?: ActivationOptions): {
  readonly tracker: PointerTracker;
  readonly signals: PointerSignal[];
  readonly node: HTMLElement;
} {
  const node = mount();
  const created = createTestTracker(activation);
  created.tracker.attach(node);
  node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
  document.dispatchEvent(move(4, 0, 1010));
  return { tracker: created.tracker, signals: created.signals, node };
}

const originalVisibility = Object.getOwnPropertyDescriptor(document, "visibilityState");

function setVisibility(value: DocumentVisibilityState): void {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
}

afterEach(() => {
  for (const tracker of trackers.splice(0)) tracker.dispose();
  for (const node of mounted.splice(0)) node.remove();
  if (originalVisibility === undefined) Reflect.deleteProperty(document, "visibilityState");
  else Object.defineProperty(document, "visibilityState", originalVisibility);
  vi.useRealTimers();
});

describe("createPointerTracker", () => {
  it("presses immediately and activates once the press travels two pixels", () => {
    const node = mount();
    const { tracker, signals } = createTestTracker();
    tracker.attach(node);

    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    expect(phases(signals)).toEqual(["press"]);
    expect(tracker.active).toBe(false);

    // 1.9px is short of the documented 2px, and a moving-but-not-yet-dragging
    // pointer emits nothing: move is a drag signal, not a hover signal.
    document.dispatchEvent(move(1.9, 0, 1010));
    expect(phases(signals)).toEqual(["press"]);

    // Exactly 2px is two pixels: "must travel 2px" activates at 2, not at 2.01.
    document.dispatchEvent(move(2, 0, 1020));
    expect(phases(signals)).toEqual(["press", "activate"]);
    expect(tracker.active).toBe(true);
  });

  it("reports dx/dy since the previous move and velocity from the last two samples", () => {
    const node = mount();
    const created = createTestTracker();
    created.tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(3, 0, 1010));
    document.dispatchEvent(move(13, 0, 1020));
    document.dispatchEvent(move(13, -20, 1030));
    // Same timestamp as the previous sample: velocity is 0, not Infinity.
    document.dispatchEvent(move(23, -20, 1030));

    expect(phases(created.signals)).toEqual(["press", "activate", "move", "move", "move"]);
    expect(moves(created.signals)).toEqual([
      { dx: 10, dy: 0, vx: 1, t: 1020 },
      { dx: 0, dy: -20, vx: 0, t: 1030 },
      { dx: 10, dy: 0, vx: 0, t: 1030 },
    ]);
  });

  it("activates a still press when the delay elapses", () => {
    vi.useFakeTimers();
    const node = mount();
    const { tracker, signals } = createTestTracker({ delayMs: 250 });
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));

    vi.advanceTimersByTime(249);
    expect(phases(signals)).toEqual(["press"]);
    vi.advanceTimersByTime(1);
    expect(phases(signals)).toEqual(["press", "activate"]);
    expect(tracker.active).toBe(true);

    document.dispatchEvent(move(0, 6, 1200));
    expect(phases(signals)).toEqual(["press", "activate", "move"]);
  });

  it("keeps a delayed press while it drifts inside tolerance", () => {
    vi.useFakeTimers();
    const node = mount();
    const { tracker, signals } = createTestTracker({ delayMs: 250, tolerance: 8 });
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(0, 5, 1100));
    expect(phases(signals)).toEqual(["press"]);
    vi.advanceTimersByTime(250);
    expect(phases(signals)).toEqual(["press", "activate"]);
    void tracker;
  });

  it("cancels a delayed press that drifts past tolerance, and clears its timer", () => {
    vi.useFakeTimers();
    const node = mount();
    const { tracker, signals } = createTestTracker({ delayMs: 250, tolerance: 8 });
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(0, 12, 1100));

    // The reason is "tolerance": the press was abandoned by the activation
    // options, not by a DOM event (every other reason names one).
    expect(phases(signals)).toEqual(["press", "cancel:tolerance"]);
    expect(tracker.active).toBe(false);
    vi.advanceTimersByTime(500);
    expect(phases(signals)).toEqual(["press", "cancel:tolerance"]);
  });

  it("resolves activation per pointerdown, so touch holds while the mouse drags", () => {
    vi.useFakeTimers();
    const node = mount();
    // The split dnd-kit makes between its PointerSensor activators: a touch
    // contact is a long-press, a mouse is a distance drag. The resolver sees
    // the pointerdown event, which is the only place pointerType is known.
    const { tracker, signals } = createTestTracker((event) =>
      event.pointerType === "touch"
        ? { delayMs: 250, tolerance: 8 }
        : { distance: 4 },
    );
    tracker.attach(node);

    // Touch: no distance activation — 10px of drift inside tolerance stays a
    // press, and the hold alone activates it.
    node.dispatchEvent(down({ pointerId: 1, pointerType: "touch", clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(6, 0, 1100, { pointerId: 1, pointerType: "touch" }));
    expect(phases(signals)).toEqual(["press"]);
    vi.advanceTimersByTime(250);
    expect(phases(signals)).toEqual(["press", "activate"]);
    document.dispatchEvent(up(6, 0, 1400, { pointerId: 1, pointerType: "touch" }));
    expect(phases(signals)).toEqual(["press", "activate", "release"]);

    // Mouse on the same tracker: distance activation, no delay involved.
    node.dispatchEvent(down({ pointerId: 2, pointerType: "mouse", clientX: 0, clientY: 0, timeStamp: 2000 }));
    document.dispatchEvent(move(4, 0, 2010, { pointerId: 2, pointerType: "mouse" }));
    expect(phases(signals)).toEqual(["press", "activate", "release", "press", "activate"]);
  });

  it("races a list of constraints: the first satisfied wins", () => {
    vi.useFakeTimers();
    const node = mount();
    // The dnd-kit shape of two pointer sensors stacked: a distance grab and a
    // long-press hold on the same element. Whichever lands first is the drag.
    const { tracker, signals } = createTestTracker([
      { distance: 6 },
      { delayMs: 250, tolerance: 8 },
    ]);
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));

    // A 4px drift satisfies neither: not far enough for the distance, and the
    // delay's own timer has not elapsed.
    document.dispatchEvent(move(4, 0, 1100));
    expect(phases(signals)).toEqual(["press"]);

    // The hold wins first here: 250ms with the pointer still.
    vi.advanceTimersByTime(250);
    expect(phases(signals)).toEqual(["press", "activate"]);
    document.dispatchEvent(up(4, 0, 1400));

    // A second press goes the other way: 6px of travel beats the pending delay.
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 2000 }));
    document.dispatchEvent(move(6, 0, 2010));
    expect(phases(signals)).toEqual([
      "press", "activate", "release", "press", "activate",
    ]);
    vi.advanceTimersByTime(500);
    expect(tracker.active).toBe(true);
  });

  it("rules out only the tolerance-breached candidate, not the press", () => {
    vi.useFakeTimers();
    const node = mount();
    // The long-press candidate's 5px tolerance dies on an 8px drift, but the
    // 10px distance candidate is still live — the press is not cancelled.
    const { tracker, signals } = createTestTracker([
      { distance: 10 },
      { delayMs: 250, tolerance: 5 },
    ]);
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(8, 0, 1100));
    expect(phases(signals)).toEqual(["press"]);

    // The delay candidate is dead, so its timer firing later must not activate;
    // the distance candidate still can.
    vi.advanceTimersByTime(500);
    expect(phases(signals)).toEqual(["press"]);
    document.dispatchEvent(move(10, 0, 1600));
    expect(phases(signals)).toEqual(["press", "activate"]);
  });

  it("cancels with tolerance only when every candidate is ruled out", () => {
    vi.useFakeTimers();
    const node = mount();
    const { tracker, signals } = createTestTracker([
      { delayMs: 250, tolerance: 5 },
      { delayMs: 400, tolerance: 3 },
    ]);
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(0, 6, 1100));

    // 6px breaches both tolerances: no candidate can still fire, so the press
    // is abandoned with the same reason a single-spec press reports.
    expect(phases(signals)).toEqual(["press", "cancel:tolerance"]);
    vi.advanceTimersByTime(1000);
    expect(phases(signals)).toEqual(["press", "cancel:tolerance"]);
  });

  it("never activates a press the resolver refuses with null", () => {
    const node = mount();
    // The target-based refusal: the event's target decides, and null means this
    // press is not a drag candidate at all, so the attachment does not claim it.
    const { tracker, signals } = createTestTracker((event) =>
      (event.target as Element).tagName === "BUTTON" ? null : { distance: 2 },
    );
    tracker.attach(node);
    const button = document.createElement("button");
    node.appendChild(button);

    button.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(20, 0, 1010));
    document.dispatchEvent(up(20, 0, 1020));
    expect(phases(signals)).toEqual([]);
    expect(tracker.active).toBe(false);

    // The same press on the row body still drags.
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 2000 }));
    document.dispatchEvent(move(4, 0, 2010));
    expect(phases(signals)).toEqual(["press", "activate"]);
  });

  it("lets an inner attachment take a press an outer one refuses", () => {
    const outer = mount();
    const inner = document.createElement("span");
    outer.appendChild(inner);
    // Capture order reaches the outer attachment first; it refuses presses that
    // land on the inner one, which must still be able to claim them.
    const { tracker, signals } = createTestTracker((event) =>
      event.currentTarget === outer ? null : { distance: 2 },
    );
    tracker.attach(outer);
    tracker.attach(inner);

    inner.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(4, 0, 1010));
    expect(phases(signals)).toEqual(["press", "activate"]);
    expect(tracker.active).toBe(true);
    document.dispatchEvent(up(4, 0, 1020));
  });

  it("never activates on an empty constraint list", () => {
    const node = mount();
    const { tracker, signals } = createTestTracker([]);
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(50, 0, 1010));
    document.dispatchEvent(up(50, 0, 1020));
    expect(phases(signals)).toEqual([]);
    expect(tracker.active).toBe(false);
  });

  it("lets a resolver answer a list per pointerdown", () => {
    vi.useFakeTimers();
    const node = mount();
    const { tracker, signals } = createTestTracker((event) =>
      event.pointerType === "touch"
        ? [{ delayMs: 200, tolerance: 6 }]
        : [{ distance: 4 }, { delayMs: 300, tolerance: 6 }],
    );
    tracker.attach(node);

    node.dispatchEvent(down({ pointerId: 1, pointerType: "touch", clientX: 0, clientY: 0, timeStamp: 1000 }));
    // A drift inside tolerance keeps the hold alive; the delay alone activates.
    document.dispatchEvent(move(3, 0, 1050, { pointerId: 1, pointerType: "touch" }));
    expect(phases(signals)).toEqual(["press"]);
    vi.advanceTimersByTime(200);
    expect(phases(signals)).toEqual(["press", "activate"]);
    document.dispatchEvent(up(3, 0, 1300, { pointerId: 1, pointerType: "touch" }));

    // Mouse: the distance candidate wins long before either delay.
    node.dispatchEvent(down({ pointerId: 2, pointerType: "mouse", clientX: 0, clientY: 0, timeStamp: 2000 }));
    document.dispatchEvent(move(4, 0, 2010, { pointerId: 2, pointerType: "mouse" }));
    expect(phases(signals)).toEqual(["press", "activate", "release", "press", "activate"]);
  });

  it("ignores a right button and a non-primary pointer", () => {
    const node = mount();
    const { tracker, signals } = createTestTracker();
    tracker.attach(node);
    node.dispatchEvent(down({ button: 2, pointerType: "mouse" }));
    node.dispatchEvent(down({ isPrimary: false }));
    expect(signals).toEqual([]);
    // A touch contact reports button 0, so the mouse guard must not reject it.
    node.dispatchEvent(down({ pointerType: "touch" }));
    expect(phases(signals)).toEqual(["press"]);
  });

  it("ignores a second pointer while the first is in flight", () => {
    const node = mount();
    const { tracker, signals } = createTestTracker();
    tracker.attach(node);
    node.dispatchEvent(down({ pointerId: 1, clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(4, 0, 1010, { pointerId: 1 }));

    node.dispatchEvent(down({ pointerId: 2, clientX: 40, clientY: 0, timeStamp: 1020 }));
    document.dispatchEvent(move(90, 0, 1030, { pointerId: 2 }));
    expect(phases(signals)).toEqual(["press", "activate"]);

    document.dispatchEvent(move(9, 0, 1040, { pointerId: 1 }));
    expect(phases(signals)).toEqual(["press", "activate", "move"]);
  });

  it("releases with the up position and velocity", () => {
    const node = mount();
    const { tracker, signals } = createTestTracker();
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(10, 0, 1010));
    document.dispatchEvent(move(20, 0, 1020));
    document.dispatchEvent(up(30, 0, 1030));

    expect(phases(signals)).toEqual(["press", "activate", "move", "release"]);
    expect(signals.at(-1)).toMatchObject({ phase: "release", x: 30, y: 0, vx: 1, vy: 0 });
    expect(tracker.active).toBe(false);
  });

  it("ignores a non-primary-button release mid-drag", () => {
    const node = mount();
    const { tracker, signals } = createTestTracker();
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(10, 0, 1010));
    expect(phases(signals)).toEqual(["press", "activate"]);

    // A right/middle/side-button press and release fires pointerup on the same
    // pointer while the drag button is still held. Only the button that started
    // the press may end it — anything else drops the item mid-gesture.
    document.dispatchEvent(up(10, 0, 1020, { button: 2 }));
    document.dispatchEvent(up(10, 0, 1030, { button: 1 }));
    document.dispatchEvent(up(10, 0, 1040, { button: 3 }));
    expect(phases(signals)).toEqual(["press", "activate"]);
    expect(tracker.active).toBe(true);

    document.dispatchEvent(up(20, 0, 1050, { button: 0 }));
    expect(phases(signals)).toEqual(["press", "activate", "release"]);
  });

  it("ignores a foreign pointer's cancel and contextmenu", () => {
    const { tracker, signals } = pressedAndActive();
    // A second finger's pointercancel or long-press contextmenu carries its own
    // pointerId; neither may end the drag the first pointer owns.
    document.dispatchEvent(pointerEvent("pointercancel", { pointerId: 2, timeStamp: 1020 }));
    document.dispatchEvent(pointerEvent("contextmenu", { pointerId: 2, timeStamp: 1030 }));
    expect(phases(signals)).toEqual(["press", "activate"]);
    expect(tracker.active).toBe(true);

    document.dispatchEvent(pointerEvent("pointercancel", { pointerId: 1, timeStamp: 1040 }));
    expect(phases(signals)).toEqual(["press", "activate", "cancel:native"]);
  });

  it("ends a press that never activated with a release, and is never active", () => {
    const node = mount();
    const { tracker, signals } = createTestTracker();
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(up(0, 0, 1010));
    expect(phases(signals)).toEqual(["press", "release"]);
    expect(tracker.active).toBe(false);
  });

  it("cancels on Escape with the escape reason", () => {
    const { tracker, signals } = pressedAndActive();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(phases(signals)).toEqual(["press", "activate", "cancel:escape"]);
    expect(tracker.active).toBe(false);
  });

  it("cancels on pointercancel with the native reason", () => {
    const { tracker, signals } = pressedAndActive();
    document.dispatchEvent(pointerEvent("pointercancel", { clientX: 4, clientY: 0, timeStamp: 1020 }));
    expect(phases(signals)).toEqual(["press", "activate", "cancel:native"]);
    expect(tracker.active).toBe(false);
  });

  it("cancels when the window resizes", () => {
    const { signals } = pressedAndActive();
    window.dispatchEvent(new Event("resize"));
    expect(phases(signals)).toEqual(["press", "activate", "cancel:resize"]);
  });

  it("cancels when the page is hidden", () => {
    const { signals } = pressedAndActive();
    setVisibility("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(phases(signals)).toEqual(["press", "activate", "cancel:hidden"]);
  });

  it("cancels when a context menu opens", () => {
    const { signals } = pressedAndActive();
    document.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    expect(phases(signals)).toEqual(["press", "activate", "cancel:contextmenu"]);
  });

  it("captures the pointer at activation and releases it at the end", () => {
    const node = mount();
    const capture = vi.fn();
    const release = vi.fn();
    Object.defineProperty(node, "setPointerCapture", { configurable: true, value: capture });
    Object.defineProperty(node, "releasePointerCapture", { configurable: true, value: release });
    const { tracker } = createTestTracker();
    tracker.attach(node);
    node.dispatchEvent(down({ pointerId: 7, clientX: 0, clientY: 0, timeStamp: 1000 }));
    expect(capture).not.toHaveBeenCalled();
    document.dispatchEvent(move(4, 0, 1010, { pointerId: 7 }));
    expect(capture).toHaveBeenCalledWith(7);
    document.dispatchEvent(up(4, 0, 1020, { pointerId: 7 }));
    expect(release).toHaveBeenCalledWith(7);
  });

  it("keeps dragging when the element cannot capture the pointer", () => {
    const node = mount();
    Object.defineProperty(node, "setPointerCapture", {
      configurable: true,
      value: (): void => {
        throw new Error("no capture in this engine");
      },
    });
    const { tracker, signals } = createTestTracker();
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(4, 0, 1010));
    expect(phases(signals)).toEqual(["press", "activate"]);
  });

  it("emits one move per coalesced sample", () => {
    const node = mount();
    const { tracker, signals } = createTestTracker();
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(2, 0, 1010));
    expect(phases(signals)).toEqual(["press", "activate"]);

    document.dispatchEvent(
      pointerEvent("pointermove", {
        clientX: 30,
        clientY: 0,
        timeStamp: 1040,
        coalesced: [
          { clientX: 10, clientY: 0, timeStamp: 1020 },
          { clientX: 30, clientY: 0, timeStamp: 1040 },
        ],
      }),
    );

    // The batched positions become their own moves, and the outer event is not
    // emitted a third time: the batch already ends where the event does.
    expect(moves(signals)).toEqual([
      { dx: 8, dy: 0, vx: 0.8, t: 1020 },
      { dx: 20, dy: 0, vx: 1, t: 1040 },
    ]);
  });

  it("starts presses on the activator rather than on the whole node", () => {
    const node = mount();
    const activator = document.createElement("span");
    node.appendChild(activator);
    const { tracker, signals } = createTestTracker();
    tracker.attach(node, activator);

    node.dispatchEvent(down());
    expect(signals).toEqual([]);

    activator.dispatchEvent(down());
    expect(phases(signals)).toEqual(["press"]);
  });

  it("stops every listener on dispose", () => {
    const node = mount();
    const { tracker, signals } = createTestTracker();
    tracker.attach(node);
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1000 }));
    document.dispatchEvent(move(4, 0, 1010));
    expect(phases(signals)).toEqual(["press", "activate"]);

    tracker.dispose();
    expect(tracker.active).toBe(false);
    document.dispatchEvent(move(50, 0, 1020));
    document.dispatchEvent(up(50, 0, 1030));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    window.dispatchEvent(new Event("resize"));
    node.dispatchEvent(down({ clientX: 0, clientY: 0, timeStamp: 1040 }));
    expect(phases(signals)).toEqual(["press", "activate"]);
  });

  it("stops listening when the attach subscription is unsubscribed", () => {
    const node = mount();
    const { tracker, signals } = createTestTracker();
    const unsubscribe = tracker.attach(node);
    unsubscribe();
    node.dispatchEvent(down());
    expect(signals).toEqual([]);
  });

  it("is inert when attached after dispose", () => {
    const node = mount();
    const { tracker, signals } = createTestTracker();
    tracker.dispose();
    const unsubscribe = tracker.attach(node);
    node.dispatchEvent(down());
    expect(signals).toEqual([]);
    expect(() => unsubscribe()).not.toThrow();
  });
});
