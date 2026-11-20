/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createGestureState } from "../src/live/gesture";
import type { GestureSnapshot, GestureState, GestureStateOptions } from "../src/live/gesture";

// jsdom 26 has no PointerEvent, so the pointer-only fields are defined on a MouseEvent, the
// way runtime/test/pointer.test.ts and dnd/test/live-controller.test.ts do it: the module reads
// those fields structurally, and a real browser needs none of this. The shim stays in the
// test so the module is never written against it.
//
// Two jsdom facts decide the shape of these tests:
//  - `pointerenter`/`pointerleave` do not bubble, so a test dispatches them on the element,
//    which is where the module listens.
//  - jsdom does not focus on click. A "mouse click" is therefore a pointerdown + pointerup
//    followed by an explicit focus(), which is the only way jsdom can express "the click
//    focused it" — and it is exactly the case the :focus-visible handling must distinguish.

interface PointerInit {
  readonly pointerId?: number;
  readonly pointerType?: string;
  readonly button?: number;
  readonly isPrimary?: boolean;
}

function define(event: Event, property: string, value: unknown): void {
  Object.defineProperty(event, property, { configurable: true, value });
}

function pointerEvent(type: string, init: PointerInit = {}): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: type !== "pointerenter" && type !== "pointerleave",
    cancelable: true,
    button: init.button ?? 0,
  });
  define(event, "pointerId", init.pointerId ?? 1);
  define(event, "pointerType", init.pointerType ?? "mouse");
  define(event, "isPrimary", init.isPrimary ?? true);
  return event as unknown as PointerEvent;
}

function enter(target: EventTarget, init: PointerInit = {}): void {
  target.dispatchEvent(pointerEvent("pointerenter", init));
}

function leave(target: EventTarget, init: PointerInit = {}): void {
  target.dispatchEvent(pointerEvent("pointerleave", init));
}

function down(target: EventTarget, init: PointerInit = {}): void {
  target.dispatchEvent(pointerEvent("pointerdown", init));
}

function up(target: EventTarget, init: PointerInit = {}): void {
  target.dispatchEvent(pointerEvent("pointerup", init));
}

function cancel(target: EventTarget, init: PointerInit = {}): void {
  target.dispatchEvent(pointerEvent("pointercancel", init));
}

function key(target: EventTarget, value: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true }));
}

/** The input a mouse click is, as close as jsdom can express it: press, release, then focus. */
function clickAndFocus(element: HTMLElement): void {
  down(element);
  up(element);
  element.focus();
}

interface Fixture {
  readonly element: HTMLButtonElement;
  readonly gestures: GestureState;
  readonly detach: () => void;
}

function fixture(options: GestureStateOptions = {}): Fixture {
  const element = document.createElement("button");
  document.body.append(element);
  const gestures = createGestureState(options);
  const detach = gestures.attach(element);
  return { element, gestures, detach };
}

/** A button whose matches() throws for :focus-visible: an engine without the selector. */
function withoutFocusVisible(): HTMLButtonElement {
  const element = document.createElement("button");
  Object.defineProperty(element, "matches", {
    configurable: true,
    value: (selector: string): boolean => {
      if (selector === ":focus-visible") throw new SyntaxError("unsupported pseudo-class");
      return false;
    },
  });
  document.body.append(element);
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("createGestureState hover", () => {
  it("reports hovered on pointerenter and clears it on pointerleave", () => {
    const { element, gestures } = fixture();
    expect(gestures.hovered).toBe(false);
    enter(element);
    expect(gestures.hovered).toBe(true);
    leave(element);
    expect(gestures.hovered).toBe(false);
  });

  it("does not report hovered for a touch pointer", () => {
    const { element, gestures } = fixture();
    enter(element, { pointerType: "touch" });
    expect(gestures.hovered).toBe(false);
    leave(element, { pointerType: "touch" });
    expect(gestures.hovered).toBe(false);
  });

  it("keeps a mouse hover while a touch pointer enters and leaves", () => {
    const { element, gestures } = fixture();
    enter(element);
    enter(element, { pointerType: "touch", pointerId: 2 });
    leave(element, { pointerType: "touch", pointerId: 2 });
    expect(gestures.hovered).toBe(true);
  });
});

describe("createGestureState press", () => {
  it("reports pressed from pointerdown until a pointerup on the document", () => {
    const { element, gestures } = fixture();
    down(element);
    expect(gestures.pressed).toBe(true);
    // The release is dispatched on the body: the pointer has left the element, and only the
    // document sees the up.
    up(document.body);
    expect(gestures.pressed).toBe(false);
  });

  it("keeps hovered while a press started inside is down and the pointer leaves", () => {
    const { element, gestures } = fixture();
    enter(element);
    down(element);
    expect(gestures.pressed).toBe(true);
    leave(element);
    // A press that started inside is still the element's press, which is what stops a button
    // flickering back to its rest style as the finger slides off during a click.
    expect(gestures.hovered).toBe(true);
    expect(gestures.pressed).toBe(true);
    up(document.body);
    expect(gestures.pressed).toBe(false);
    expect(gestures.hovered).toBe(false);
  });

  it("ignores an auxiliary button's release during a press", () => {
    const { element, gestures } = fixture();
    down(element, { button: 0 });
    expect(gestures.pressed).toBe(true);
    // A right/middle/side click fires pointerup on the same pointer while the
    // press button is still held; it must not read as the release.
    up(document.body, { button: 2 });
    up(document.body, { button: 1 });
    expect(gestures.pressed).toBe(true);
    up(document.body, { button: 0 });
    expect(gestures.pressed).toBe(false);
  });

  it("ends a press on pointercancel", () => {
    const { element, gestures } = fixture();
    down(element);
    cancel(document);
    expect(gestures.pressed).toBe(false);
  });

  it("cancels a press when Escape is pressed", () => {
    const { element, gestures } = fixture();
    down(element);
    key(document, "Escape");
    expect(gestures.pressed).toBe(false);
  });

  it("ignores a pointerdown that is not the primary pointer", () => {
    const { element, gestures } = fixture();
    down(element, { isPrimary: false });
    expect(gestures.pressed).toBe(false);
  });

  it("keeps the press in flight when a second pointer goes down", () => {
    const { element, gestures } = fixture();
    down(element, { pointerId: 1 });
    down(element, { pointerId: 2 });
    expect(gestures.pressed).toBe(true);
    up(document, { pointerId: 2 });
    expect(gestures.pressed).toBe(true);
    up(document, { pointerId: 1 });
    expect(gestures.pressed).toBe(false);
  });

  it("does not end the press on another pointer's release", () => {
    const { element, gestures } = fixture();
    down(element, { pointerId: 1 });
    up(document, { pointerId: 2 });
    expect(gestures.pressed).toBe(true);
    up(document, { pointerId: 1 });
    expect(gestures.pressed).toBe(false);
  });

  it("ignores a secondary mouse button", () => {
    const { element, gestures } = fixture();
    down(element, { button: 2 });
    expect(gestures.pressed).toBe(false);
  });

  it("reports a touch press as pressed but never as hovered", () => {
    const { element, gestures } = fixture();
    down(element, { pointerType: "touch" });
    expect(gestures.pressed).toBe(true);
    expect(gestures.hovered).toBe(false);
    up(document, { pointerType: "touch" });
    expect(gestures.pressed).toBe(false);
    expect(gestures.hovered).toBe(false);
  });
});

describe("createGestureState focus", () => {
  it("reports focused for a keyboard tab and not for a mouse click", () => {
    const { element, gestures } = fixture();
    key(document, "Tab");
    element.focus();
    expect(document.activeElement).toBe(element);
    expect(gestures.focused).toBe(true);

    element.blur();
    expect(gestures.focused).toBe(false);

    clickAndFocus(element);
    expect(document.activeElement).toBe(element);
    expect(gestures.focused).toBe(false);
  });

  it("treats the page's first focus as keyboard focus, as the browser heuristic does", () => {
    const { element, gestures } = fixture();
    element.focus();
    expect(gestures.focused).toBe(true);
  });

  it("falls back to the last interaction when :focus-visible is unsupported", () => {
    const element = withoutFocusVisible();
    const gestures = createGestureState();
    gestures.attach(element);

    key(document, "Tab");
    element.focus();
    expect(gestures.focused).toBe(true);

    element.blur();
    clickAndFocus(element);
    expect(gestures.focused).toBe(false);
  });

  it("keeps the modality in charge when :focus-visible starts throwing after attach", () => {
    const element = document.createElement("button");
    let calls = 0;
    Object.defineProperty(element, "matches", {
      configurable: true,
      value: (selector: string): boolean => {
        calls += 1;
        // The attach probe answers; every later call throws, like an engine that loses the
        // selector mid-session.
        if (calls > 1) throw new SyntaxError("unsupported pseudo-class");
        return selector === ":focus-visible";
      },
    });
    document.body.append(element);
    const gestures = createGestureState();
    gestures.attach(element);

    key(document, "Tab");
    element.focus();
    expect(gestures.focused).toBe(true);
  });

  it("lets the platform's :focus-visible answer veto a keyboard focus", () => {
    const element = document.createElement("button");
    Object.defineProperty(element, "matches", {
      configurable: true,
      value: (selector: string): boolean => selector !== ":focus-visible",
    });
    document.body.append(element);
    const gestures = createGestureState();
    gestures.attach(element);

    key(document, "Tab");
    element.focus();
    expect(gestures.focused).toBe(false);
  });
});

describe("createGestureState notifications", () => {
  it("fires onChange only when the triple changes, with one object per change", () => {
    const { element, gestures } = fixture();
    const states: GestureSnapshot[] = [];
    gestures.onChange((state) => states.push(state));

    enter(element);
    enter(element);
    expect(states).toHaveLength(1);
    expect(states[0]).toBe(gestures.state);
    expect(Object.isFrozen(gestures.state)).toBe(true);

    const hovered = gestures.state;
    down(element);
    expect(states).toHaveLength(2);
    expect(states[1]).not.toBe(hovered);
    expect(states[1]?.pressed).toBe(true);
  });

  it("stops calling a listener after it unsubscribes", () => {
    const { element, gestures } = fixture();
    const states: GestureSnapshot[] = [];
    const unsubscribe = gestures.onChange((state) => states.push(state));
    enter(element);
    unsubscribe();
    leave(element);
    expect(states).toHaveLength(1);
  });

  it("keeps one state object until something changes", () => {
    const { element, gestures } = fixture();
    const first = gestures.state;
    expect(gestures.state).toBe(first);

    enter(element);
    const hovered = gestures.state;
    expect(hovered).not.toBe(first);
    expect(gestures.state).toBe(hovered);
  });
});

describe("createGestureState teardown", () => {
  it("returns the same detach when the same element is attached twice", () => {
    const element = document.createElement("button");
    document.body.append(element);
    const gestures = createGestureState();
    const first = gestures.attach(element);
    expect(gestures.attach(element)).toBe(first);
  });

  it("moves the listeners when a different element is attached", () => {
    const { element, gestures } = fixture();
    const other = document.createElement("button");
    document.body.append(other);
    gestures.attach(other);

    enter(element);
    expect(gestures.hovered).toBe(false);
    enter(other);
    expect(gestures.hovered).toBe(true);
  });

  it("stops reporting after detach, including on the document", () => {
    const { element, gestures, detach } = fixture();
    enter(element);
    expect(gestures.hovered).toBe(true);

    const states: GestureSnapshot[] = [];
    gestures.onChange((state) => states.push(state));
    detach();
    expect(gestures.hovered).toBe(false);
    expect(states).toHaveLength(1);

    enter(element);
    down(element);
    up(document);
    key(document, "Escape");
    element.focus();
    expect(states).toHaveLength(1);
    expect(gestures.state).toEqual({ hovered: false, pressed: false, focused: false });
  });

  it("is idempotent: a second detach notifies nothing", () => {
    const { gestures, detach } = fixture();
    detach();
    const states: GestureSnapshot[] = [];
    gestures.onChange((state) => states.push(state));
    detach();
    expect(states).toHaveLength(0);
  });

  it("dispose removes every listener and makes a later attach inert", () => {
    const { element, gestures } = fixture();
    enter(element);
    gestures.dispose();
    expect(gestures.state).toEqual({ hovered: false, pressed: false, focused: false });

    const detach = gestures.attach(element);
    expect(typeof detach).toBe("function");
    enter(element);
    down(element);
    expect(gestures.hovered).toBe(false);
    expect(gestures.pressed).toBe(false);

    // A second dispose is a no-op, and a listener subscribed after teardown is never called:
    // both are what makes an unmount path safe to run twice.
    expect(() => gestures.dispose()).not.toThrow();
    const unsubscribe = gestures.onChange(() => {
      throw new Error("a disposed state must not notify");
    });
    expect(typeof unsubscribe).toBe("function");
    unsubscribe();
  });
});

describe("createGestureState options", () => {
  it("attaches the element passed at creation", () => {
    const element = document.createElement("button");
    document.body.append(element);
    const gestures = createGestureState({ element });
    enter(element);
    expect(gestures.hovered).toBe(true);
  });

  it("declares a pointer-transparent element: no hover, no press, focus still tracked", () => {
    const { element, gestures } = fixture({ pointerEvents: "none" });
    enter(element);
    down(element);
    expect(gestures.hovered).toBe(false);
    expect(gestures.pressed).toBe(false);

    key(document, "Tab");
    element.focus();
    expect(gestures.focused).toBe(true);
  });

  it("rejects an unknown pointerEvents value from plain JavaScript", () => {
    const unknown = "all" as unknown as "auto";
    expect(() => createGestureState({ pointerEvents: unknown })).toThrow(TypeError);
  });
});
